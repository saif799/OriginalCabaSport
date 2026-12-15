/**
 * Till Sales (ADR-0014): what one sale at the shop counter records, and how it
 * is confirmed and voided. The only code that writes `till_sales` and
 * `till_sale_lines`; stock only ever moves through `applyMovement` (ADR-0004).
 *
 * Both writes take an optional `exec` to enlist in a caller's transaction, as
 * `placeOrder` does; without one they open their own `txClient()` transaction.
 */

import { costsOf } from "@/lib/catalog/cost";
import { and, eq, inArray, sql } from "drizzle-orm";

import type { Actor } from "@/lib/auth/actor";
import { db, txClient, type Executor } from "@/lib/db";
import { resolveProductPrice } from "@/lib/helpers";
import {
  customers,
  shoeInventory,
  shoeModels,
  shoes,
  stockMovements,
  tillSaleLines,
  tillSales,
} from "@/lib/schema";
import { shopDayOf } from "@/lib/shopTime";
import { applyMovement } from "@/lib/stock/movement";
import { findRepayment, lockedDebt, takeRepayment } from "@/lib/customers/credit";
import { basketMath, paymentOf, type BasketProblem, type MathLine } from "./basket";
import { isUuid } from "./parse";

/** What the Till sends to Confirm: never a List Price to store, a total or a Seller. */
export type TillSaleDraft = {
  /** Minted when the Basket started: a repeated Confirm finds its own sale. */
  id: string;
  lines: DraftLine[];
  basketDiscount: number;
  cash: number;
  creditPart: number;
  customerId?: string | null;
  /**
   * Extra cash taken as a Repayment in the same step (issue #44): only on an
   * all-cash sale that names a Customer. Its id is minted with the Basket, so a
   * repeated Confirm records one Repayment.
   */
  repayment?: { id: string; amount: number } | null;
};

export type DraftLine =
  | {
      inventoryId: string;
      quantity: number;
      /** What the seller typed; null charges the List Price. */
      chargedPrice: number | null;
      /** The List Price the screen showed, so a price change since is caught. */
      shownListPrice: number | null;
    }
  | { freeName: string; quantity: number; chargedPrice: number | null };

export type OversoldLine = {
  inventoryId: string;
  /** Pieces the line asked for. */
  requested: number;
  /** Pieces the shelf actually gave up. */
  taken: number;
};

export type ConfirmedSale = {
  id: string;
  saleNumber: number;
  shopDay: string;
  total: number;
  cash: number;
  creditPart: number;
};

/** The same-step Repayment: what was taken and the Debt it left. */
export type ConfirmedRepayment = { id: string; amount: number; debt: number };

export type ConfirmResult =
  | {
      ok: true;
      sale: ConfirmedSale;
      repayment: ConfirmedRepayment | null;
      /** Lines whose count was wrong: sold anyway, flagged to the Owner. */
      oversold: OversoldLine[];
      /** This id was already confirmed; nothing was written this time. */
      replay: boolean;
    }
  | { ok: false; reason: "invalid"; problems: BasketProblem[] }
  | {
      ok: false;
      reason: "stale-price";
      /** The List Price now, for each untouched line that moved. */
      fresh: { inventoryId: string; listPrice: number | null }[];
    }
  | { ok: false; reason: "unknown-size" | "unknown-customer"; message: string };

export type VoidResult =
  | { ok: true; id: string; saleNumber: number; shopDay: string }
  | { ok: false; reason: "not-found" | "not-today" | "already-voided" };

function inTransaction<T>(
  exec: Executor | undefined,
  write: (tx: typeof db) => Promise<T>,
): Promise<T> {
  return exec
    ? write(exec as typeof db)
    : txClient().transaction((tx) => write(tx as unknown as typeof db));
}

const invalid = (code: BasketProblem["code"], message: string): ConfirmResult => ({
  ok: false,
  reason: "invalid",
  problems: [{ code, message }],
});

/** The pieces of one sale the ledger saw sell more than the shelf held. */
async function oversoldOf(tx: typeof db, tillSaleId: string): Promise<OversoldLine[]> {
  const rows = await tx
    .select({
      inventoryId: stockMovements.shoeInventoryId,
      requested: stockMovements.requested,
      delta: stockMovements.delta,
    })
    .from(stockMovements)
    .where(
      and(
        eq(stockMovements.tillSaleId, tillSaleId),
        eq(stockMovements.reason, "sale"),
      ),
    );
  return rows
    .filter((row) => row.requested > -row.delta)
    .map((row) => ({
      inventoryId: row.inventoryId,
      requested: row.requested,
      taken: 0 - row.delta,
    }));
}

