import type { Actor } from "@/lib/auth/actor";
import { db, txClient, type Executor } from "@/lib/db";
import {
  LendedShoes,
  shoeInventory,
  shoeModels,
  shoes,
  stockMovements,
} from "@/lib/schema";
import { KIND_LABELS, canBeLent, type Kind } from "@/lib/catalog/kinds";
import { eq, inArray, sql } from "drizzle-orm";
import { flagNotifier } from "./notifier";

/** The movement breaks a stock rule the owner can act on; the message says which. */
export class MovementRefused extends Error {}

/**
 * Every way a unit of stock (or its Storage Location) can move. `correction`
 * is the odd one out — it carries the resulting quantity, not a delta, because
 * it comes from a human typing a number into EditInventoryDialog.
 */
export type MovementReason =
  | "sale"
  | "borrower-sale"
  | "cancel"
  | "retour"
  // The Returned Pair of an Échange, once its Delivery Leg is delivered
  // (docs/adr/0009). Moves stock exactly as "retour" does; named apart because
  // the pair it brings back was sold by the Original Order, not by the order
  // it is attributed to.
  | "echange-return"
  | "arrival"
  // Pieces an Arrivage recorded that never came: a lowered line, a removed
  // line or a deleted arrivage (ADR-0018). Takes them back out, floored at
  // zero like a sale.
  | "arrival-correction"
  | "lend"
  | "return";

type QuantityItem = { inventoryId: string; quantity: number };
type ArrivalItem = QuantityItem & {
  /**
   * The size row was inserted at zero by the arrivage making this movement.
   * It is recorded like any other arrival, but a size nobody has ever seen is
   * not a restock: the gallery is not flagged.
   */
  created?: true;
};
type CorrectionItem = { inventoryId: string; newQuantity: number };

/**
 * Who made the movement, for the ledger (ADR-0015). Required, so that a caller
 * cannot forget; null when nobody did — a customer's checkout, the courier
 * sync running on its cron.
 */
export type MovedBy = { actor: Actor | null };

/** An arrivage's own movement: bringing pieces in, or taking back what it recorded wrongly. */
type ArrivalMovement = {
  reason: "arrival" | "arrival-correction";
  items: ArrivalItem[];
  /** The arrivage that brought the pairs in, or whose record is corrected. */
  arrivalId?: string;
  /** What was corrected, for the ledger: the arrivage may later be deleted. */
  note?: string;
};

export type MovementInput = MovedBy &
  ({
      reason: Exclude<MovementReason, "arrival" | "arrival-correction">;
      items: QuantityItem[];
      borrowerId?: string;
      /** The order this movement belongs to, for the ledger and the notifier queue. */
      orderId?: string;
      /**
       * The Till Sale this movement belongs to — a sale, or the cancel that
       * voids it. One link or the other, never both with `orderId`.
       */
      tillSaleId?: string;
    }
  | ArrivalMovement
  | {
      reason: "correction";
      items: CorrectionItem[];
      /** Why the count was changed, in the owner's words. */
      note?: string;
    });

export type MovementResult = {
  updated: { inventoryId: string; quantity: number }[];
};

// Physical Quantity direction per reason. "lend"/"return" only move Storage
// Location (the LendedShoes ledger) — Physical Quantity, and therefore the
// gallery notifier, never sees them (docs/adr/0003).
const DIRECTION: Record<MovementReason, "increment" | "decrement" | "none"> = {
  sale: "decrement",
  "borrower-sale": "decrement",
  cancel: "increment",
  retour: "increment",
  "echange-return": "increment",
  arrival: "increment",
  "arrival-correction": "decrement",
  lend: "none",
  return: "none",
};

// Sign of the LendedShoes row this reason writes, if any.
const LENDED_SIGN: Partial<Record<MovementReason, 1 | -1>> = {
  "borrower-sale": -1,
  cancel: 1,
  retour: 1,
  "echange-return": 1,
  lend: 1,
  return: -1,
};

// "borrower-sale"/"lend"/"return" make no sense without a borrower. "cancel",
// "retour" and "echange-return" write a LendedShoes row too, but only when the
// order they're reversing happened to be a borrower's — a plain owner order has
// no borrowerId and that's fine, so those don't belong in this set.
const BORROWER_REQUIRED = new Set<MovementReason>([
  "borrower-sale",
  "lend",
  "return",
]);

