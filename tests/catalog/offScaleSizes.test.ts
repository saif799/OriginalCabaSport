import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

import {
  ImageNotifierTable,
  LendedShoes,
  borrower,
  orderItems,
  ordersTable,
  shoeInventory,
  shoeModels,
  shoes,
  stautsGroupsTable,
  stockMovements,
} from "@/lib/schema";
import { deleteOffScaleSizes, findOffScaleSizes } from "@/lib/catalog/offScaleSizes";
import { createTestDb, type TestDb } from "../testDb";
import type { Executor } from "@/lib/db";

let db: TestDb;
const exec = () => db as unknown as Executor;

beforeEach(async () => {
  db = await createTestDb();
});

async function seedColour(
  modelName: string,
  sizes: Record<string, number>,
  model: Partial<typeof shoeModels.$inferInsert> = {},
) {
  const [m] = await db.insert(shoeModels).values({ modelName, ...model }).returning();
  const [shoe] = await db
    .insert(shoes)
    .values({ id: crypto.randomUUID().slice(0, 11), modelId: m.id, color: "Blue" })
    .returning();
  const rows = await db
    .insert(shoeInventory)
    .values(Object.entries(sizes).map(([size, quantity]) => ({ shoeId: shoe.id, size, quantity })))
    .returning();
  return Object.fromEntries(rows.map((r) => [r.size, r.id]));
}

const sizesOf = (found: { size: string }[]) => found.map((f) => f.size).sort();

describe("findOffScaleSizes", () => {
  it("finds the size rows that are not on their Model's Size Scale, and only those", async () => {
    await seedColour("Luka 77", { "41": 1, "41/42": 0, "40/46/44": 0, "42.5": 0 });
    await seedColour("KD 17 Sniper", { "5": 0 });
    await seedColour("Hoodie", { M: 2, "42": 0 }, { kind: "clothes", sizeScale: "letters" });

    const found = await findOffScaleSizes(exec());

    expect(sizesOf(found)).toEqual(["40/46/44", "41/42", "42"]);
    expect(found.find((f) => f.size === "41/42")).toMatchObject({
      modelName: "Luka 77",
      color: "Blue",
      sizeScale: "shoe-eu",
      quantity: 0,
      blockers: [],
    });
  });

  it("names whatever would make deleting a row lose stock or history", async () => {
    const ids = await seedColour("Freak 7", { "43/44.5": 1, "45/45.5": 0, "44/45": 0, "46/47": 0 });
    const [status] = await db.insert(stautsGroupsTable).values({ name: "prete a expedier" }).returning();
    await db.insert(ordersTable).values({
      id: "T1",
      nom_client: "A",
      telephone: "0555",
      adresse: "x",
      commune: "x",
      code_wilaya: "16",
      montant: "1000",
      type: 1,
      stop_desk: 0,
      statusId: status.id,
    });
    await db.insert(orderItems).values({ orderId: "T1", shoeInventoryId: ids["45/45.5"] });
    await db.insert(stockMovements).values({
      groupId: crypto.randomUUID(),
      shoeInventoryId: ids["44/45"],
      reason: "correction",
      requested: 0,
      delta: 0,
    });
    const [b] = await db.insert(borrower).values({ name: "Yacine" }).returning();
    await db.insert(LendedShoes).values({ borrowerId: b.id, shoeInventoryId: ids["46/47"], quantity: 0 });
    await db.insert(ImageNotifierTable).values({ shoeInventoryId: ids["46/47"] });

    const found = await findOffScaleSizes(exec());
    const blockersOf = (size: string) => found.find((f) => f.size === size)!.blockers;

    expect(blockersOf("43/44.5")).toEqual(["1 piece in stock"]);
    expect(blockersOf("45/45.5")).toEqual(["on 1 order line"]);
    expect(blockersOf("44/45")).toEqual(["1 Movement Ledger row"]);
    expect(blockersOf("46/47")).toEqual(["1 Borrower ledger row", "1 gallery task"]);
  });
});

describe("deleteOffScaleSizes", () => {
  it("deletes the off-scale rows with nothing behind them and keeps the rest", async () => {
    const ids = await seedColour("Luka 77", { "41": 3, "41/42": 0, "40/46/44": 2 });

    const { deleted, kept } = await deleteOffScaleSizes(exec());

    expect(sizesOf(deleted)).toEqual(["41/42"]);
    expect(sizesOf(kept)).toEqual(["40/46/44"]);
    const left = await db.select({ id: shoeInventory.id }).from(shoeInventory);
    expect(left.map((r) => r.id).sort()).toEqual([ids["41"], ids["40/46/44"]].sort());
    expect(
      await db.select().from(shoeInventory).where(eq(shoeInventory.id, ids["41/42"])),
    ).toEqual([]);
  });
});
