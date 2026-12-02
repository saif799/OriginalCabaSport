/**
 * Credit (issue #44): a Customer's Debt, their Repayments, and the Customer
 * Statement that explains one. The only code that writes `repayments`.
 *
 * A Debt is never stored. It is always the Credit Parts of the Customer's Till
 * Sales minus their Repayments, leaving out anything voided, floored at zero.
 * The Till Sale tables are read here, never written: a sale and its void are
 * `lib/till`'s.
 *
 * Same shape as the rest of the module: functions take an optional `exec` to
 * enlist in a caller's transaction, and a refusal carries a message the screen
 * can show, with the current Debt beside it.
 */

import { and, eq, inArray, isNull, max, sql, sum } from "drizzle-orm";

import { OWNER_NAME, type Actor } from "@/lib/auth/actor";
import { db, txClient, type Executor } from "@/lib/db";
import { formatDA } from "@/lib/format";
import {
  customers,
  employees,
  repayments,
  shoeInventory,
  shoeModels,
  shoes,
  tillSaleLines,
  tillSales,
} from "@/lib/schema";
import { shopDayOf } from "@/lib/shopTime";

/** A Repayment the rules refuse; `debt` is the Debt now, for the screen. */
export class RepaymentRefused extends Error {
  constructor(
    message: string,
    readonly debt: number | null = null,
  ) {
    super(message);
  }
}

export type Repayment = typeof repayments.$inferSelect;

export type Voided = { at: Date; by: string | null };

export type StatementEntry =
  | {
      kind: "sale";
      id: string;
      saleNumber: number;
      shopDay: string;
      at: Date;
      /** "Air Force 1 White 42 ×2", or a Free Line by its typed name. */
      lines: string[];
      creditPart: number;
      voided: Voided | null;
      debtAfter: number;
    }
  | {
      kind: "repayment";
      id: string;
      shopDay: string;
      at: Date;
      amount: number;
      takenBy: string | null;
      voided: Voided | null;
      debtAfter: number;
    };

type WithoutDebt<E> = E extends unknown ? Omit<E, "debtAfter"> : never;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function inTransaction<T>(
  exec: Executor | undefined,
  write: (tx: typeof db) => Promise<T>,
): Promise<T> {
  return exec
    ? write(exec as typeof db)
    : txClient().transaction((tx) => write(tx as unknown as typeof db));
}

/**
 * What each Customer's records add up to, unfloored: credit given minus cash
 * repaid. Below zero only in the one known edge (a same-day sale voided after
 * the Customer repaid against it). Two grouped queries, never one per Customer.
 */
async function netOwed(
  customerIds: string[],
  exec: Executor,
): Promise<Map<string, number>> {
  const ids = [...new Set(customerIds.filter((id) => UUID.test(id)))];
  const net = new Map(ids.map((id) => [id, 0]));
  if (ids.length === 0) return net;
  const e = exec as typeof db;

  const [credit, repaid] = await Promise.all([
    e
      .select({
        customerId: tillSales.customerId,
        total: sum(tillSales.creditPart).mapWith(Number),
      })
      .from(tillSales)
      .where(and(inArray(tillSales.customerId, ids), isNull(tillSales.voidedAt)))
      .groupBy(tillSales.customerId),
    e
      .select({
        customerId: repayments.customerId,
        total: sum(repayments.amount).mapWith(Number),
      })
      .from(repayments)
      .where(and(inArray(repayments.customerId, ids), isNull(repayments.voidedAt)))
      .groupBy(repayments.customerId),
  ]);
  for (const row of credit) {
    net.set(row.customerId!, (net.get(row.customerId!) ?? 0) + (row.total ?? 0));
  }
  for (const row of repaid) {
    net.set(row.customerId, (net.get(row.customerId) ?? 0) - (row.total ?? 0));
  }
  return net;
}

/** Each Customer's Debt, never below zero. An unknown id owes nothing. */
export async function getDebts(
  customerIds: string[],
  exec: Executor = db,
): Promise<Map<string, number>> {
  const net = await netOwed(customerIds, exec);
  return new Map([...net].map(([id, owed]) => [id, Math.max(0, owed)]));
}

