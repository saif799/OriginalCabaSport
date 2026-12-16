import { db, type Executor } from "@/lib/db";
import { arrivalItems, arrivals, shoeInventory } from "@/lib/schema";
import { applyMovement } from "@/lib/stock/movement";
import type { Actor } from "@/lib/auth/actor";
import { and, eq, inArray } from "drizzle-orm";
import { ArrivalError, ArrivalNotFound, isArrivalId, optionalText } from "./saveArrival";

/**
 * Correcting an Arrivage that was recorded wrongly (ADR-0018): its reference
 * and note, a line's quantity, a line, or the whole arrivage. Stock moves by
 * the difference — up as an `arrival`, down as an `arrival-correction`, which
 * floors at zero like a sale — so the Movement Ledger shows every correction.
 * A removed line or a deleted arrivage is gone; its ledger rows stay, their
 * note naming what was corrected.
 *
 * The only writer of an arrivage after it was saved, Costs aside
 * (`correctArrivalCosts`), and appending lines (`saveArrival` with an
 * `arrivalId`). Everything runs on `exec`: the routes pass a transaction, and
 * nothing here is safe outside one. Catalog Cost is never touched: the last
 * Cost paid stays what was paid.
 */

export type EditResult = {
  /**
   * Pieces a correction could not take back out because they had already left
   * (sold, or counted out): stock stopped at zero short of the full reversal.
   */
  floored: number;
};

type Arrival = { id: string; reference: string | null; createdAt: Date };

/** The arrivage, held until the transaction ends. */
async function lockArrival(e: typeof db, arrivalId: string): Promise<Arrival> {
  const [arrival] = isArrivalId(arrivalId)
    ? await e
        .select({ id: arrivals.id, reference: arrivals.reference, createdAt: arrivals.createdAt })
        .from(arrivals)
        .where(eq(arrivals.id, arrivalId))
        .for("update")
    : [];
  if (!arrival) throw new ArrivalNotFound();
  return arrival;
}

/** How the ledger note names an arrivage: its reference, else the day it was saved. */
function nameOf(arrival: Arrival): string {
  return arrival.reference ?? arrival.createdAt.toISOString().slice(0, 10);
}

async function lineOf(e: typeof db, arrivalId: string, itemId: string) {
  const [line] = isArrivalId(itemId)
    ? await e
        .select({
          id: arrivalItems.id,
          inventoryId: arrivalItems.shoeInventoryId,
          quantity: arrivalItems.quantity,
          size: shoeInventory.size,
        })
        .from(arrivalItems)
        .innerJoin(shoeInventory, eq(arrivalItems.shoeInventoryId, shoeInventory.id))
        .where(and(eq(arrivalItems.id, itemId), eq(arrivalItems.arrivalId, arrivalId)))
    : [];
  if (!line) throw new ArrivalNotFound();
  return line;
}

/**
 * Takes pieces back out as one `arrival-correction`, and counts how many it
 * could not: the stock each size holds now is all a correction can remove.
 */
async function takeBack(
  e: typeof db,
  items: { inventoryId: string; quantity: number }[],
  arrivalId: string,
  note: string,
  actor: Actor | null,
): Promise<EditResult> {
  if (items.length === 0) return { floored: 0 };
  // Locked here, so the movement below starts from these very levels.
  const levels = await e
    .select({ id: shoeInventory.id, quantity: shoeInventory.quantity })
    .from(shoeInventory)
    .where(inArray(shoeInventory.id, items.map((i) => i.inventoryId)))
    .for("update");
  const level = new Map(levels.map((row) => [row.id, row.quantity]));

  await applyMovement({ reason: "arrival-correction", actor, arrivalId, note, items }, e);

  const floored = items.reduce(
    (sum, item) => sum + Math.max(0, item.quantity - (level.get(item.inventoryId) ?? 0)),
    0,
  );
  return { floored };
}

export async function updateArrivalDetails(
  arrivalId: string,
  details: { reference?: unknown; note?: unknown },
  exec: Executor,
): Promise<void> {
  const e = exec as typeof db;
  await lockArrival(e, arrivalId);
  await e
    .update(arrivals)
    .set({ reference: optionalText(details.reference), note: optionalText(details.note) })
    .where(eq(arrivals.id, arrivalId));
}

/**
 * Sets how many of one size the arrivage received. More brings the
 * difference in; fewer takes it back out. Removing a line is `removeLine`.
 */
export async function setLineQuantity(
  arrivalId: string,
  itemId: string,
  quantity: unknown,
  exec: Executor,
  actor: Actor | null = null,
): Promise<EditResult> {
  const e = exec as typeof db;
  if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1) {
    throw new ArrivalError("A line needs a quantity of 1 or more: remove the line instead");
  }
  const arrival = await lockArrival(e, arrivalId);
  const line = await lineOf(e, arrivalId, itemId);
  const delta = quantity - line.quantity;
  if (delta === 0) return { floored: 0 };

  const note = `Arrivage ${nameOf(arrival)}: size ${line.size} received ${line.quantity} → ${quantity}`;
  let result: EditResult = { floored: 0 };
  if (delta > 0) {
    await applyMovement(
      {
        reason: "arrival",
        actor,
        arrivalId,
        note,
        items: [{ inventoryId: line.inventoryId, quantity: delta }],
      },
      e,
    );
  } else {
    result = await takeBack(
      e,
      [{ inventoryId: line.inventoryId, quantity: -delta }],
      arrivalId,
      note,
      actor,
    );
  }

  await e.update(arrivalItems).set({ quantity }).where(eq(arrivalItems.id, line.id));
  return result;
}

/** Takes a line's pieces back out and deletes the line. */
export async function removeLine(
  arrivalId: string,
  itemId: string,
  exec: Executor,
  actor: Actor | null = null,
): Promise<EditResult> {
  const e = exec as typeof db;
  const arrival = await lockArrival(e, arrivalId);
  const line = await lineOf(e, arrivalId, itemId);

  const result = await takeBack(
    e,
    [{ inventoryId: line.inventoryId, quantity: line.quantity }],
    arrivalId,
    `Arrivage ${nameOf(arrival)}: size ${line.size} removed (${line.quantity} received)`,
    actor,
  );
  await e.delete(arrivalItems).where(eq(arrivalItems.id, line.id));
  return result;
}

/**
 * Takes every piece the arrivage recorded back out, in one movement, and
 * deletes it. Its ledger rows lose their link and keep the note.
 */
export async function deleteArrival(
  arrivalId: string,
  exec: Executor,
  actor: Actor | null = null,
): Promise<EditResult> {
  const e = exec as typeof db;
  const arrival = await lockArrival(e, arrivalId);
  const lines = await e
    .select({ inventoryId: arrivalItems.shoeInventoryId, quantity: arrivalItems.quantity })
    .from(arrivalItems)
    .where(eq(arrivalItems.arrivalId, arrivalId));

  const bySize = new Map<string, number>();
  for (const line of lines) {
    bySize.set(line.inventoryId, (bySize.get(line.inventoryId) ?? 0) + line.quantity);
  }

  const result = await takeBack(
    e,
    Array.from(bySize, ([inventoryId, quantity]) => ({ inventoryId, quantity })),
    arrivalId,
    `Arrivage ${nameOf(arrival)} deleted`,
    actor,
  );
  await e.delete(arrivals).where(eq(arrivals.id, arrivalId));
  return result;
}