// Put stock at a Borrower, so only Shoes may make them (ADR-0012 §4). "return"
// is deliberately absent: bringing a piece back must never be refused.
const SHOES_ONLY = new Set<MovementReason>(["lend", "borrower-sale"]);

const FLAGS_NOTIFIER = new Set<MovementReason>([
  "sale",
  "borrower-sale",
  "cancel",
  "retour",
  "echange-return",
  "arrival",
  "arrival-correction",
]);

/** The Model each size belongs to: its Kind, and its name for messages. */
async function modelsOf(
  exec: typeof db,
  inventoryIds: string[],
): Promise<Map<string, { kind: Kind; modelName: string }>> {
  if (inventoryIds.length === 0) return new Map();
  const rows = await exec
    .select({
      inventoryId: shoeInventory.id,
      kind: shoeModels.kind,
      modelName: shoeModels.modelName,
    })
    .from(shoeInventory)
    .innerJoin(shoes, eq(shoeInventory.shoeId, shoes.id))
    .innerJoin(shoeModels, eq(shoes.modelId, shoeModels.id))
    .where(inArray(shoeInventory.id, inventoryIds));
  return new Map(rows.map(({ inventoryId, ...model }) => [inventoryId, model]));
}

/**
 * Flags the gallery only when Physical Quantity actually crossed the zero
 * boundary. `flagNotifier` itself ignores every Kind but Shoes (ADR-0012).
 */
async function maybeFlagNotifier(
  exec: typeof db,
  inventoryId: string,
  orderId: string | undefined,
  before: number,
  after: number,
) {
  if (before > 0 && after === 0) {
    await flagNotifier(inventoryId, "remove", orderId, exec);
  } else if (before === 0 && after > 0) {
    await flagNotifier(inventoryId, "restock", orderId, exec);
  }
}

/**
 * Reads Physical Quantity and, inside a transaction, holds the row until it
 * ends: the write that follows takes this lock anyway, and taking it here is
 * what makes "before" the level that write really starts from. Without it two
 * sales of one size could both read the same level, and the ledger would
 * record a delta neither of them made.
 */
async function readQuantity(exec: typeof db, inventoryId: string): Promise<number> {
  const [row] = await exec
    .select({ quantity: shoeInventory.quantity })
    .from(shoeInventory)
    .where(eq(shoeInventory.id, inventoryId))
    .limit(1)
    .for("update");
  return row?.quantity ?? 0;
}

function isArrivalMovement(input: MovementInput): input is MovedBy & ArrivalMovement {
  return input.reason === "arrival" || input.reason === "arrival-correction";
}

