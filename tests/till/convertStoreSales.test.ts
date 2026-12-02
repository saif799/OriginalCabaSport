import { beforeEach, describe, expect, it } from "vitest";
import { asc } from "drizzle-orm";
import {
  storeSales,
  tillSaleLines,
  tillSales,
} from "@/lib/schema";
import type { Executor } from "@/lib/db";
import { convertStoreSales } from "@/lib/till/convertStoreSales";
import { confirmTillSale } from "@/lib/till/tillSales";
import { createTestDb, type TestDb } from "../testDb";
import { seedPiece } from "./seed";

let db: TestDb;
const exec = () => db as unknown as Executor;

beforeEach(async () => {
  db = await createTestDb();
});

async function oldSale(shoeInventoryId: string, at: string) {
  const [row] = await db
    .insert(storeSales)
    .values({ shoeInventoryId, createdAt: new Date(at) })
    .returning();
  return row;
}

const converted = () =>
  db.select().from(tillSales).orderBy(asc(tillSales.shopDay), asc(tillSales.saleNumber));

describe("convertStoreSales", () => {
  it("makes each store sale a one-line pre-till Till Sale, numbered per day in time order", async () => {
    const piece = await seedPiece(db);
    // Inserted out of order on purpose; 23:30 UTC is already the next shop day.
    const c = await oldSale(piece.id, "2026-11-30T23:30:00Z");
    const b = await oldSale(piece.id, "2026-11-30T14:00:00Z");
    const a = await oldSale(piece.id, "2026-11-30T09:00:00Z");

    const result = await convertStoreSales({ apply: true }, exec());

    expect(result).toEqual({ found: 3, days: 2, converted: 3 });
    const sales = await converted();
    expect(sales.map((s) => [s.id, s.shopDay, s.saleNumber])).toEqual([
      [a.id, "2026-11-30", 1],
      [b.id, "2026-11-30", 2],
      [c.id, "2026-12-01", 1],
    ]);
    expect(sales.every((s) => s.preTill && s.total === null && s.cash === null)).toBe(true);
    expect(sales.every((s) => s.sellerKind === null && s.creditPart === 0)).toBe(true);
    expect(sales[0].createdAt.toISOString()).toBe("2026-11-30T09:00:00.000Z");

    const lines = await db.select().from(tillSaleLines);
    expect(lines).toHaveLength(3);
    expect(lines.every((l) => l.quantity === 1 && l.listPrice === null && l.chargedPrice === null)).toBe(true);
    expect(lines.every((l) => l.shoeInventoryId === piece.id)).toBe(true);
    expect(await db.select().from(storeSales)).toEqual([]);
  });

  it("continues after the highest live number on a day that already has live sales", async () => {
    const piece = await seedPiece(db, { quantity: 9 });
    for (let i = 0; i < 2; i++) {
      const live = await confirmTillSale(
        {
          id: crypto.randomUUID(),
          lines: [
            { inventoryId: piece.id, quantity: 1, chargedPrice: 5000, shownListPrice: 5000 },
          ],
          basketDiscount: 0,
          cash: 5000,
          creditPart: 0,
        },
        { kind: "owner" },
        new Date("2026-11-30T16:00:00Z"),
        exec(),
      );
      expect(live.ok).toBe(true);
    }
    await oldSale(piece.id, "2026-11-30T09:00:00Z");

    await convertStoreSales({ apply: true }, exec());

    const sales = await converted();
    expect(sales.map((s) => [s.saleNumber, s.preTill])).toEqual([
      [1, false],
      [2, false],
      [3, true],
    ]);
  });

  it("converts nothing the second time", async () => {
    const piece = await seedPiece(db);
    await oldSale(piece.id, "2026-11-30T09:00:00Z");
    await convertStoreSales({ apply: true }, exec());

    expect(await convertStoreSales({ apply: true }, exec())).toEqual({
      found: 0,
      days: 0,
      converted: 0,
    });
    expect(await converted()).toHaveLength(1);
  });

  it("writes nothing on a dry run, and says what it would do", async () => {
    const piece = await seedPiece(db);
    await oldSale(piece.id, "2026-11-30T09:00:00Z");
    await oldSale(piece.id, "2026-12-01T09:00:00Z");

    expect(await convertStoreSales({ apply: false }, exec())).toEqual({
      found: 2,
      days: 2,
      converted: 0,
    });
    expect(await converted()).toEqual([]);
    expect(await db.select().from(storeSales)).toHaveLength(2);
  });
});
