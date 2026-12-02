import { beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import {
  ImageNotifierTable,
  LendedShoes,
  arrivals,
  borrower,
  ordersTable,
  shoeInventory,
  shoeModels,
  shoes,
  stautsGroupsTable,
  stockMovements,
  tillSales,
} from "@/lib/schema";
import {
  MovementRefused,
  applyMovement,
  type MovedBy,
  type MovementInput,
} from "@/lib/stock/movement";
import { addEmployee } from "@/lib/auth/employees";
import { DEFAULT_SCALE, type Kind } from "@/lib/catalog/kinds";
import { createTestDb, type TestDb } from "../testDb";
import type { Executor } from "@/lib/db";

let db: TestDb;

async function seedVariant(quantity: number, kind: Kind = "shoes") {
  const [model] = await db
    .insert(shoeModels)
    .values({ modelName: "Air Force 1", kind, sizeScale: DEFAULT_SCALE[kind] })
    .returning();
  const [shoe] = await db
    .insert(shoes)
    .values({ id: `shoe-${crypto.randomUUID()}`, modelId: model.id, color: "White" })
    .returning();
  const [inv] = await db
    .insert(shoeInventory)
    .values({ shoeId: shoe.id, size: "42", quantity })
    .returning();
  return inv;
}

async function seedBorrower() {
  const [b] = await db.insert(borrower).values({ name: "Yacine" }).returning();
  return b;
}

async function seedStatus() {
  const [status] = await db.insert(stautsGroupsTable).values({ name: "prete a expedier" }).returning();
  return status;
}

/** A movement as these tests write one: nobody made it unless they say who. */
type Unnamed<T = MovementInput> = T extends unknown
  ? Omit<T, "actor"> & Partial<MovedBy>
  : never;

async function move(input: Unnamed) {
  return applyMovement(
    { actor: null, ...input } as MovementInput,
    db as unknown as Executor,
  );
}

async function notifierDirection(inventoryId: string) {
  const rows = await db
    .select({ direction: ImageNotifierTable.direction })
    .from(ImageNotifierTable)
    .where(eq(ImageNotifierTable.shoeInventoryId, inventoryId));
  return rows.map((r) => r.direction);
}

async function heldByBorrower(borrowerId: string, inventoryId: string) {
  const rows = await db
    .select({ quantity: LendedShoes.quantity })
    .from(LendedShoes)
    .where(and(eq(LendedShoes.borrowerId, borrowerId), eq(LendedShoes.shoeInventoryId, inventoryId)));
  return rows.reduce((sum, r) => sum + r.quantity, 0);
}

beforeEach(async () => {
  db = await createTestDb();
});

describe("applyMovement: sale", () => {
  it("decrements Physical Quantity and flags the gallery only when it reaches zero", async () => {
    const inv = await seedVariant(2);

    await move({ reason: "sale", items: [{ inventoryId: inv.id, quantity: 1 }] });
    let [row] = await db.select().from(shoeInventory).where(eq(shoeInventory.id, inv.id));
    expect(row.quantity).toBe(1);
    expect(await notifierDirection(inv.id)).toEqual([]);

    await move({ reason: "sale", items: [{ inventoryId: inv.id, quantity: 1 }] });
    [row] = await db.select().from(shoeInventory).where(eq(shoeInventory.id, inv.id));
    expect(row.quantity).toBe(0);
    expect(await notifierDirection(inv.id)).toEqual(["remove"]);
  });

  it("floors a decrement at zero instead of going negative", async () => {
    const inv = await seedVariant(1);

    await move({ reason: "sale", items: [{ inventoryId: inv.id, quantity: 5 }] });
    const [row] = await db.select().from(shoeInventory).where(eq(shoeInventory.id, inv.id));
    expect(row.quantity).toBe(0);
  });
});

describe("applyMovement: borrower-sale", () => {
  it("drops Physical Quantity and that borrower's Holdings together", async () => {
    const inv = await seedVariant(3);
    const b = await seedBorrower();
    await move({ reason: "lend", items: [{ inventoryId: inv.id, quantity: 3 }], borrowerId: b.id });

    await move({
      reason: "borrower-sale",
      items: [{ inventoryId: inv.id, quantity: 2 }],
      borrowerId: b.id,
    });

    const [row] = await db.select().from(shoeInventory).where(eq(shoeInventory.id, inv.id));
    expect(row.quantity).toBe(1);
    expect(await heldByBorrower(b.id, inv.id)).toBe(1);
  });
});

describe("applyMovement: lend and return never flag the gallery", () => {
  // This is the central regression this work turns on: lending or bringing
  // back stock must never touch Physical Quantity or the notifier queue,
  // because a Borrower is a Storage Location, not a sale.
  it("lending the last in-store pair leaves Physical Quantity untouched and queues no gallery flag", async () => {
    const inv = await seedVariant(1);
    const b = await seedBorrower();

    await move({ reason: "lend", items: [{ inventoryId: inv.id, quantity: 1 }], borrowerId: b.id });

    const [row] = await db.select().from(shoeInventory).where(eq(shoeInventory.id, inv.id));
    expect(row.quantity).toBe(1);
    expect(await notifierDirection(inv.id)).toEqual([]);
    expect(await heldByBorrower(b.id, inv.id)).toBe(1);
  });

  it("bringing pairs back leaves Physical Quantity untouched and queues no gallery flag", async () => {
    const inv = await seedVariant(1);
    const b = await seedBorrower();
    await move({ reason: "lend", items: [{ inventoryId: inv.id, quantity: 1 }], borrowerId: b.id });

    await move({ reason: "return", items: [{ inventoryId: inv.id, quantity: 1 }], borrowerId: b.id });

    const [row] = await db.select().from(shoeInventory).where(eq(shoeInventory.id, inv.id));
    expect(row.quantity).toBe(1);
    expect(await notifierDirection(inv.id)).toEqual([]);
    expect(await heldByBorrower(b.id, inv.id)).toBe(0);
  });
});

describe("applyMovement: only Shoes go to a Borrower or the gallery queue (ADR-0012)", () => {
  it("raises no gallery task when Clothes or Accessories sell out or come back", async () => {
    for (const kind of ["clothes", "accessories"] as const) {
      const inv = await seedVariant(1, kind);

      await move({ reason: "sale", items: [{ inventoryId: inv.id, quantity: 1 }] });
      await move({ reason: "arrival", items: [{ inventoryId: inv.id, quantity: 2 }] });
      await move({ reason: "correction", items: [{ inventoryId: inv.id, newQuantity: 0 }] });

      const [row] = await db.select().from(shoeInventory).where(eq(shoeInventory.id, inv.id));
      expect(row.quantity).toBe(0);
      expect(await notifierDirection(inv.id)).toEqual([]);
    }
  });

  it("refuses to lend a piece that is not Shoes, and writes nothing", async () => {
    const inv = await seedVariant(3, "clothes");
    const b = await seedBorrower();

    const attempt = move({ reason: "lend", items: [{ inventoryId: inv.id, quantity: 1 }], borrowerId: b.id });
    await expect(attempt).rejects.toBeInstanceOf(MovementRefused);
    await expect(attempt).rejects.toThrow(/Only Shoes can be lent/);

    expect(await heldByBorrower(b.id, inv.id)).toBe(0);
    expect(await db.select().from(stockMovements)).toEqual([]);
  });

  it("refuses a Borrower's sale of a piece that is not Shoes", async () => {
    const inv = await seedVariant(3, "accessories");
    const b = await seedBorrower();

    await expect(
      move({ reason: "borrower-sale", items: [{ inventoryId: inv.id, quantity: 1 }], borrowerId: b.id }),
    ).rejects.toBeInstanceOf(MovementRefused);

    const [row] = await db.select().from(shoeInventory).where(eq(shoeInventory.id, inv.id));
    expect(row.quantity).toBe(3);
  });

  it("still sells, cancels and returns Clothes like any other stock", async () => {
    const inv = await seedVariant(2, "clothes");

    await move({ reason: "sale", items: [{ inventoryId: inv.id, quantity: 2 }] });
    await move({ reason: "retour", items: [{ inventoryId: inv.id, quantity: 1 }] });

    const [row] = await db.select().from(shoeInventory).where(eq(shoeInventory.id, inv.id));
    expect(row.quantity).toBe(1);
  });
});

describe("applyMovement: cancel and retour", () => {
  it("restore exactly what a multi-unit sale removed", async () => {
    const inv = await seedVariant(5);
    await move({ reason: "sale", items: [{ inventoryId: inv.id, quantity: 3 }] });

    await move({ reason: "cancel", items: [{ inventoryId: inv.id, quantity: 3 }] });
    let [row] = await db.select().from(shoeInventory).where(eq(shoeInventory.id, inv.id));
    expect(row.quantity).toBe(5);

    await move({ reason: "sale", items: [{ inventoryId: inv.id, quantity: 3 }] });
    await move({ reason: "retour", items: [{ inventoryId: inv.id, quantity: 3 }] });
    [row] = await db.select().from(shoeInventory).where(eq(shoeInventory.id, inv.id));
    expect(row.quantity).toBe(5);
  });

  it("re-flag restock when a cancel brings a sold-out variant back above zero", async () => {
    const inv = await seedVariant(1);
    await move({ reason: "sale", items: [{ inventoryId: inv.id, quantity: 1 }] });
    expect(await notifierDirection(inv.id)).toEqual(["remove"]);

    await move({ reason: "cancel", items: [{ inventoryId: inv.id, quantity: 1 }] });
    expect(await notifierDirection(inv.id)).toEqual([]);
  });
});

describe("applyMovement: echange-return", () => {
  // The Returned Pair of an Échange coming back once the swap is confirmed.
  it("puts the Returned Pair back into Physical Quantity and re-flags a sold-out variant", async () => {
    const inv = await seedVariant(1);
    await move({ reason: "sale", items: [{ inventoryId: inv.id, quantity: 1 }] });
    expect(await notifierDirection(inv.id)).toEqual(["remove"]);

    await move({ reason: "echange-return", items: [{ inventoryId: inv.id, quantity: 1 }] });

    const [row] = await db.select().from(shoeInventory).where(eq(shoeInventory.id, inv.id));
    expect(row.quantity).toBe(1);
    expect(await notifierDirection(inv.id)).toEqual([]);
  });

  it("gives a borrower-placed Original Order's pair back to that Borrower's Holdings", async () => {
    const inv = await seedVariant(2);
    const b = await seedBorrower();
    await move({ reason: "lend", items: [{ inventoryId: inv.id, quantity: 2 }], borrowerId: b.id });
    await move({
      reason: "borrower-sale",
      items: [{ inventoryId: inv.id, quantity: 1 }],
      borrowerId: b.id,
    });

    await move({
      reason: "echange-return",
      items: [{ inventoryId: inv.id, quantity: 1 }],
      borrowerId: b.id,
    });

    const [row] = await db.select().from(shoeInventory).where(eq(shoeInventory.id, inv.id));
    expect(row.quantity).toBe(2);
    expect(await heldByBorrower(b.id, inv.id)).toBe(2);
  });
});

describe("applyMovement: correction", () => {
  it("a correction that dips to zero and back leaves nothing queued", async () => {
    const inv = await seedVariant(3);

    await move({ reason: "correction", items: [{ inventoryId: inv.id, newQuantity: 0 }] });
    expect(await notifierDirection(inv.id)).toEqual(["remove"]);

    await move({ reason: "correction", items: [{ inventoryId: inv.id, newQuantity: 3 }] });
    expect(await notifierDirection(inv.id)).toEqual([]);
  });

  it("an edit that doesn't cross zero queues nothing", async () => {
    const inv = await seedVariant(5);
    await move({ reason: "correction", items: [{ inventoryId: inv.id, newQuantity: 2 }] });
    expect(await notifierDirection(inv.id)).toEqual([]);
  });
});

describe("applyMovement: arrival", () => {
  it("increments Physical Quantity and flags restock only for variants that were at zero", async () => {
    const soldOut = await seedVariant(0);
    const inStock = await seedVariant(2);

    await move({
      reason: "arrival",
      items: [
        { inventoryId: soldOut.id, quantity: 4 },
        { inventoryId: inStock.id, quantity: 4 },
      ],
    });

    const [soldOutRow] = await db.select().from(shoeInventory).where(eq(shoeInventory.id, soldOut.id));
    const [inStockRow] = await db.select().from(shoeInventory).where(eq(shoeInventory.id, inStock.id));
    expect(soldOutRow.quantity).toBe(4);
    expect(inStockRow.quantity).toBe(6);
    expect(await notifierDirection(soldOut.id)).toEqual(["restock"]);
    expect(await notifierDirection(inStock.id)).toEqual([]);
  });
});

describe("applyMovement: Movement Ledger", () => {
  async function ledger() {
    return db.select().from(stockMovements).orderBy(stockMovements.occurredAt);
  }

  it("records a sale with the stock level on either side of it", async () => {
    const inv = await seedVariant(5);

    await move({ reason: "sale", items: [{ inventoryId: inv.id, quantity: 2 }] });

    expect(await ledger()).toMatchObject([
      {
        shoeInventoryId: inv.id,
        reason: "sale",
        requested: 2,
        delta: -2,
        lendedDelta: 0,
        quantityBefore: 5,
        quantityAfter: 3,
        reconstructed: false,
      },
    ]);
  });

  it("names who made each movement, a correction included", async () => {
    process.env.AUTH_SECRET = "test-secret";
    const inv = await seedVariant(5);
    const { id } = await addEmployee(
      { name: "Amine", pin: "111111" },
      db as unknown as Executor,
    );
    const one = [{ inventoryId: inv.id, quantity: 1 }];

    await move({ reason: "sale", items: one });
    await move({ reason: "sale", items: one, actor: { kind: "owner" } });
    await move({
      reason: "correction",
      items: [{ inventoryId: inv.id, newQuantity: 9 }],
      actor: { kind: "employee", employeeId: id },
    });

    expect(await ledger()).toMatchObject([
      { reason: "sale", actorKind: null, actorEmployeeId: null },
      { reason: "sale", actorKind: "owner", actorEmployeeId: null },
      { reason: "correction", actorKind: "employee", actorEmployeeId: id },
    ]);
  });

  it("records what a sale asked for beside what the floor at zero let it take", async () => {
    const inv = await seedVariant(1);

    await move({ reason: "sale", items: [{ inventoryId: inv.id, quantity: 3 }] });

    expect(await ledger()).toMatchObject([
      { requested: 3, delta: -1, quantityBefore: 1, quantityAfter: 0 },
    ]);
  });

  it("gives every size of one movement the same event, and separate movements separate ones", async () => {
    const a = await seedVariant(4);
    const b = await seedVariant(4);

    await move({
      reason: "sale",
      items: [
        { inventoryId: a.id, quantity: 1 },
        { inventoryId: b.id, quantity: 1 },
      ],
    });
    await move({ reason: "sale", items: [{ inventoryId: a.id, quantity: 1 }] });

    const rows = await ledger();
    expect(rows).toHaveLength(3);
    expect(rows[0].groupId).toBe(rows[1].groupId);
    expect(rows[0].occurredAt).toEqual(rows[1].occurredAt);
    expect(rows[2].groupId).not.toBe(rows[0].groupId);
  });

  it("records lending and bringing back as a change of Holdings, not of Physical Quantity", async () => {
    const inv = await seedVariant(3);
    const b = await seedBorrower();

    await move({ reason: "lend", items: [{ inventoryId: inv.id, quantity: 2 }], borrowerId: b.id });
    await move({ reason: "return", items: [{ inventoryId: inv.id, quantity: 1 }], borrowerId: b.id });

    expect(await ledger()).toMatchObject([
      { reason: "lend", delta: 0, lendedDelta: 2, borrowerId: b.id, quantityBefore: 3, quantityAfter: 3 },
      { reason: "return", delta: 0, lendedDelta: -1, borrowerId: b.id, quantityBefore: 3, quantityAfter: 3 },
    ]);
  });

  it("records a Borrower's sale against both quantities, and its retour likewise", async () => {
    const inv = await seedVariant(3);
    const b = await seedBorrower();
    await move({ reason: "lend", items: [{ inventoryId: inv.id, quantity: 3 }], borrowerId: b.id });

    await move({ reason: "borrower-sale", items: [{ inventoryId: inv.id, quantity: 2 }], borrowerId: b.id });
    await move({ reason: "retour", items: [{ inventoryId: inv.id, quantity: 2 }], borrowerId: b.id });

    expect((await ledger()).slice(1)).toMatchObject([
      { reason: "borrower-sale", delta: -2, lendedDelta: -2, borrowerId: b.id },
      { reason: "retour", delta: 2, lendedDelta: 2, borrowerId: b.id },
    ]);
  });

  it("leaves an owner order's cancel with no Holdings change", async () => {
    const inv = await seedVariant(3);
    await move({ reason: "sale", items: [{ inventoryId: inv.id, quantity: 1 }] });

    await move({ reason: "cancel", items: [{ inventoryId: inv.id, quantity: 1 }] });

    expect((await ledger())[1]).toMatchObject({
      reason: "cancel",
      delta: 1,
      lendedDelta: 0,
      borrowerId: null,
    });
  });

  it("links a movement to the order and the arrivage it came from", async () => {
    const inv = await seedVariant(0);
    const [arrival] = await db.insert(arrivals).values({ reference: "Lot 7" }).returning();
    const status = await seedStatus();
    await db.insert(ordersTable).values({
      id: "DHD-1",
      nom_client: "Amine",
      telephone: "0555000000",
      adresse: "-",
      commune: "Alger",
      code_wilaya: "16",
      montant: "0",
      type: 1,
      stop_desk: 0,
      statusId: status.id,
    });

    await move({
      reason: "arrival",
      items: [{ inventoryId: inv.id, quantity: 6 }],
      arrivalId: arrival.id,
    });
    await move({
      reason: "sale",
      items: [{ inventoryId: inv.id, quantity: 1 }],
      orderId: "DHD-1",
    });

    expect(await ledger()).toMatchObject([
      { reason: "arrival", delta: 6, arrivalId: arrival.id, orderId: null },
      { reason: "sale", delta: -1, arrivalId: null, orderId: "DHD-1" },
    ]);
  });

  it("records a correction as the difference it made, with the owner's note", async () => {
    const inv = await seedVariant(5);

    await move({
      reason: "correction",
      items: [{ inventoryId: inv.id, newQuantity: 2 }],
      note: "  counted the shelf  ",
    });

    expect(await ledger()).toMatchObject([
      {
        reason: "correction",
        delta: -3,
        quantityBefore: 5,
        quantityAfter: 2,
        note: "counted the shelf",
      },
    ]);
  });

  it("records nothing for a correction that changes nothing, unless it carries a note", async () => {
    const inv = await seedVariant(5);

    await move({ reason: "correction", items: [{ inventoryId: inv.id, newQuantity: 5 }] });
    expect(await ledger()).toEqual([]);

    await move({
      reason: "correction",
      items: [{ inventoryId: inv.id, newQuantity: 5 }],
      note: "recounted, still 5",
    });
    expect(await ledger()).toMatchObject([{ delta: 0, note: "recounted, still 5" }]);
  });

  it("records a size created by its arrivage without flagging the gallery", async () => {
    const inv = await seedVariant(0);

    await move({
      reason: "arrival",
      items: [{ inventoryId: inv.id, quantity: 4, created: true }],
    });

    const [row] = await db.select().from(shoeInventory).where(eq(shoeInventory.id, inv.id));
    expect(row.quantity).toBe(4);
    expect(await ledger()).toMatchObject([
      { reason: "arrival", delta: 4, quantityBefore: 0, quantityAfter: 4 },
    ]);
    expect(await notifierDirection(inv.id)).toEqual([]);
  });
});

describe("applyMovement: Till Sale link", () => {
  async function seedTillSale() {
    const [sale] = await db
      .insert(tillSales)
      .values({ shopDay: "2026-12-01", saleNumber: 1, total: 0, cash: 0 })
      .returning();
    return sale;
  }

  it("writes the Till Sale's id on every ledger row of the call", async () => {
    const a = await seedVariant(3);
    const b = await seedVariant(3);
    const sale = await seedTillSale();

    await move({
      reason: "sale",
      tillSaleId: sale.id,
      items: [
        { inventoryId: a.id, quantity: 1 },
        { inventoryId: b.id, quantity: 2 },
      ],
    });
    await move({
      reason: "cancel",
      tillSaleId: sale.id,
      items: [{ inventoryId: a.id, quantity: 1 }],
    });

    const rows = await db.select().from(stockMovements);
    expect(rows).toHaveLength(3);
    expect(rows.every((r) => r.tillSaleId === sale.id && r.orderId === null)).toBe(true);
  });

  it("leaves the link empty when no Till Sale is named", async () => {
    const inv = await seedVariant(1);
    await move({ reason: "sale", items: [{ inventoryId: inv.id, quantity: 1 }] });
    const [row] = await db.select().from(stockMovements);
    expect(row.tillSaleId).toBeNull();
  });

  it("refuses an order and a Till Sale together, moving nothing", async () => {
    const inv = await seedVariant(3);
    const sale = await seedTillSale();
    await expect(
      move({
        reason: "sale",
        orderId: "DHD-1",
        tillSaleId: sale.id,
        items: [{ inventoryId: inv.id, quantity: 1 }],
      }),
    ).rejects.toThrow(/order or a Till Sale/);
    const [row] = await db.select().from(shoeInventory).where(eq(shoeInventory.id, inv.id));
    expect(row.quantity).toBe(3);
  });
});