export async function getDebt(customerId: string, exec: Executor = db): Promise<number> {
  return (await getDebts([customerId], exec)).get(customerId) ?? 0;
}

/**
 * Locks the Customer's row and reads their Debt under that lock; null when
 * there is no such Customer. Callers must be inside a transaction.
 *
 * The lock is what stops two Tills taking Repayments from one Customer at the
 * same moment from passing the Debt between them: the second waits here until
 * the first has committed, then reads the Debt the first left. (The PGlite
 * tests have one connection, so they can't race two; they test the sequential
 * refusal instead.)
 */
export async function lockedDebt(
  customerId: string,
  exec: Executor,
): Promise<number | null> {
  if (!UUID.test(customerId)) return null;
  const [row] = await (exec as typeof db)
    .select({ id: customers.id })
    .from(customers)
    .where(eq(customers.id, customerId))
    .for("update");
  if (!row) return null;
  return getDebt(customerId, exec);
}

/** The latest Repayment that stands, per Customer; voided ones never count. */
export async function getLastRepaymentDates(
  customerIds: string[],
  exec: Executor = db,
): Promise<Map<string, Date>> {
  const ids = customerIds.filter((id) => UUID.test(id));
  if (ids.length === 0) return new Map();
  const rows = await (exec as typeof db)
    .select({ customerId: repayments.customerId, last: max(repayments.takenAt) })
    .from(repayments)
    .where(and(inArray(repayments.customerId, ids), isNull(repayments.voidedAt)))
    .groupBy(repayments.customerId);
  return new Map(
    rows.flatMap((row) => (row.last ? [[row.customerId, row.last] as const] : [])),
  );
}

export type RepaymentInput = {
  /** Minted by the screen: the same id twice records one Repayment. */
  id: string;
  customerId: string;
  amount: number;
  /** Who took it. There is always a person at the Till, so null is refused. */
  actor: Actor | null;
  now?: Date;
};

export type TakenRepayment = {
  repayment: Repayment;
  /** The Debt left after it. */
  debt: number;
  /** This id was already recorded; nothing was written this time. */
  replay: boolean;
};

/**
 * Takes cash against a Customer's Debt, in one transaction (its own, or the
 * caller's when `exec` is passed: `confirmTillSale` takes a same-step
 * Repayment this way). Any whole amount above zero up to the Debt; never
 * above it, so the shop never holds a Customer's money.
 */
export function takeRepayment(
  input: RepaymentInput,
  exec?: Executor,
): Promise<TakenRepayment> {
  return inTransaction(exec, async (tx) => {
    const { id, customerId, amount, actor } = input;
    const now = input.now ?? new Date();
    if (!actor) {
      throw new RepaymentRefused("Someone must be signed in to take a Repayment.");
    }
    if (!UUID.test(id)) throw new RepaymentRefused("The Repayment has no id.");

    const debt = await lockedDebt(customerId, tx);
    if (debt === null) throw new RepaymentRefused("No such Customer.");

    const [existing] = await tx
      .select()
      .from(repayments)
      .where(eq(repayments.id, id))
      .limit(1);
    if (existing) {
      // The same id sent for someone else is a fault, never a quiet success.
      if (existing.customerId !== customerId) {
        throw new RepaymentRefused("That Repayment was taken from another Customer.");
      }
      return { repayment: existing, debt, replay: true };
    }

    if (!Number.isInteger(amount) || amount <= 0) {
      throw new RepaymentRefused("A Repayment is a whole number of dinars above zero.", debt);
    }
    if (debt === 0) {
      throw new RepaymentRefused("This Customer owes nothing.", debt);
    }
    if (amount > debt) {
      throw new RepaymentRefused(
        `That is more than the Debt of ${formatDA(debt)}.`,
        debt,
      );
    }

    const [repayment] = await tx
      .insert(repayments)
      .values({
        id,
        customerId,
        amount,
        shopDay: shopDayOf(now),
        takenAt: now,
        takenByKind: actor.kind,
        takenByEmployeeId: actor.kind === "employee" ? actor.employeeId : null,
      })
      .returning();
    return { repayment, debt: debt - amount, replay: false };
  });
}