/** The price a size sells at: size, else colour, else Model. `<= 0` is unpriced. */
async function listPricesOf(
  tx: typeof db,
  inventoryIds: string[],
): Promise<Map<string, number | null>> {
  if (inventoryIds.length === 0) return new Map();
  const rows = await tx
    .select({
      id: shoeInventory.id,
      sizeOverride: shoeInventory.priceOverride,
      colourOverride: shoes.priceOverride,
      base: shoeModels.basePrice,
    })
    .from(shoeInventory)
    .innerJoin(shoes, eq(shoeInventory.shoeId, shoes.id))
    .innerJoin(shoeModels, eq(shoes.modelId, shoeModels.id))
    .where(inArray(shoeInventory.id, inventoryIds));
  return new Map(
    rows.map((row) => {
      const price = resolveProductPrice(row.base, row.colourOverride, row.sizeOverride);
      return [row.id, price > 0 ? price : null];
    }),
  );
}

async function confirm(
  tx: typeof db,
  draft: TillSaleDraft,
  actor: Actor,
  now: Date,
): Promise<ConfirmResult> {
  if (!isUuid(draft.id)) {
    return invalid("empty", "The sale has no id.");
  }
  const shopDay = shopDayOf(now);

  // Taken before anything is read, so two Tills confirming at once queue here:
  // the second sees the first's sale (a repeat) or its number (the next one).
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext(${`till-sale-number:${shopDay}`}))`,
  );

  const [existing] = await tx
    .select()
    .from(tillSales)
    .where(eq(tillSales.id, draft.id))
    .limit(1);
  if (existing) {
    // A replay writes nothing, so it only reports the Repayment the first
    // Confirm took.
    const repayment =
      draft.repayment && isUuid(draft.repayment.id)
        ? await findRepayment(draft.repayment.id, tx)
        : null;
    return {
      ok: true,
      replay: true,
      repayment,
      sale: {
        id: existing.id,
        saleNumber: existing.saleNumber,
        shopDay: existing.shopDay,
        total: existing.total ?? 0,
        cash: existing.cash ?? 0,
        creditPart: existing.creditPart,
      },
      oversold: await oversoldOf(tx, existing.id),
    };
  }

  const itemLines = draft.lines.filter(
    (line): line is Extract<DraftLine, { inventoryId: string }> =>
      "inventoryId" in line,
  );
  const sizeIds = itemLines.map((line) => line.inventoryId);
  if (new Set(sizeIds).size !== sizeIds.length) {
    return invalid("quantity", "A size can be on one line only: raise its quantity.");
  }

  const listPrices = await listPricesOf(tx, sizeIds);
  const unknown = sizeIds.find((id) => !listPrices.has(id));
  if (unknown) {
    return {
      ok: false,
      reason: "unknown-size",
      message: "A piece in the Basket no longer exists.",
    };
  }

  // A price nobody retyped must be the price the seller was shown.
  const fresh = itemLines
    .filter(
      (line) =>
        line.chargedPrice === null &&
        listPrices.get(line.inventoryId) !== line.shownListPrice,
    )
    .map((line) => ({
      inventoryId: line.inventoryId,
      listPrice: listPrices.get(line.inventoryId) ?? null,
    }));
  if (fresh.length > 0) return { ok: false, reason: "stale-price", fresh };

  if (draft.customerId) {
    const [customer] = await tx
      .select({ id: customers.id })
      .from(customers)
      .where(eq(customers.id, draft.customerId))
      .limit(1);
    if (!customer) {
      return {
        ok: false,
        reason: "unknown-customer",
        message: "That Customer does not exist.",
      };
    }
  }

  const mathLines: MathLine[] = draft.lines.map((line) =>
    "inventoryId" in line
      ? {
          quantity: line.quantity,
          listPrice: listPrices.get(line.inventoryId) ?? null,
          chargedPrice: line.chargedPrice,
        }
      : {
          quantity: line.quantity,
          listPrice: null,
          chargedPrice: line.chargedPrice,
          freeName: line.freeName,
        },
  );
  // The Customer's row is locked before their Debt is read, so the extra cash
  // is checked against the Debt `takeRepayment` will see below.
  const repayment = draft.repayment?.amount ? draft.repayment : null;
  if (repayment && !isUuid(repayment.id)) {
    return invalid("repayment-amount", "The repayment has no id.");
  }
  const debt =
    repayment && draft.customerId ? await lockedDebt(draft.customerId, tx) : null;

  const math = basketMath({
    lines: mathLines,
    basketDiscount: draft.basketDiscount,
    payment: paymentOf(draft.cash, draft.creditPart),
    cash: draft.cash,
    hasCustomer: Boolean(draft.customerId),
    repayment: repayment?.amount ?? 0,
    debt,
  });
  if (math.problems.length > 0) {
    return { ok: false, reason: "invalid", problems: math.problems };
  }
  // The client's own split must agree with the server's reading of the lines.
  if (math.cash !== draft.cash || math.creditPart !== draft.creditPart) {
    return invalid("cash-split", "The payment does not add up to the total.");
  }

  const [{ next }] = await tx
    .select({
      next: sql<number>`COALESCE(MAX(${tillSales.saleNumber}), 0) + 1`.mapWith(Number),
    })
    .from(tillSales)
    .where(eq(tillSales.shopDay, shopDay));

  await tx.insert(tillSales).values({
    id: draft.id,
    shopDay,
    saleNumber: next,
    basketDiscount: draft.basketDiscount,
    total: math.total,
    cash: math.cash,
    creditPart: math.creditPart,
    customerId: draft.customerId ?? null,
    sellerKind: actor.kind,
    sellerEmployeeId: actor.kind === "employee" ? actor.employeeId : null,
    createdAt: now,
  });

  // Each item line freezes the catalog Cost as it stands at Confirm: its Sold
  // Cost. Never refused for having changed — a seller may not see Cost.
  const costs = await costsOf(sizeIds, tx);
  await tx.insert(tillSaleLines).values(
    draft.lines.map((line, i) => ({
      tillSaleId: draft.id,
      shoeInventoryId: "inventoryId" in line ? line.inventoryId : null,
      freeName: "freeName" in line ? line.freeName.trim() : null,
      quantity: line.quantity,
      listPrice: mathLines[i].listPrice,
      // An untouched line is charged its List Price, frozen here beside it.
      chargedPrice: line.chargedPrice ?? mathLines[i].listPrice,
      soldCost: "inventoryId" in line ? (costs.get(line.inventoryId) ?? null) : null,
    })),
  );

  if (itemLines.length > 0) {
    await applyMovement(
      {
        reason: "sale",
        actor,
        tillSaleId: draft.id,
        items: itemLines.map((line) => ({
          inventoryId: line.inventoryId,
          quantity: line.quantity,
        })),
      },
      tx,
    );
  }

  // After the sale, in the same transaction: a refusal here refuses the whole
  // Confirm. The Repayment names the Seller and links to no sale (issue #44).
  const taken =
    repayment && draft.customerId
      ? await takeRepayment(
          { ...repayment, customerId: draft.customerId, actor, now },
          tx,
        )
      : null;

  return {
    ok: true,
    replay: false,
    repayment: taken
      ? { id: taken.repayment.id, amount: taken.repayment.amount, debt: taken.debt }
      : null,
    sale: {
      id: draft.id,
      saleNumber: next,
      shopDay,
      total: math.total,
      cash: math.cash,
      creditPart: math.creditPart,
    },
    oversold: await oversoldOf(tx, draft.id),
  };
}

/**
 * Records the sale and takes its pieces out of stock, in one transaction.
 * Repeating a Confirm (a double press, a retry after a dropped connection)
 * returns the first sale and moves nothing. Stock at 0 never refuses a sale:
 * the floor holds and the overselling lines come back in `oversold`.
 */
export function confirmTillSale(
  draft: TillSaleDraft,
  actor: Actor,
  now: Date = new Date(),
  exec?: Executor,
): Promise<ConfirmResult> {
  return inTransaction(exec, (tx) => confirm(tx, draft, actor, now));
}

/**
 * Voids one of today's sales: the row stays, marked and named, and every line
 * that has an item comes back through `cancel`. A Free Line moved nothing, so
 * nothing comes back for it. The Credit Part stops being owed because Debt
 * leaves voided sales out. A sale of an earlier day is refused: that return is
 * a counter return, not a void.
 */
export function voidTillSale(
  id: string,
  actor: Actor,
  now: Date = new Date(),
  exec?: Executor,
): Promise<VoidResult> {
  return inTransaction(exec, async (tx) => {
    if (!isUuid(id)) return { ok: false, reason: "not-found" };
    const today = shopDayOf(now);

    const [voided] = await tx
      .update(tillSales)
      .set({
        voidedAt: now,
        voidedByKind: actor.kind,
        voidedByEmployeeId: actor.kind === "employee" ? actor.employeeId : null,
      })
      .where(
        and(
          eq(tillSales.id, id),
          eq(tillSales.shopDay, today),
          sql`${tillSales.voidedAt} IS NULL`,
        ),
      )
      .returning({
        id: tillSales.id,
        saleNumber: tillSales.saleNumber,
        shopDay: tillSales.shopDay,
      });

    if (!voided) {
      const [sale] = await tx
        .select({ voidedAt: tillSales.voidedAt })
        .from(tillSales)
        .where(eq(tillSales.id, id))
        .limit(1);
      if (!sale) return { ok: false, reason: "not-found" };
      return { ok: false, reason: sale.voidedAt ? "already-voided" : "not-today" };
    }

    const lines = await tx
      .select({
        inventoryId: tillSaleLines.shoeInventoryId,
        quantity: tillSaleLines.quantity,
      })
      .from(tillSaleLines)
      .where(eq(tillSaleLines.tillSaleId, id));
    const items = lines.flatMap((line) =>
      line.inventoryId
        ? [{ inventoryId: line.inventoryId, quantity: line.quantity }]
        : [],
    );
    if (items.length > 0) {
      await applyMovement(
        { reason: "cancel", actor, tillSaleId: id, items },
        tx,
      );
    }

    return { ok: true, ...voided };
  });
}
