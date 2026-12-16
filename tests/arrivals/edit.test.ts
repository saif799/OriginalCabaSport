import { beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import {
  ImageNotifierTable,
  arrivalItems,
  arrivals,
  shoeInventory,
  shoeModels,
  shoes,
  stockMovements,
} from "@/lib/schema";
import { ArrivalError, ArrivalNotFound, saveArrival } from "@/lib/arrivals/saveArrival";
import {
  deleteArrival,
  removeLine,
  setLineQuantity,
  updateArrivalDetails,
} from "@/lib/arrivals/edit";
import { applyMovement } from "@/lib/stock/movement";
import { createTestDb, type TestDb } from "../testDb";
import type { Executor } from "@/lib/db";

/**
 * Correcting an Arrivage after it was saved (ADR-0018): stock moves by the
 * difference, an `arrival-correction` takes pieces back out and floors at
 * zero, and a removed line or deleted arrivage leaves its trace in the ledger.
 */

let db: TestDb;
let exec: Executor;

beforeEach(async () => {
  db = await createTestDb();
  exec = db as unknown as Executor;
});

async function seedColour(color = "Red") {
  const [model] = await db.insert(shoeModels).values({ modelName: "Air Force 1" }).returning();
  const [shoe] = await db
    .insert(shoes)
    .values({ id: crypto.randomUUID().slice(0, 11), modelId: model.id, color })
    .returning();
  return shoe;
}

async function receive(
  shoeId: string,
  sizes: Record<string, number>,
  cost?: number,
  extra: { reference?: string } = {},
) {
  const { arrivalId } = await saveArrival(
    {
      ...extra,
      lines: [
        {
          mode: "existing",
          shoeId,
          cost,
          sizes: Object.entries(sizes).map(([size, quantity]) => ({ size, quantity })),
        },
      ],
    },
    exec,
  );
  return arrivalId;
}

async function stockOf(shoeId: string) {
  const rows = await db
    .select({ size: shoeInventory.size, quantity: shoeInventory.quantity })
    .from(shoeInventory)
    .where(eq(shoeInventory.shoeId, shoeId));
  return Object.fromEntries(rows.map((r) => [r.size, r.quantity]));
}

async function itemsOf(arrivalId: string) {
  return db
    .select({
      id: arrivalItems.id,
      size: shoeInventory.size,
      inventoryId: shoeInventory.id,
      quantity: arrivalItems.quantity,
      cost: arrivalItems.cost,
    })
    .from(arrivalItems)
    .innerJoin(shoeInventory, eq(arrivalItems.shoeInventoryId, shoeInventory.id))
    .where(eq(arrivalItems.arrivalId, arrivalId));
}

async function itemFor(arrivalId: string, size: string) {
  const item = (await itemsOf(arrivalId)).find((i) => i.size === size);
  if (!item) throw new Error(`no item for size ${size}`);
  return item;
}

async function ledger(reason: string) {
  return db
    .select({
      size: shoeInventory.size,
      delta: stockMovements.delta,
      requested: stockMovements.requested,
      arrivalId: stockMovements.arrivalId,
      note: stockMovements.note,
      groupId: stockMovements.groupId,
    })
    .from(stockMovements)
    .innerJoin(shoeInventory, eq(stockMovements.shoeInventoryId, shoeInventory.id))
    .where(eq(stockMovements.reason, reason));
}

describe("updateArrivalDetails", () => {
  it("rewrites the reference and the note, and moves no stock", async () => {
    const shoe = await seedColour();
    const arrivalId = await receive(shoe.id, { "42": 2 }, undefined, { reference: "Old" });

    await updateArrivalDetails(arrivalId, { reference: "  Invoice 12 ", note: "" }, exec);

    const [row] = await db.select().from(arrivals).where(eq(arrivals.id, arrivalId));
    expect(row.reference).toBe("Invoice 12");
    expect(row.note).toBeNull();
    expect(await stockOf(shoe.id)).toEqual({ "42": 2 });
  });

  it("refuses an arrivage that does not exist", async () => {
    await expect(
      updateArrivalDetails(crypto.randomUUID(), { reference: "x" }, exec),
    ).rejects.toBeInstanceOf(ArrivalNotFound);
  });
});

describe("setLineQuantity", () => {
  it("raising a line brings the difference in as an arrival on this arrivage", async () => {
    const shoe = await seedColour();
    const arrivalId = await receive(shoe.id, { "42": 2 });
    const item = await itemFor(arrivalId, "42");

    const result = await setLineQuantity(arrivalId, item.id, 5, exec);

    expect(result.floored).toBe(0);
    expect(await stockOf(shoe.id)).toEqual({ "42": 5 });
    expect((await itemFor(arrivalId, "42")).quantity).toBe(5);
    const arrivalsRows = await ledger("arrival");
    expect(arrivalsRows.map((r) => r.delta).sort()).toEqual([2, 3]);
    expect(arrivalsRows.every((r) => r.arrivalId === arrivalId)).toBe(true);
  });

  it("lowering a line takes the difference out as an arrival-correction", async () => {
    const shoe = await seedColour();
    const arrivalId = await receive(shoe.id, { "42": 5 });
    const item = await itemFor(arrivalId, "42");

    await setLineQuantity(arrivalId, item.id, 3, exec);

    expect(await stockOf(shoe.id)).toEqual({ "42": 3 });
    expect((await itemFor(arrivalId, "42")).quantity).toBe(3);
    const [row] = await ledger("arrival-correction");
    expect(row).toMatchObject({ size: "42", delta: -2, requested: 2, arrivalId });
    expect(row.note).toMatch(/5 → 3/);
  });

  it("floors at zero when pieces have already left, and says how many", async () => {
    const shoe = await seedColour();
    const arrivalId = await receive(shoe.id, { "42": 5 });
    const item = await itemFor(arrivalId, "42");
    await applyMovement(
      { reason: "sale", actor: null, items: [{ inventoryId: item.inventoryId, quantity: 4 }] },
      exec,
    );

    const result = await setLineQuantity(arrivalId, item.id, 1, exec);

    expect(await stockOf(shoe.id)).toEqual({ "42": 0 });
    expect(result.floored).toBe(3);
    expect((await itemFor(arrivalId, "42")).quantity).toBe(1);
  });

  it("the same quantity changes nothing", async () => {
    const shoe = await seedColour();
    const arrivalId = await receive(shoe.id, { "42": 2 });
    const item = await itemFor(arrivalId, "42");

    await setLineQuantity(arrivalId, item.id, 2, exec);

    expect(await ledger("arrival-correction")).toEqual([]);
    expect((await ledger("arrival")).length).toBe(1);
  });

  it("refuses a quantity below 1, and a line of another arrivage", async () => {
    const shoe = await seedColour();
    const a = await receive(shoe.id, { "42": 2 });
    const b = await receive(shoe.id, { "43": 2 });
    const item = await itemFor(a, "42");

    await expect(setLineQuantity(a, item.id, 0, exec)).rejects.toBeInstanceOf(ArrivalError);
    await expect(setLineQuantity(a, item.id, 1.5, exec)).rejects.toBeInstanceOf(ArrivalError);
    await expect(setLineQuantity(b, item.id, 3, exec)).rejects.toBeInstanceOf(ArrivalNotFound);
    expect(await stockOf(shoe.id)).toEqual({ "42": 2, "43": 2 });
  });

  it("flags the gallery when the correction empties a size", async () => {
    const shoe = await seedColour();
    const arrivalId = await receive(shoe.id, { "42": 3 });
    const item = await itemFor(arrivalId, "42");
    await applyMovement(
      { reason: "sale", actor: null, items: [{ inventoryId: item.inventoryId, quantity: 2 }] },
      exec,
    );
    await db.delete(ImageNotifierTable);

    // 1 in stock; taking 2 back out empties it.
    await setLineQuantity(arrivalId, item.id, 1, exec);

    const flags = await db.select().from(ImageNotifierTable);
    expect(flags.map((f) => f.direction)).toEqual(["remove"]);
  });
});

describe("removeLine", () => {
  it("takes the line's pieces back out and deletes it; the ledger keeps the trace", async () => {
    const shoe = await seedColour();
    const arrivalId = await receive(shoe.id, { "42": 2, "43": 4 });
    const item = await itemFor(arrivalId, "43");

    await removeLine(arrivalId, item.id, exec);

    expect(await stockOf(shoe.id)).toEqual({ "42": 2, "43": 0 });
    expect((await itemsOf(arrivalId)).map((i) => i.size)).toEqual(["42"]);
    const [row] = await ledger("arrival-correction");
    expect(row).toMatchObject({ size: "43", delta: -4, arrivalId });
    expect(row.note).toMatch(/removed/);
  });
});

describe("deleteArrival", () => {
  it("takes every line back out in one movement and deletes the arrivage", async () => {
    const shoe = await seedColour();
    const arrivalId = await receive(shoe.id, { "42": 2, "43": 4 }, 1500, {
      reference: "Invoice 7",
    });
    const sold = await itemFor(arrivalId, "42");
    await applyMovement(
      { reason: "sale", actor: null, items: [{ inventoryId: sold.inventoryId, quantity: 1 }] },
      exec,
    );

    const result = await deleteArrival(arrivalId, exec);

    expect(result.floored).toBe(1);
    expect(await stockOf(shoe.id)).toEqual({ "42": 0, "43": 0 });
    expect(await db.select().from(arrivals).where(eq(arrivals.id, arrivalId))).toEqual([]);
    expect(await itemsOf(arrivalId)).toEqual([]);

    const rows = await ledger("arrival-correction");
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((r) => r.groupId)).size).toBe(1);
    // The arrivage is gone, so the link is too; the note names it.
    expect(rows.every((r) => r.arrivalId === null)).toBe(true);
    expect(rows[0].note).toMatch(/Invoice 7.*deleted/);
    // The arrival rows survive, unlinked.
    expect((await ledger("arrival")).every((r) => r.arrivalId === null)).toBe(true);

    // The catalog's last Cost paid stays what was paid.
    const [colour] = await db.select().from(shoes).where(eq(shoes.id, shoe.id));
    expect(colour.cost).toBe(1500);
  });

  it("refuses an arrivage that does not exist", async () => {
    await expect(deleteArrival(crypto.randomUUID(), exec)).rejects.toBeInstanceOf(
      ArrivalNotFound,
    );
  });
});

