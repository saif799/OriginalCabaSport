import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import {
  shoeInventory,
  shoes,
  stockMovements,
  tillSaleLines,
  tillSales,
} from "@/lib/schema";
import { addEmployee } from "@/lib/auth/employees";
import type { Actor } from "@/lib/auth/actor";
import type { Executor } from "@/lib/db";
import {
  confirmTillSale,
  voidTillSale,
  type ConfirmResult,
  type TillSaleDraft,
} from "@/lib/till/tillSales";
import { createTestDb, type TestDb } from "../testDb";
import { seedCustomer, seedPiece } from "./seed";

let db: TestDb;
const exec = () => db as unknown as Executor;

const OWNER: Actor = { kind: "owner" };
const NOON = new Date("2026-11-30T11:00:00Z");

beforeEach(async () => {
  process.env.AUTH_SECRET = "test-secret";
  db = await createTestDb();
});

/** A cash sale of one piece at its List Price, unless told otherwise. */
function draft(over: Partial<TillSaleDraft> & Pick<TillSaleDraft, "lines">): TillSaleDraft {
  return {
    id: crypto.randomUUID(),
    basketDiscount: 0,
    cash: 0,
    creditPart: 0,
    ...over,
  };
}

const line = (inventoryId: string, over = {}) => ({
  inventoryId,
  quantity: 1,
  chargedPrice: null,
  shownListPrice: 5000,
  ...over,
});

function paid(d: Omit<TillSaleDraft, "cash" | "creditPart">, total: number): TillSaleDraft {
  return { ...d, cash: total, creditPart: 0 };
}

async function confirm(d: TillSaleDraft, actor: Actor = OWNER, now = NOON) {
  return confirmTillSale(d, actor, now, exec());
}

async function ok(d: TillSaleDraft, actor: Actor = OWNER, now = NOON) {
  const result = await confirm(d, actor, now);
  if (!result.ok) throw new Error(`refused: ${JSON.stringify(result)}`);
  return result;
}

const quantityOf = async (id: string) =>
  (await db.select().from(shoeInventory).where(eq(shoeInventory.id, id)))[0].quantity;

describe("confirmTillSale: stock and the ledger", () => {
  it("sells each item line through `sale`, linked to the sale and naming the Seller", async () => {
    const a = await seedPiece(db, { quantity: 3 });
    const b = await seedPiece(db, { quantity: 5, basePrice: 7000 });
    const { id: employeeId } = await addEmployee({ name: "Amine", pin: "111111" }, exec());

    const result = await ok(
      paid(
        draft({
          lines: [line(a.id, { quantity: 2 }), line(b.id, { shownListPrice: 7000 })],
        }),
        17000,
      ),
      { kind: "employee", employeeId },
    );

    expect(await quantityOf(a.id)).toBe(1);
    expect(await quantityOf(b.id)).toBe(4);
    const ledger = await db.select().from(stockMovements);
    expect(ledger).toHaveLength(2);
    expect(
      ledger.every(
        (r) =>
          r.reason === "sale" &&
          r.tillSaleId === result.sale.id &&
          r.orderId === null &&
          r.actorKind === "employee" &&
          r.actorEmployeeId === employeeId,
      ),
    ).toBe(true);
    const [sale] = await db.select().from(tillSales);
    expect(sale).toMatchObject({ sellerKind: "employee", sellerEmployeeId: employeeId });
  });

  it("moves nothing and writes no ledger row for a Free Line", async () => {
    const result = await ok(
      paid(draft({ lines: [{ freeName: "Laces", quantity: 2, chargedPrice: 300 }] }), 600),
    );
    expect(result.sale.total).toBe(600);
    expect(await db.select().from(stockMovements)).toEqual([]);
    const [stored] = await db.select().from(tillSaleLines);
    expect(stored).toMatchObject({
      shoeInventoryId: null,
      freeName: "Laces",
      quantity: 2,
      listPrice: null,
      chargedPrice: 300,
    });
  });

  it("sells a Free Line and a piece together, moving only the piece", async () => {
    const a = await seedPiece(db);
    await ok(
      paid(
        draft({ lines: [line(a.id), { freeName: "Bag", quantity: 1, chargedPrice: 100 }] }),
        5100,
      ),
    );
    expect(await db.select().from(stockMovements)).toHaveLength(1);
  });
});