/** A recorded Repayment and the Debt its Customer has now; null when none. */
export async function findRepayment(
  id: string,
  exec: Executor = db,
): Promise<{ id: string; amount: number; debt: number } | null> {
  if (!UUID.test(id)) return null;
  const [row] = await (exec as typeof db)
    .select({ id: repayments.id, amount: repayments.amount, customerId: repayments.customerId })
    .from(repayments)
    .where(eq(repayments.id, id))
    .limit(1);
  if (!row) return null;
  return { id: row.id, amount: row.amount, debt: await getDebt(row.customerId, exec) };
}

/**
 * Voids a Repayment, on any day: it stays on record, marked with who voided it
 * and when, and the Debt goes back up by its amount. The Owner's alone. The
 * route is reachable only by the Owner's password Session (it has no page in
 * the map); this refusal is the second layer behind it, not a redundancy.
 */
export function voidRepayment(
  input: { repaymentId: string; actor: Actor | null; now?: Date },
  exec?: Executor,
): Promise<{ repayment: Repayment; debt: number }> {
  return inTransaction(exec, async (tx) => {
    const { repaymentId, actor } = input;
    if (actor?.kind !== "owner") {
      throw new RepaymentRefused("Only the Owner can void a Repayment.");
    }
    if (!UUID.test(repaymentId)) throw new RepaymentRefused("No such Repayment.");

    const [voided] = await tx
      .update(repayments)
      .set({
        voidedAt: input.now ?? new Date(),
        voidedByKind: actor.kind,
        voidedByEmployeeId: null,
      })
      .where(and(eq(repayments.id, repaymentId), isNull(repayments.voidedAt)))
      .returning();
    if (!voided) {
      const [found] = await tx
        .select({ id: repayments.id })
        .from(repayments)
        .where(eq(repayments.id, repaymentId))
        .limit(1);
      throw new RepaymentRefused(
        found ? "That Repayment is already voided." : "No such Repayment.",
      );
    }
    return { repayment: voided, debt: await getDebt(voided.customerId, tx) };
  });
}

/**
 * For each sale, how much its Customer would have repaid beyond what they owe
 * if it were voided: the void's warning (the one known edge). Zero, or absent,
 * when nothing would be overpaid.
 */
export async function repaidBeyondIfVoided(
  sales: { id: string; customerId: string | null; creditPart: number }[],
  exec: Executor = db,
): Promise<Map<string, number>> {
  const credit = sales.filter(
    (s): s is typeof s & { customerId: string } =>
      s.customerId !== null && s.creditPart > 0,
  );
  const net = await netOwed(
    credit.map((s) => s.customerId),
    exec,
  );
  return new Map(
    credit.flatMap((s) => {
      const beyond = s.creditPart - (net.get(s.customerId) ?? 0);
      return beyond > 0 ? [[s.id, beyond] as const] : [];
    }),
  );
}

function personName(
  kind: "owner" | "employee" | null,
  employeeId: string | null,
  names: Map<string, string>,
): string | null {
  if (kind === "owner") return OWNER_NAME;
  return employeeId ? (names.get(employeeId) ?? null) : null;
}

/**
 * The Customer Statement: every credit sale (voided ones too) and every
 * Repayment, newest first, each with the Debt after it. Cash-only sales are
 * not on it: it is only about the Debt.
 *
 * The Debt after each line is the running total of the lines that stand,
 * worked out oldest first and shown floored at zero, so the newest line always
 * reads the same Debt as the headline. A voided line carries the Debt of the
 * line before it: it moves nothing. A sale and a Repayment of the same instant
 * (a same-step Repayment) count the sale first.
 */