describe("saveArrival onto an existing arrivage", () => {
  it("adds to a size already on it and creates the ones that are not", async () => {
    const shoe = await seedColour();
    const arrivalId = await receive(shoe.id, { "42": 2 }, 1500, { reference: "Keep" });

    const result = await saveArrival(
      {
        arrivalId,
        reference: "ignored",
        lines: [
          {
            mode: "existing",
            shoeId: shoe.id,
            cost: 1500,
            sizes: [
              { size: "42", quantity: 1 },
              { size: "44", quantity: 3 },
            ],
          },
        ],
      },
      exec,
    );

    expect(result.arrivalId).toBe(arrivalId);
    expect(await db.select().from(arrivals)).toHaveLength(1);
    const [row] = await db.select().from(arrivals);
    expect(row.reference).toBe("Keep");
    const items = await itemsOf(arrivalId);
    expect(Object.fromEntries(items.map((i) => [i.size, i.quantity]))).toEqual({
      "42": 3,
      "44": 3,
    });
    expect(await stockOf(shoe.id)).toEqual({ "42": 3, "44": 3 });
    expect((await ledger("arrival")).every((r) => r.arrivalId === arrivalId)).toBe(true);
  });

  it("refuses a different Cost for a size already on it", async () => {
    const shoe = await seedColour();
    const arrivalId = await receive(shoe.id, { "42": 2 }, 1500);

    await expect(
      saveArrival(
        {
          arrivalId,
          lines: [
            { mode: "existing", shoeId: shoe.id, cost: 1800, sizes: [{ size: "42", quantity: 1 }] },
          ],
        },
        exec,
      ),
    ).rejects.toThrow(/two different Costs/);
    expect(await stockOf(shoe.id)).toEqual({ "42": 2 });
  });

  it("writes the catalog Cost only for a colour whose latest arrivage this is", async () => {
    const shoe = await seedColour();
    const older = await receive(shoe.id, { "42": 2 }, 1000);
    await receive(shoe.id, { "43": 2 }, 1200);

    await saveArrival(
      {
        arrivalId: older,
        lines: [
          { mode: "existing", shoeId: shoe.id, cost: 1000, sizes: [{ size: "44", quantity: 1 }] },
        ],
      },
      exec,
    );

    const [colour] = await db.select().from(shoes).where(eq(shoes.id, shoe.id));
    expect(colour.cost).toBe(1200);

    const latest = await receive(shoe.id, { "45": 1 }, 1300);
    await saveArrival(
      {
        arrivalId: latest,
        lines: [
          { mode: "existing", shoeId: shoe.id, cost: 1300, sizes: [{ size: "46", quantity: 1 }] },
        ],
      },
      exec,
    );
    const [after] = await db.select().from(shoes).where(eq(shoes.id, shoe.id));
    expect(after.cost).toBe(1300);
    const [size46] = await db
      .select({ cost: shoeInventory.cost })
      .from(shoeInventory)
      .where(and(eq(shoeInventory.shoeId, shoe.id), eq(shoeInventory.size, "46")));
    expect(size46.cost).toBeNull();
  });

  it("refuses an arrivage that does not exist", async () => {
    const shoe = await seedColour();
    await expect(
      saveArrival(
        {
          arrivalId: crypto.randomUUID(),
          lines: [{ mode: "existing", shoeId: shoe.id, sizes: [{ size: "42", quantity: 1 }] }],
        },
        exec,
      ),
    ).rejects.toBeInstanceOf(ArrivalNotFound);
    expect(await stockOf(shoe.id)).toEqual({});
  });
});
