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

import { asc, desc, eq, and, lt } from "drizzle-orm";

import { OWNER_NAME, type Actor } from "@/lib/auth/actor";
import { db, type Executor } from "@/lib/db";
import { employees, pausedBaskets, type PausedBasketData } from "@/lib/schema";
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
