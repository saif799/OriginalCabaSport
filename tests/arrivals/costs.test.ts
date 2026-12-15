import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { arrivals, shoeInventory, shoeModels, shoes } from "@/lib/schema";
import { ArrivalError, saveArrival } from "@/lib/arrivals/saveArrival";
import {
  correctArrivalCosts,
  getArrivalCosts,
  listArrivals,
} from "@/lib/arrivals/costs";
import { resolveCost } from "@/lib/helpers";
import { confirmTillSale } from "@/lib/till/tillSales";
import { tillSaleLines } from "@/lib/schema";
import { createTestDb, type TestDb } from "../testDb";
import type { Executor } from "@/lib/db";

/**
 * An Arrivage's costs after the fact (ADR-0017): its Total Cost, and correcting
 * it on /admin/arrivals — which rewrites the catalog only for a colour's
 * latest Arrivage, and never a sale.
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
  own: Record<string, number> = {},
) {
  const { arrivalId } = await saveArrival(
    {
      lines: [
        {
          mode: "existing",
          shoeId,
          cost,
          sizes: Object.entries(sizes).map(([size, quantity]) => ({
            size,
            quantity,
            cost: own[size],
          })),
        },
      ],
    },
    exec,
  );
  return arrivalId;
}

/** Puts an arrivage back in time, so which one is a colour's latest is certain. */
async function dated(arrivalId: string, iso: string) {
  await db.update(arrivals).set({ createdAt: new Date(iso) }).where(eq(arrivals.id, arrivalId));
}

async function costOf(shoeId: string) {
  const rows = await db
    .select({
      size: shoeInventory.size,
      sizeCost: shoeInventory.cost,
      colourCost: shoes.cost,
      modelCost: shoeModels.cost,
    })
    .from(shoeInventory)
    .innerJoin(shoes, eq(shoeInventory.shoeId, shoes.id))
    .innerJoin(shoeModels, eq(shoes.modelId, shoeModels.id))
    .where(eq(shoeInventory.shoeId, shoeId));
  return Object.fromEntries(
    rows.map((r) => [r.size, resolveCost(r.modelCost, r.colourCost, r.sizeCost)]),
  );
}

/** One arrivage's costs as the Arrivages page shows them: `{ size: cost }` and the line's Cost. */
async function shownCosts(arrivalId: string) {
  const lines = await getArrivalCosts(arrivalId, exec);
  return Object.fromEntries(
    lines.map((line) => [
      line.shoeId,
      { line: line.cost, sizes: Object.fromEntries(line.sizes.map((s) => [s.size, s.cost])) },
    ]),
  );
}

async function totalOf(arrivalId: string) {
  const row = (await listArrivals(exec)).find((a) => a.id === arrivalId)!;
  return { totalCost: row.totalCost, complete: row.complete };
}

async function inventoryIdOf(shoeId: string, size: string) {
  const all = await db.select().from(shoeInventory).where(eq(shoeInventory.shoeId, shoeId));
  return all.find((r) => r.size === size)!.id;
}

describe("Total Cost", () => {
  it("is every piece times its Arrivage Cost", async () => {
    const red = await seedColour();
    const id = await receive(red.id, { "42": 2, "46": 1 }, 6000, { "46": 6500 });
    expect(await totalOf(id)).toEqual({ totalCost: 18500, complete: true });
  });

  it("is marked incomplete when any line is blank", async () => {
    const red = await seedColour("Red");
    const blue = await seedColour("Blue");
    const { arrivalId } = await saveArrival(
      {
        lines: [
          { mode: "existing", shoeId: red.id, cost: 6000, sizes: [{ size: "42", quantity: 2 }] },
          { mode: "existing", shoeId: blue.id, sizes: [{ size: "42", quantity: 5 }] },
        ],
      },
      exec,
    );
    expect(await totalOf(arrivalId)).toEqual({ totalCost: 12000, complete: false });
  });

  it("is none at all when every line is blank", async () => {
    const red = await seedColour();
    const id = await receive(red.id, { "42": 2 });
    expect(await totalOf(id)).toEqual({ totalCost: null, complete: false });
  });
});

describe("getArrivalCosts", () => {
  it("gives each line's Cost and each size's", async () => {
    const red = await seedColour();
    const id = await receive(red.id, { "42": 1, "43": 1, "46": 1 }, 6000, { "46": 6500 });
    expect(await shownCosts(id)).toEqual({
      [red.id]: { line: 6000, sizes: { "42": 6000, "43": 6000, "46": 6500 } },
    });
  });
});