export async function getCustomerStatement(
  customerId: string,
  exec: Executor = db,
): Promise<StatementEntry[]> {
  if (!UUID.test(customerId)) return [];
  const e = exec as typeof db;

  const [sales, paid] = await Promise.all([
    e
      .select({
        id: tillSales.id,
        saleNumber: tillSales.saleNumber,
        shopDay: tillSales.shopDay,
        at: tillSales.createdAt,
        creditPart: tillSales.creditPart,
        voidedAt: tillSales.voidedAt,
        voidedByKind: tillSales.voidedByKind,
        voidedByEmployeeId: tillSales.voidedByEmployeeId,
      })
      .from(tillSales)
      .where(
        and(eq(tillSales.customerId, customerId), sql`${tillSales.creditPart} > 0`),
      ),
    e
      .select()
      .from(repayments)
      .where(eq(repayments.customerId, customerId)),
  ]);

  const saleIds = sales.map((s) => s.id);
  const personIds = [
    ...new Set(
      [
        ...sales.map((s) => s.voidedByEmployeeId),
        ...paid.flatMap((r) => [r.takenByEmployeeId, r.voidedByEmployeeId]),
      ].filter((id): id is string => Boolean(id)),
    ),
  ];

  const [lines, people] = await Promise.all([
    saleIds.length
      ? e
          .select({
            tillSaleId: tillSaleLines.tillSaleId,
            freeName: tillSaleLines.freeName,
            quantity: tillSaleLines.quantity,
            modelName: shoeModels.modelName,
            color: shoes.color,
            size: shoeInventory.size,
          })
          .from(tillSaleLines)
          .leftJoin(shoeInventory, eq(tillSaleLines.shoeInventoryId, shoeInventory.id))
          .leftJoin(shoes, eq(shoeInventory.shoeId, shoes.id))
          .leftJoin(shoeModels, eq(shoes.modelId, shoeModels.id))
          .where(inArray(tillSaleLines.tillSaleId, saleIds))
          .orderBy(tillSaleLines.id)
      : Promise.resolve([]),
    personIds.length
      ? e
          .select({ id: employees.id, name: employees.name })
          .from(employees)
          .where(inArray(employees.id, personIds))
      : Promise.resolve([] as { id: string; name: string }[]),
  ]);
  const names = new Map(people.map((p) => [p.id, p.name]));

  const linesOf = (saleId: string) =>
    lines
      .filter((line) => line.tillSaleId === saleId)
      .map((line) =>
        line.freeName !== null
          ? `${line.freeName} ×${line.quantity}`
          : `${[line.modelName, line.color, line.size].filter(Boolean).join(" ")} ×${line.quantity}`,
      );

  type Unsized = WithoutDebt<StatementEntry>;

  const entries: Unsized[] = [
    ...sales.map(
      (s): Unsized => ({
        kind: "sale",
        id: s.id,
        saleNumber: s.saleNumber,
        shopDay: s.shopDay,
        at: s.at,
        lines: linesOf(s.id),
        creditPart: s.creditPart,
        voided: s.voidedAt
          ? { at: s.voidedAt, by: personName(s.voidedByKind, s.voidedByEmployeeId, names) }
          : null,
      }),
    ),
    ...paid.map(
      (r): Unsized => ({
        kind: "repayment",
        id: r.id,
        shopDay: r.shopDay,
        at: r.takenAt,
        amount: r.amount,
        takenBy: personName(r.takenByKind, r.takenByEmployeeId, names),
        voided: r.voidedAt
          ? { at: r.voidedAt, by: personName(r.voidedByKind, r.voidedByEmployeeId, names) }
          : null,
      }),
    ),
  ];

  // Oldest first, a sale before a Repayment of the same instant.
  entries.sort(
    (a, b) =>
      a.at.getTime() - b.at.getTime() ||
      (a.kind === b.kind ? 0 : a.kind === "sale" ? -1 : 1),
  );

  let running = 0;
  const withDebt = entries.map((entry): StatementEntry => {
    if (!entry.voided) {
      running += entry.kind === "sale" ? entry.creditPart : -entry.amount;
    }
    return { ...entry, debtAfter: Math.max(0, running) } as StatementEntry;
  });
  return withDebt.reverse();
}
