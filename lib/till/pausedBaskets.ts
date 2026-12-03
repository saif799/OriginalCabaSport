/**
 * Paused Baskets: a Basket set aside so the next customer can be served, shared
 * by every Till PC. The only code that writes `paused_baskets`.
 *
 * A Paused Basket moves no stock and takes no Sale Number, and stores no List
 * Price: a resumed line shows today's price, so a Basket paused before a price
 * change is not charged the old one. They are thrown away at the shop day's
 * end, lazily and with no cron: every call here first deletes the rows of an
 * earlier day, and no read ever returns one.
 */

import { asc, desc, eq, and, inArray, lt } from "drizzle-orm";

import { OWNER_NAME, type Actor } from "@/lib/auth/actor";
import { db, type Executor } from "@/lib/db";
import { customers, employees, pausedBaskets, type PausedBasketData } from "@/lib/schema";
import { describeSizes } from "@/lib/till/lookup";
import { shopDayOf } from "@/lib/shopTime";

export type PausedBasket = {
  id: string;
  pausedAt: Date;
  /** Who set it aside; null on nobody (never in practice). */
  pausedBy: string | null;
  basket: PausedBasketData;
};

async function wipeEarlierDays(exec: typeof db, today: string) {
  await exec.delete(pausedBaskets).where(lt(pausedBaskets.shopDay, today));
}

const columns = {
  id: pausedBaskets.id,
  pausedAt: pausedBaskets.pausedAt,
  pausedByKind: pausedBaskets.pausedByKind,
  employeeName: employees.name,
  basket: pausedBaskets.basket,
};

function named(row: {
  id: string;
  pausedAt: Date;
  pausedByKind: "owner" | "employee" | null;
  employeeName: string | null;
  basket: PausedBasketData;
}): PausedBasket {
  return {
    id: row.id,
    pausedAt: row.pausedAt,
    pausedBy:
      row.pausedByKind === "owner" ? OWNER_NAME : (row.employeeName ?? null),
    basket: row.basket,
  };
}

/** Sets the Basket aside under its own id. Pausing it again replaces it. */
export async function pauseBasket(
  input: { id: string; basket: PausedBasketData },
  actor: Actor,
  now: Date = new Date(),
  exec: Executor = db,
): Promise<void> {
  const e = exec as typeof db;
  const today = shopDayOf(now);
  await wipeEarlierDays(e, today);
  const values = {
    shopDay: today,
    pausedAt: now,
    pausedByKind: actor.kind,
    pausedByEmployeeId: actor.kind === "employee" ? actor.employeeId : null,
    basket: input.basket,
  };
  await e
    .insert(pausedBaskets)
    .values({ id: input.id, ...values })
    .onConflictDoUpdate({ target: pausedBaskets.id, set: values });
}

/** Today's Paused Baskets, newest first. */
export async function listPausedBaskets(
  now: Date = new Date(),
  exec: Executor = db,
): Promise<PausedBasket[]> {
  const e = exec as typeof db;
  const today = shopDayOf(now);
  await wipeEarlierDays(e, today);
  const rows = await e
    .select(columns)
    .from(pausedBaskets)
    .leftJoin(employees, eq(pausedBaskets.pausedByEmployeeId, employees.id))
    .where(eq(pausedBaskets.shopDay, today))
    .orderBy(desc(pausedBaskets.pausedAt), asc(pausedBaskets.id));
  return rows.map(named);
}

/**
 * Takes a Paused Basket out of the shelf and hands it over. One statement, so
 * two Tills resuming it at once cannot both get it: the second finds nothing.
 */
export async function resumePausedBasket(
  id: string,
  now: Date = new Date(),
  exec: Executor = db,
): Promise<PausedBasket | null> {
  const e = exec as typeof db;
  const today = shopDayOf(now);
  await wipeEarlierDays(e, today);
  const [row] = await e
    .delete(pausedBaskets)
    .where(and(eq(pausedBaskets.id, id), eq(pausedBaskets.shopDay, today)))
    .returning({
      id: pausedBaskets.id,
      pausedAt: pausedBaskets.pausedAt,
      pausedByKind: pausedBaskets.pausedByKind,
      pausedByEmployeeId: pausedBaskets.pausedByEmployeeId,
      basket: pausedBaskets.basket,
    });
  if (!row) return null;
  const [who] = row.pausedByEmployeeId
    ? await e
        .select({ name: employees.name })
        .from(employees)
        .where(eq(employees.id, row.pausedByEmployeeId))
        .limit(1)
    : [];
  return named({ ...row, employeeName: who?.name ?? null });
}

/** Throws a Paused Basket away; false when it was already gone. */
export async function discardPausedBasket(
  id: string,
  now: Date = new Date(),
  exec: Executor = db,
): Promise<boolean> {
  const e = exec as typeof db;
  await wipeEarlierDays(e, shopDayOf(now));
  const gone = await e
    .delete(pausedBaskets)
    .where(eq(pausedBaskets.id, id))
    .returning({ id: pausedBaskets.id });
  return gone.length > 0;
}

/** What the Paused list shows of one Basket: enough to tell it from the next. */
export type PausedBasketSummary = {
  id: string;
  pausedAt: Date;
  pausedBy: string | null;
  pieces: number;
  customerName: string | null;
  /** "Air Force 1 White 42", "Lacets ×2"; a size that no longer exists is left out. */
  items: string[];
  /** At today's prices less the Basket Discount; null when a line has no price. */
  total: number | null;
};

/**
 * Today's Paused Baskets with the names a seller recognises them by: whose
 * they are, what is in them, roughly what they come to. Prices are today's,
 * the same rule a resume follows; two reads for the whole list.
 */
export async function summarizePausedBaskets(
  baskets: PausedBasket[],
  exec: Executor = db,
): Promise<PausedBasketSummary[]> {
  const e = exec as typeof db;
  const inventoryIds = [
    ...new Set(
      baskets.flatMap((b) =>
        b.basket.lines.flatMap((line) => ("inventoryId" in line ? [line.inventoryId] : [])),
      ),
    ),
  ];
  const customerIds = [
    ...new Set(baskets.flatMap((b) => (b.basket.customerId ? [b.basket.customerId] : []))),
  ];
  const [sizes, people] = await Promise.all([
    describeSizes(inventoryIds, e),
    customerIds.length
      ? e
          .select({ id: customers.id, name: customers.name })
          .from(customers)
          .where(inArray(customers.id, customerIds))
      : Promise.resolve([]),
  ]);
  const sizeOf = new Map(sizes.map((s) => [s.inventoryId, s]));
  const nameOf = new Map(people.map((p) => [p.id, p.name]));

  return baskets.map(({ id, pausedAt, pausedBy, basket }) => {
    const items: string[] = [];
    let total: number | null = 0;
    for (const line of basket.lines) {
      const times = line.quantity > 1 ? ` ×${line.quantity}` : "";
      let price = line.chargedPrice;
      if ("inventoryId" in line) {
        const size = sizeOf.get(line.inventoryId);
        if (!size) continue;
        items.push(`${size.modelName} ${size.color} ${size.size}${times}`);
        price ??= size.price;
      } else {
        items.push(`${line.freeName}${times}`);
      }
      total = price === null || total === null ? null : total + price * line.quantity;
    }
    return {
      id,
      pausedAt,
      pausedBy,
      pieces: basket.lines.reduce((n, line) => n + line.quantity, 0),
      customerName: basket.customerId ? (nameOf.get(basket.customerId) ?? null) : null,
      items,
      total: total === null ? null : Math.max(0, total - basket.basketDiscount),
    };
  });
}