describe("confirmTillSale: prices", () => {
  it("freezes the List Price resolved size over colour over Model", async () => {
    const bySize = await seedPiece(db, { basePrice: 5000, colourPrice: 6000, sizePrice: 7000 });
    const byColour = await seedPiece(db, { basePrice: 5000, colourPrice: 6000 });
    const byModel = await seedPiece(db, { basePrice: 5000 });

    await ok(
      paid(
        draft({
          lines: [
            line(bySize.id, { shownListPrice: 7000 }),
            line(byColour.id, { shownListPrice: 6000 }),
            line(byModel.id, { shownListPrice: 5000 }),
          ],
        }),
        18000,
      ),
    );

    const stored = await db.select().from(tillSaleLines);
    const priceOf = (id: string) => stored.find((l) => l.shoeInventoryId === id)!;
    expect(priceOf(bySize.id)).toMatchObject({ listPrice: 7000, chargedPrice: 7000 });
    expect(priceOf(byColour.id)).toMatchObject({ listPrice: 6000, chargedPrice: 6000 });
    expect(priceOf(byModel.id)).toMatchObject({ listPrice: 5000, chargedPrice: 5000 });
  });

  it("keeps a typed Charged Price beside the List Price", async () => {
    const a = await seedPiece(db);
    await ok(paid(draft({ lines: [line(a.id, { chargedPrice: 4000 })] }), 4000));
    const [stored] = await db.select().from(tillSaleLines);
    expect(stored).toMatchObject({ listPrice: 5000, chargedPrice: 4000 });
  });

  it("accepts a Charged Price of 0", async () => {
    const a = await seedPiece(db);
    const result = await ok(paid(draft({ lines: [line(a.id, { chargedPrice: 0 })] }), 0));
    expect(result.sale.total).toBe(0);
    expect(await quantityOf(a.id)).toBe(2);
  });

  it("refuses an unpriced piece with no typed price, and accepts it once typed", async () => {
    const a = await seedPiece(db, { basePrice: 0 });
    const refused = await confirm(
      paid(draft({ lines: [line(a.id, { shownListPrice: null })] }), 0),
    );
    expect(refused).toMatchObject({ ok: false, reason: "invalid" });
    expect(await db.select().from(tillSales)).toEqual([]);
    expect(await quantityOf(a.id)).toBe(3);

    await ok(
      paid(draft({ lines: [line(a.id, { shownListPrice: null, chargedPrice: 1200 })] }), 1200),
    );
    const [stored] = await db.select().from(tillSaleLines);
    expect(stored).toMatchObject({ listPrice: null, chargedPrice: 1200 });
  });

  it("stores the totals, the Basket Discount and the cash and credit parts", async () => {
    const a = await seedPiece(db, { quantity: 4 });
    const customer = await seedCustomer(db);
    await ok(
      draft({
        lines: [line(a.id, { quantity: 3 })],
        basketDiscount: 1000,
        cash: 4000,
        creditPart: 10000,
        customerId: customer.id,
      }),
    );
    const [sale] = await db.select().from(tillSales);
    expect(sale).toMatchObject({
      basketDiscount: 1000,
      total: 14000,
      cash: 4000,
      creditPart: 10000,
      customerId: customer.id,
    });
  });

  it("refuses a Credit Part with no Customer", async () => {
    const a = await seedPiece(db);
    const refused = await confirm(
      draft({ lines: [line(a.id)], cash: 0, creditPart: 5000 }),
    );
    expect(refused).toMatchObject({ ok: false, reason: "invalid" });
    expect(await db.select().from(tillSales)).toEqual([]);
    expect(await quantityOf(a.id)).toBe(3);
  });

  it("refuses a Customer who does not exist", async () => {
    const a = await seedPiece(db);
    const refused = await confirm(
      draft({
        lines: [line(a.id)],
        cash: 0,
        creditPart: 5000,
        customerId: crypto.randomUUID(),
      }),
    );
    expect(refused).toMatchObject({ ok: false, reason: "unknown-customer" });
  });

  it("refuses a discount larger than the Basket", async () => {
    const a = await seedPiece(db);
    const refused = await confirm(
      draft({ lines: [line(a.id)], basketDiscount: 6000, cash: 0, creditPart: 0 }),
    );
    expect(refused).toMatchObject({ ok: false, reason: "invalid" });
  });

  it("refuses a payment that does not add up to the total", async () => {
    const a = await seedPiece(db);
    const refused = await confirm(draft({ lines: [line(a.id)], cash: 4000, creditPart: 0 }));
    expect(refused).toMatchObject({ ok: false, reason: "invalid" });
  });

  it("refuses an unknown size", async () => {
    const refused = await confirm(
      paid(draft({ lines: [line(crypto.randomUUID())] }), 5000),
    );
    expect(refused).toMatchObject({ ok: false, reason: "unknown-size" });
  });

  it("refuses a stale List Price on an untouched line and shows the fresh one", async () => {
    const a = await seedPiece(db, { basePrice: 6000 });
    const refused = await confirm(
      paid(draft({ lines: [line(a.id, { shownListPrice: 5000 })] }), 5000),
    );
    expect(refused).toEqual({
      ok: false,
      reason: "stale-price",
      fresh: [{ inventoryId: a.id, listPrice: 6000 }],
    });
    expect(await db.select().from(tillSales)).toEqual([]);
    expect(await quantityOf(a.id)).toBe(3);
  });

  it("keeps a typed price whatever the List Price did", async () => {
    const a = await seedPiece(db, { basePrice: 6000 });
    await ok(
      paid(draft({ lines: [line(a.id, { shownListPrice: 5000, chargedPrice: 4500 })] }), 4500),
    );
    const [stored] = await db.select().from(tillSaleLines);
    expect(stored).toMatchObject({ listPrice: 6000, chargedPrice: 4500 });
  });
});