async function runMovement(
  input: MovementInput,
  exec: Executor,
): Promise<MovementResult> {
  const e = exec as typeof db;
  const updated: { inventoryId: string; quantity: number }[] = [];

  // One event in the Movement Ledger, however many sizes it touches. The
  // timestamp is minted here rather than left to the column default so every
  // row of the event carries the same instant whether or not the caller
  // wrapped it in a transaction.
  const event = {
    groupId: crypto.randomUUID(),
    occurredAt: new Date(),
    actorKind: input.actor?.kind ?? null,
    actorEmployeeId:
      input.actor?.kind === "employee" ? input.actor.employeeId : null,
  };

  if (input.reason === "correction") {
    const note = input.note?.trim() || null;

    for (const item of input.items) {
      const before = await readQuantity(e, item.inventoryId);
      const newQuantity = Math.max(0, item.newQuantity);

      const [row] = await e
        .update(shoeInventory)
        .set({ quantity: newQuantity })
        .where(eq(shoeInventory.id, item.inventoryId))
        .returning({ id: shoeInventory.id, quantity: shoeInventory.quantity });

      if (!row) continue;
      updated.push({ inventoryId: row.id, quantity: row.quantity });
      await maybeFlagNotifier(e, row.id, undefined, before, row.quantity);

      // Saving a count that was already right is not an event, unless the
      // owner had something to say about it.
      const delta = row.quantity - before;
      if (delta === 0 && !note) continue;
      await e.insert(stockMovements).values({
        ...event,
        shoeInventoryId: row.id,
        reason: "correction",
        requested: Math.abs(delta),
        delta,
        quantityBefore: before,
        quantityAfter: row.quantity,
        note,
      });
    }
    return { updated };
  }

  const { reason, items } = input;
  const onArrival = isArrivalMovement(input);
  const borrowerId = onArrival ? undefined : input.borrowerId;
  const orderId = onArrival ? undefined : input.orderId;
  const tillSaleId = onArrival ? undefined : input.tillSaleId;
  const arrivalId = onArrival ? input.arrivalId : undefined;
  const note = (onArrival && input.note?.trim()) || null;
  const direction = DIRECTION[reason];
  const lendedSign = LENDED_SIGN[reason];

  if (orderId && tillSaleId) {
    throw new Error("A movement belongs to an order or a Till Sale, not both");
  }

  if (BORROWER_REQUIRED.has(reason) && !borrowerId) {
    throw new Error(`Movement reason "${reason}" requires a borrowerId`);
  }

  // Checked before the first write, so a refusal leaves nothing behind even
  // when the caller's transaction carries on.
  if (SHOES_ONLY.has(reason)) {
    const models = await modelsOf(e, items.map((item) => item.inventoryId));
    for (const model of models.values()) {
      if (!canBeLent(model.kind)) {
        throw new MovementRefused(
          `Only Shoes can be lent to a Borrower: ${model.modelName} is ${KIND_LABELS[model.kind]}`,
        );
      }
    }
  }

  for (const item of items) {
    const before = await readQuantity(e, item.inventoryId);
    let row: { id: string; quantity: number } | undefined;

    if (direction === "decrement") {
      [row] = await e
        .update(shoeInventory)
        .set({
          quantity: sql`GREATEST(0, ${shoeInventory.quantity} - ${item.quantity})`,
        })
        .where(eq(shoeInventory.id, item.inventoryId))
        .returning({ id: shoeInventory.id, quantity: shoeInventory.quantity });
    } else if (direction === "increment") {
      [row] = await e
        .update(shoeInventory)
        .set({ quantity: sql`${shoeInventory.quantity} + ${item.quantity}` })
        .where(eq(shoeInventory.id, item.inventoryId))
        .returning({ id: shoeInventory.id, quantity: shoeInventory.quantity });
    }

    if (row) updated.push({ inventoryId: row.id, quantity: row.quantity });

    const lendedDelta = lendedSign && borrowerId ? lendedSign * item.quantity : 0;
    if (lendedDelta !== 0) {
      await e.insert(LendedShoes).values({
        borrowerId: borrowerId!,
        shoeInventoryId: item.inventoryId,
        quantity: lendedDelta,
      });
    }

    const created = "created" in item && item.created === true;
    if (FLAGS_NOTIFIER.has(reason) && row && !created) {
      await maybeFlagNotifier(e, row.id, orderId, before, row.quantity);
    }

    // A size that does not exist moved nothing, so there is nothing to record.
    if (row || direction === "none") {
      const after = row?.quantity ?? before;
      await e.insert(stockMovements).values({
        ...event,
        shoeInventoryId: item.inventoryId,
        reason,
        // What was asked for, next to what the floor at zero let happen.
        requested: item.quantity,
        delta: after - before,
        lendedDelta,
        quantityBefore: before,
        quantityAfter: after,
        borrowerId: borrowerId ?? null,
        orderId: orderId ?? null,
        tillSaleId: tillSaleId ?? null,
        arrivalId: arrivalId ?? null,
        note,
      });
    }
  }

  return { updated };
}

/**
 * The single entry point for every Stock Movement — the only code allowed to
 * write shoeInventory.quantity, LendedShoes, ImageNotifierTable, or a live
 * row of the Movement Ledger (see
 * docs/adr/0004-all-stock-movement-goes-through-lib-stock.md and ADR-0010).
 *
 * Pass `exec` when the caller already holds a transaction (e.g. arrivals,
 * which also writes arrival_items in the same transaction); omit it to have
 * this function open its own `txClient().transaction()`.
 */
export async function applyMovement(
  input: MovementInput,
  exec?: Executor,
): Promise<MovementResult> {
  if (exec) return runMovement(input, exec);
  return txClient().transaction((tx) => runMovement(input, tx));
}