describe("correctArrivalCosts", () => {
  it("on a colour's latest arrivage, rewrites the arrivage and the catalog", async () => {
    const red = await seedColour();
    const id = await receive(red.id, { "42": 1, "46": 1 }, 6000);

    await correctArrivalCosts(
      {
        arrivalId: id,
        lines: [{ shoeId: red.id, cost: 6200, sizes: [{ inventoryId: await inventoryIdOf(red.id, "46"), cost: 7000 }] }],
      },
      exec,
    );

    expect(await shownCosts(id)).toEqual({
      [red.id]: { line: 6200, sizes: { "42": 6200, "46": 7000 } },
    });
    expect(await costOf(red.id)).toEqual({ "42": 6200, "46": 7000 });
    expect(await totalOf(id)).toEqual({ totalCost: 13200, complete: true });
  });

  it("on an older arrivage, rewrites only the arrivage", async () => {
    const red = await seedColour();
    const older = await receive(red.id, { "42": 1 }, 6000);
    await dated(older, "2026-01-01T10:00:00Z");
    await receive(red.id, { "42": 1 }, 7000);

    await correctArrivalCosts({ arrivalId: older, lines: [{ shoeId: red.id, cost: 5000 }] }, exec);

    expect(await shownCosts(older)).toEqual({ [red.id]: { line: 5000, sizes: { "42": 5000 } } });
    expect(await costOf(red.id)).toEqual({ "42": 7000 });
  });

  it("fills in an arrivage from before Cost", async () => {
    const red = await seedColour();
    const id = await receive(red.id, { "42": 3 });

    await correctArrivalCosts({ arrivalId: id, lines: [{ shoeId: red.id, cost: 4000 }] }, exec);

    expect(await totalOf(id)).toEqual({ totalCost: 12000, complete: true });
    expect(await costOf(red.id)).toEqual({ "42": 4000 });
  });

  it("blanking a line leaves the catalog as it was", async () => {
    const red = await seedColour();
    const id = await receive(red.id, { "42": 1 }, 6000);

    await correctArrivalCosts({ arrivalId: id, lines: [{ shoeId: red.id, cost: null }] }, exec);

    expect(await shownCosts(id)).toEqual({ [red.id]: { line: null, sizes: { "42": null } } });
    expect(await costOf(red.id)).toEqual({ "42": 6000 });
  });

  it("never changes what arrived", async () => {
    const red = await seedColour();
    const id = await receive(red.id, { "42": 2 }, 6000);

    await correctArrivalCosts({ arrivalId: id, lines: [{ shoeId: red.id, cost: 6100 }] }, exec);

    const [line] = await getArrivalCosts(id, exec);
    expect(line.sizes.map((s) => s.quantity)).toEqual([2]);
  });

  it("never changes a Sold Cost frozen before it", async () => {
    const red = await seedColour();
    const id = await receive(red.id, { "42": 2 }, 6000);
    const inventoryId = await inventoryIdOf(red.id, "42");
    const sale = await confirmTillSale(
      {
        id: crypto.randomUUID(),
        basketDiscount: 0,
        cash: 1000,
        creditPart: 0,
        lines: [{ inventoryId, quantity: 1, chargedPrice: 1000, shownListPrice: null }],
      },
      { kind: "owner" },
      new Date(),
      exec,
    );
    expect(sale.ok).toBe(true);

    await correctArrivalCosts({ arrivalId: id, lines: [{ shoeId: red.id, cost: 9000 }] }, exec);

    const lines = await db.select().from(tillSaleLines);
    expect(lines.map((l) => l.soldCost)).toEqual([6000]);
    expect(await costOf(red.id)).toEqual({ "42": 9000 });
  });

  it("refuses a colour or size that is not on the arrivage, and a bad Cost", async () => {
    const red = await seedColour("Red");
    const blue = await seedColour("Blue");
    const id = await receive(red.id, { "42": 1 }, 6000);
    await receive(blue.id, { "42": 1 }, 6000);

    await expect(
      correctArrivalCosts({ arrivalId: id, lines: [{ shoeId: blue.id, cost: 1 }] }, exec),
    ).rejects.toBeInstanceOf(ArrivalError);
    await expect(
      correctArrivalCosts(
        { arrivalId: id, lines: [{ shoeId: red.id, cost: 1, sizes: [{ inventoryId: await inventoryIdOf(blue.id, "42"), cost: 2 }] }] },
        exec,
      ),
    ).rejects.toBeInstanceOf(ArrivalError);
    await expect(
      correctArrivalCosts({ arrivalId: id, lines: [{ shoeId: red.id, cost: 0 }] }, exec),
    ).rejects.toThrow(/whole number/);
    expect(await shownCosts(id)).toEqual({ [red.id]: { line: 6000, sizes: { "42": 6000 } } });
  });

  it("refuses an arrivage that does not exist", async () => {
    await expect(
      correctArrivalCosts({ arrivalId: crypto.randomUUID(), lines: [] }, exec),
    ).rejects.toBeInstanceOf(ArrivalError);
  });
});