describe("confirmTillSale: Sale Number", () => {
  const sale = async (now: Date) => {
    const a = await seedPiece(db);
    return (await ok(paid(draft({ lines: [line(a.id)] }), 5000), OWNER, now)).sale;
  };

  it("counts 1, 2, 3 within a shop day", async () => {
    const numbers = [];
    for (let i = 0; i < 3; i++) numbers.push((await sale(NOON)).saleNumber);
    expect(numbers).toEqual([1, 2, 3]);
  });

  it("restarts at Algiers midnight, not at UTC's", async () => {
    // 22:59 UTC is 23:59 in Algiers; a minute later it is the next shop day.
    const before = await sale(new Date("2026-11-30T22:59:00Z"));
    const after = await sale(new Date("2026-11-30T23:01:00Z"));
    expect(before).toMatchObject({ shopDay: "2026-11-30", saleNumber: 1 });
    expect(after).toMatchObject({ shopDay: "2026-12-01", saleNumber: 1 });
  });

  it("never reuses the number of a voided sale", async () => {
    const first = await sale(NOON);
    await voidTillSale(first.id, OWNER, NOON, exec());
    expect((await sale(NOON)).saleNumber).toBe(2);
  });

  it("gives distinct numbers to sales confirmed at once", async () => {
    const pieces = await Promise.all([1, 2, 3, 4].map(() => seedPiece(db)));
    // Each in its own transaction, as the route runs them.
    const results = await Promise.all(
      pieces.map((p) =>
        db.transaction((tx) =>
          confirmTillSale(
            paid(draft({ lines: [line(p.id)] }), 5000),
            OWNER,
            NOON,
            tx as unknown as Executor,
          ),
        ),
      ),
    );
    const numbers = results
      .map((r) => (r as Extract<ConfirmResult, { ok: true }>).sale.saleNumber)
      .sort();
    expect(numbers).toEqual([1, 2, 3, 4]);
  });
});

describe("confirmTillSale: idempotence and overselling", () => {
  it("records one sale and one set of movements however often it is confirmed", async () => {
    const a = await seedPiece(db, { quantity: 3 });
    const d = paid(draft({ lines: [line(a.id)] }), 5000);
    const first = await ok(d);
    const second = await ok(d);

    expect(first.replay).toBe(false);
    expect(second.replay).toBe(true);
    expect(second.sale).toEqual(first.sale);
    expect(await db.select().from(tillSales)).toHaveLength(1);
    expect(await db.select().from(stockMovements)).toHaveLength(1);
    expect(await quantityOf(a.id)).toBe(2);
  });

  it("still sells a size at 0, keeps it at 0 and says it oversold", async () => {
    const a = await seedPiece(db, { quantity: 0 });
    const result = await ok(paid(draft({ lines: [line(a.id)] }), 5000));
    expect(await quantityOf(a.id)).toBe(0);
    expect(result.oversold).toEqual([{ inventoryId: a.id, requested: 1, taken: 0 }]);
  });

  it("reports only the lines that asked for more than the count", async () => {
    const short = await seedPiece(db, { quantity: 1 });
    const plenty = await seedPiece(db, { quantity: 9 });
    const result = await ok(
      paid(draft({ lines: [line(short.id, { quantity: 3 }), line(plenty.id)] }), 20000),
    );
    expect(result.oversold).toEqual([{ inventoryId: short.id, requested: 3, taken: 1 }]);
  });

  it("repeats the oversold report on a repeated Confirm", async () => {
    const a = await seedPiece(db, { quantity: 0 });
    const d = paid(draft({ lines: [line(a.id)] }), 5000);
    await ok(d);
    expect((await ok(d)).oversold).toHaveLength(1);
  });
});

describe("voidTillSale", () => {
  it("keeps the sale marked and named, and puts the item lines back through `cancel`", async () => {
    const a = await seedPiece(db, { quantity: 3 });
    const { id: employeeId } = await addEmployee({ name: "Sara", pin: "222222" }, exec());
    const { sale } = await ok(paid(draft({ lines: [line(a.id, { quantity: 2 })] }), 10000));
    expect(await quantityOf(a.id)).toBe(1);

    const later = new Date("2026-11-30T15:00:00Z");
    const result = await voidTillSale(sale.id, { kind: "employee", employeeId }, later, exec());
    expect(result).toMatchObject({ ok: true, saleNumber: 1, shopDay: "2026-11-30" });

    expect(await quantityOf(a.id)).toBe(3);
    const [row] = await db.select().from(tillSales);
    expect(row).toMatchObject({
      saleNumber: 1,
      voidedByKind: "employee",
      voidedByEmployeeId: employeeId,
    });
    expect(row.voidedAt?.toISOString()).toBe(later.toISOString());
    const back = (await db.select().from(stockMovements)).filter((r) => r.reason === "cancel");
    expect(back).toHaveLength(1);
    expect(back[0]).toMatchObject({ tillSaleId: sale.id, delta: 2, orderId: null });
  });

  it("leaves a Free Line alone", async () => {
    const a = await seedPiece(db, { quantity: 3 });
    const { sale } = await ok(
      paid(
        draft({
          lines: [line(a.id), { freeName: "Bag", quantity: 4, chargedPrice: 100 }],
        }),
        5400,
      ),
    );
    await voidTillSale(sale.id, OWNER, NOON, exec());
    expect(await quantityOf(a.id)).toBe(3);
    const back = (await db.select().from(stockMovements)).filter((r) => r.reason === "cancel");
    expect(back).toHaveLength(1);
  });

  it("refuses a second void, putting nothing back twice", async () => {
    const a = await seedPiece(db, { quantity: 3 });
    const { sale } = await ok(paid(draft({ lines: [line(a.id)] }), 5000));
    await voidTillSale(sale.id, OWNER, NOON, exec());
    expect(await voidTillSale(sale.id, OWNER, NOON, exec())).toEqual({
      ok: false,
      reason: "already-voided",
    });
    expect(await quantityOf(a.id)).toBe(3);
  });

  it("refuses a sale of an earlier shop day", async () => {
    const a = await seedPiece(db, { quantity: 3 });
    const { sale } = await ok(paid(draft({ lines: [line(a.id)] }), 5000));
    const nextDay = new Date("2026-11-30T23:30:00Z");
    expect(await voidTillSale(sale.id, OWNER, nextDay, exec())).toEqual({
      ok: false,
      reason: "not-today",
    });
    expect(await quantityOf(a.id)).toBe(2);
    expect((await db.select().from(tillSales))[0].voidedAt).toBeNull();
  });

  it("refuses a sale that does not exist", async () => {
    expect(await voidTillSale(crypto.randomUUID(), OWNER, NOON, exec())).toEqual({
      ok: false,
      reason: "not-found",
    });
    expect(await voidTillSale("nope", OWNER, NOON, exec())).toEqual({
      ok: false,
      reason: "not-found",
    });
  });
});

describe("confirmTillSale: Sold Cost", () => {
  const soldCostsOf = async (saleId: string) =>
    (await db.select().from(tillSaleLines).where(eq(tillSaleLines.tillSaleId, saleId))).map(
      (row) => [row.freeName ?? row.shoeInventoryId, row.soldCost],
    );

  it("freezes each item line's Cost at Confirm, and none on a Free Line", async () => {
    const costed = await seedPiece(db);
    const bare = await seedPiece(db, { size: "43", shoeId: costed.shoeId, modelId: costed.modelId });
    await db.update(shoes).set({ cost: 3200 }).where(eq(shoes.id, costed.shoeId));
    await db.update(shoeInventory).set({ cost: 3500 }).where(eq(shoeInventory.id, costed.id));
    // The size with no own Cost of its own takes the colour's.
    const sale = await ok(
      paid(draft({ lines: [line(costed.id), line(bare.id), { freeName: "Socks", quantity: 1, chargedPrice: 500 }] }), 10500),
    );

    expect(await soldCostsOf(sale.sale.id)).toEqual(
      expect.arrayContaining([[costed.id, 3500], [bare.id, 3200], ["Socks", null]]),
    );
  });

  it("freezes no cost for a piece nobody gave one", async () => {
    const piece = await seedPiece(db);
    const sale = await ok(paid(draft({ lines: [line(piece.id)] }), 5000));
    expect(await soldCostsOf(sale.sale.id)).toEqual([[piece.id, null]]);
  });

  it("keeps the frozen Cost when the catalog's changes, and on a repeated Confirm", async () => {
    const piece = await seedPiece(db);
    await db.update(shoeInventory).set({ cost: 3000 }).where(eq(shoeInventory.id, piece.id));
    const d = paid(draft({ lines: [line(piece.id)] }), 5000);
    const sale = await ok(d);

    await db.update(shoeInventory).set({ cost: 4000 }).where(eq(shoeInventory.id, piece.id));
    await ok(d);

    expect(await soldCostsOf(sale.sale.id)).toEqual([[piece.id, 3000]]);
  });

  it("keeps the Sold Cost on a sale voided the same day", async () => {
    const piece = await seedPiece(db);
    await db.update(shoeInventory).set({ cost: 3000 }).where(eq(shoeInventory.id, piece.id));
    const sale = await ok(paid(draft({ lines: [line(piece.id)] }), 5000));

    await voidTillSale(sale.sale.id, OWNER, NOON, exec());

    expect(await soldCostsOf(sale.sale.id)).toEqual([[piece.id, 3000]]);
  });
});
