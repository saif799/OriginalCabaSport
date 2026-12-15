import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import {
  ImageNotifierTable,
  arrivalItems,
  arrivals,
  shoeInventory,
  shoeModels,
  shoes,
  stockMovements,
} from "@/lib/schema";
import { ArrivalError, saveArrival } from "@/lib/arrivals/saveArrival";
import { resolveCost } from "@/lib/helpers";
import { createTestDb, type TestDb } from "../testDb";
import type { Executor } from "@/lib/db";

let db: TestDb;

beforeEach(async () => {
  db = await createTestDb();
});

async function seedModel(
  modelName: string,
  values: Partial<typeof shoeModels.$inferInsert> = {},
) {
  const [model] = await db
    .insert(shoeModels)
    .values({ modelName, ...values })
    .returning();
  return model;
}

async function seedColour(
  modelId: string,
  color: string,
  sizes: Record<string, number> = {},
  values: Partial<typeof shoes.$inferInsert> = {},
) {
  const [shoe] = await db
    .insert(shoes)
    .values({ id: crypto.randomUUID().slice(0, 11), modelId, color, ...values })
    .returning();
  const entries = Object.entries(sizes);
  if (entries.length) {
    await db
      .insert(shoeInventory)
      .values(entries.map(([size, quantity]) => ({ shoeId: shoe.id, size, quantity })));
  }
  return shoe;
}

function save(lines: unknown, extra: { reference?: string; note?: string } = {}) {
  return saveArrival({ ...extra, lines }, db as unknown as Executor);
}

/** Physical Quantity of every size of one colour, as `{ size: quantity }`. */
async function stockOf(shoeId: string) {
  const rows = await db
    .select({ size: shoeInventory.size, quantity: shoeInventory.quantity })
    .from(shoeInventory)
    .where(eq(shoeInventory.shoeId, shoeId));
  return Object.fromEntries(rows.map((r) => [r.size, r.quantity]));
}

async function coloursOf(modelId: string) {
  return db.select().from(shoes).where(eq(shoes.modelId, modelId));
}

/** What the arrivage recorded as received, as `{ size: quantity }` per colour. */
async function receivedIn(arrivalId: string) {
  const rows = await db
    .select({
      shoeId: shoeInventory.shoeId,
      size: shoeInventory.size,
      quantity: arrivalItems.quantity,
    })
    .from(arrivalItems)
    .innerJoin(shoeInventory, eq(arrivalItems.shoeInventoryId, shoeInventory.id))
    .where(eq(arrivalItems.arrivalId, arrivalId));
  const out: Record<string, Record<string, number>> = {};
  for (const r of rows) (out[r.shoeId] ??= {})[r.size] = r.quantity;
  return out;
}

/** The Movement Ledger rows of one arrivage, as `{ size: delta }` per reason. */
async function ledgerOf(arrivalId: string) {
  const rows = await db
    .select({
      reason: stockMovements.reason,
      size: shoeInventory.size,
      delta: stockMovements.delta,
    })
    .from(stockMovements)
    .innerJoin(shoeInventory, eq(stockMovements.shoeInventoryId, shoeInventory.id))
    .where(eq(stockMovements.arrivalId, arrivalId));
  const out: Record<string, Record<string, number>> = {};
  for (const r of rows) (out[r.reason] ??= {})[r.size] = r.delta;
  return out;
}

/** Sizes the gallery was told came back into stock. */
async function restockFlags() {
  const rows = await db
    .select({ size: shoeInventory.size, direction: ImageNotifierTable.direction })
    .from(ImageNotifierTable)
    .innerJoin(shoeInventory, eq(ImageNotifierTable.shoeInventoryId, shoeInventory.id));
  return rows.filter((r) => r.direction === "restock").map((r) => r.size);
}

describe("saveArrival: a new colour", () => {
  it("creates one Product with one size row per size, each with its own quantity", async () => {
    const model = await seedModel("Air Force 1");

    const result = await save(
      [
        {
          mode: "new",
          modelId: model.id,
          color: "Red",
          sizes: [
            { size: "43", quantity: 2 },
            { size: "44", quantity: 4 },
          ],
        },
      ],
      { reference: "AR-1", note: "supplier X" },
    );

    const colours = await coloursOf(model.id);
    expect(colours).toHaveLength(1);
    expect(colours[0].color).toBe("Red");
    expect(await stockOf(colours[0].id)).toEqual({ "43": 2, "44": 4 });

    expect(result.created).toEqual([
      { shoeId: colours[0].id, modelName: "Air Force 1", color: "Red" },
    ]);
    expect(await receivedIn(result.arrivalId)).toEqual({
      [colours[0].id]: { "43": 2, "44": 4 },
    });
    const [arrival] = await db.select().from(arrivals);
    expect(arrival).toMatchObject({ id: result.arrivalId, reference: "AR-1", note: "supplier X" });
    // Sizes the arrivage created have their origin in the ledger too, and a
    // size nobody has seen before is not a restock.
    expect(await ledgerOf(result.arrivalId)).toEqual({ arrival: { "43": 2, "44": 4 } });
    expect(await restockFlags()).toEqual([]);
  });
});

describe("saveArrival: the duplicate guard", () => {
  it("makes one Product of the same new colour named on two lines, summing each size", async () => {
    const model = await seedModel("Air Force 1");

    const result = await save([
      {
        mode: "new",
        modelId: model.id,
        color: "Red",
        sizes: [
          { size: "43", quantity: 2 },
          { size: "44", quantity: 1 },
        ],
      },
      {
        mode: "new",
        modelId: model.id,
        color: "  red ",
        sizes: [
          { size: "44", quantity: 4 },
          { size: "45", quantity: 1 },
        ],
      },
    ]);

    const colours = await coloursOf(model.id);
    expect(colours).toHaveLength(1);
    expect(await stockOf(colours[0].id)).toEqual({ "43": 2, "44": 5, "45": 1 });
    expect(result.created).toEqual([
      { shoeId: colours[0].id, modelName: "Air Force 1", color: "Red" },
    ]);
    expect(await receivedIn(result.arrivalId)).toEqual({
      [colours[0].id]: { "43": 2, "44": 5, "45": 1 },
    });
  });

  it("keeps the same colour name on two different models apart", async () => {
    const af1 = await seedModel("Air Force 1");
    const dunk = await seedModel("Dunk Low");

    await save([
      { mode: "new", modelId: af1.id, color: "Red", sizes: [{ size: "43", quantity: 1 }] },
      { mode: "new", modelId: dunk.id, color: "Red", sizes: [{ size: "43", quantity: 1 }] },
    ]);

    expect(await coloursOf(af1.id)).toHaveLength(1);
    expect(await coloursOf(dunk.id)).toHaveLength(1);
  });
});

describe("saveArrival: a colour that already exists", () => {
  it("adds to the existing sizes and creates the ones it does not have", async () => {
    const model = await seedModel("Air Force 1");
    const white = await seedColour(model.id, "White", { "42": 3 });

    const result = await save([
      {
        mode: "existing",
        shoeId: white.id,
        sizes: [
          { size: "42", quantity: 2 },
          { size: "43", quantity: 1 },
        ],
      },
    ]);

    expect(await stockOf(white.id)).toEqual({ "42": 5, "43": 1 });
    expect(result.created).toEqual([]);
    expect(await receivedIn(result.arrivalId)).toEqual({
      [white.id]: { "42": 2, "43": 1 },
    });
  });

  it("resolves a 'new' colour that matches one by case and whitespace to that Product", async () => {
    const model = await seedModel("Air Force 1");
    const existing = await seedColour(model.id, "Triple Black", { "42": 1, "43": 0 });

    const result = await save([
      {
        mode: "new",
        modelId: model.id,
        color: " triple   BLACK ",
        sizes: [
          { size: "42", quantity: 2 },
          { size: "43", quantity: 1 },
        ],
      },
    ]);

    const colours = await coloursOf(model.id);
    expect(colours).toHaveLength(1);
    expect(colours[0].color).toBe("Triple Black");
    expect(await stockOf(existing.id)).toEqual({ "42": 3, "43": 1 });
    expect(result.created).toEqual([]);
    // It went in as an arrival Stock Movement, not as a bare insert.
    expect(await ledgerOf(result.arrivalId)).toEqual({ arrival: { "42": 2, "43": 1 } });
    expect(await restockFlags()).toEqual(["43"]);
  });

  it("sums a 'new' line and an 'existing' line that land on the same Product", async () => {
    const model = await seedModel("Air Force 1");
    const white = await seedColour(model.id, "White", { "42": 1 });

    const result = await save([
      { mode: "existing", shoeId: white.id, sizes: [{ size: "42", quantity: 2 }] },
      { mode: "new", modelId: model.id, color: "white", sizes: [{ size: "42", quantity: 3 }] },
    ]);

    expect(await stockOf(white.id)).toEqual({ "42": 6 });
    expect(await receivedIn(result.arrivalId)).toEqual({ [white.id]: { "42": 5 } });
  });
});

async function archivedFlags(modelId: string) {
  const [model] = await db.select().from(shoeModels).where(eq(shoeModels.id, modelId));
  const colours = await coloursOf(modelId);
  return {
    model: model.archived,
    colours: Object.fromEntries(colours.map((c) => [c.color, c.archived])),
  };
}

describe("saveArrival: archived colours and models", () => {
  it("unarchives an archived colour it restocks, and leaves its other colours alone", async () => {
    const model = await seedModel("Air Force 1");
    const red = await seedColour(model.id, "Red", { "42": 0 }, { archived: true });
    await seedColour(model.id, "Blue", {}, { archived: true });

    await save([{ mode: "existing", shoeId: red.id, sizes: [{ size: "42", quantity: 1 }] }]);

    expect(await archivedFlags(model.id)).toEqual({
      model: false,
      colours: { Red: false, Blue: true },
    });
  });

  it("unarchives the model too when the colour's model is archived", async () => {
    const model = await seedModel("Air Force 1", { archived: true });
    const red = await seedColour(model.id, "Red", {}, { archived: true });

    await save([{ mode: "existing", shoeId: red.id, sizes: [{ size: "42", quantity: 1 }] }]);

    expect(await archivedFlags(model.id)).toEqual({ model: false, colours: { Red: false } });
  });

  // Issue #25: Archived and Website Visibility are independent. Reusing
  // Archive was rejected precisely because a restock would put a Store only
  // item back online.
  it("never changes Website Visibility, even while it un-archives", async () => {
    const model = await seedModel("Tech Fleece Hoodie", {
      kind: "clothes",
      sizeScale: "letters",
      archived: true,
      websiteVisibility: "store-only",
    });
    const grey = await seedColour(model.id, "Grey", {}, { archived: true });

    await save([{ mode: "existing", shoeId: grey.id, sizes: [{ size: "M", quantity: 3 }] }]);

    const [after] = await db.select().from(shoeModels).where(eq(shoeModels.id, model.id));
    expect(after).toMatchObject({ archived: false, websiteVisibility: "store-only" });
  });

  it("restocks the archived colour rather than creating a second one of the same name", async () => {
    const model = await seedModel("Air Force 1");
    const red = await seedColour(model.id, "Red", { "42": 1 }, { archived: true });

    const result = await save([
      { mode: "new", modelId: model.id, color: "red", sizes: [{ size: "42", quantity: 2 }] },
    ]);

    expect(result.created).toEqual([]);
    expect(await stockOf(red.id)).toEqual({ "42": 3 });
    expect(await archivedFlags(model.id)).toEqual({ model: false, colours: { Red: false } });
  });

  it("unarchives an archived model that receives a new colour", async () => {
    const model = await seedModel("Air Force 1", { archived: true });

    await save([
      { mode: "new", modelId: model.id, color: "Red", sizes: [{ size: "42", quantity: 1 }] },
    ]);

    expect(await archivedFlags(model.id)).toEqual({ model: false, colours: { Red: false } });
  });

  it("unarchives nothing when the transaction it runs in fails", async () => {
    const model = await seedModel("Air Force 1", { archived: true });
    const red = await seedColour(model.id, "Red", { "42": 0 }, { archived: true });

    await expect(
      db.transaction(async (tx) => {
        await saveArrival(
          { lines: [{ mode: "existing", shoeId: red.id, sizes: [{ size: "42", quantity: 1 }] }] },
          tx as unknown as Executor,
        );
        throw new Error("the connection dropped");
      }),
    ).rejects.toThrow("the connection dropped");

    expect(await archivedFlags(model.id)).toEqual({ model: true, colours: { Red: true } });
    expect(await stockOf(red.id)).toEqual({ "42": 0 });
    expect(await db.select().from(arrivals)).toEqual([]);
  });
});

describe("saveArrival: what an arrivage does not touch", () => {
  it("leaves the model's price exactly as it was, for new and existing colours alike", async () => {
    const model = await seedModel("Air Force 1", { basePrice: 4500, compareAtPrice: 5200 });
    const white = await seedColour(model.id, "White", { "42": 1 });

    await save([
      { mode: "existing", shoeId: white.id, sizes: [{ size: "42", quantity: 1 }] },
      // The old payload carried prices on a new line and the route wrote them
      // onto the model. A stale client still sending them must change nothing.
      {
        mode: "new",
        modelId: model.id,
        color: "Red",
        sizes: [{ size: "42", quantity: 1 }],
        basePrice: 0,
        compareAtPrice: null,
      },
    ]);

    const [after] = await db.select().from(shoeModels).where(eq(shoeModels.id, model.id));
    expect(after).toMatchObject({ basePrice: 4500, compareAtPrice: 5200 });
  });
});

describe("saveArrival: the gallery", () => {
  it("flags a restock when a size at Physical Quantity 0 receives pairs", async () => {
    const model = await seedModel("Air Force 1");
    const white = await seedColour(model.id, "White", { "42": 0, "43": 2 });

    await save([
      {
        mode: "existing",
        shoeId: white.id,
        sizes: [
          { size: "42", quantity: 3 },
          { size: "43", quantity: 1 },
        ],
      },
    ]);

    expect(await restockFlags()).toEqual(["42"]);
    expect(await db.select().from(ImageNotifierTable)).toHaveLength(1);
  });
});

describe("saveArrival: a payload it refuses", () => {
  async function expectRefused(lines: unknown, message: RegExp) {
    const attempt = save(lines);
    await expect(attempt).rejects.toBeInstanceOf(ArrivalError);
    await expect(attempt).rejects.toThrow(message);
    // Refused means refused whole: no arrivage, no colour, no stock.
    expect(await db.select().from(arrivals)).toEqual([]);
  }

  it("refuses an arrivage with no lines", async () => {
    await expectRefused([], /No lines/);
    await expectRefused(undefined, /No lines/);
  });

  it("refuses a line with no sizes", async () => {
    const model = await seedModel("Air Force 1");
    await expectRefused(
      [{ mode: "new", modelId: model.id, color: "Red", sizes: [] }],
      /at least one size/,
    );
    expect(await coloursOf(model.id)).toEqual([]);
  });

  it("refuses a size whose quantity is not a whole number of 1 or more", async () => {
    const model = await seedModel("Air Force 1");
    const white = await seedColour(model.id, "White", { "42": 1 });

    for (const quantity of [0, -1, 1.5, "2", null]) {
      await expectRefused(
        [
          { mode: "existing", shoeId: white.id, sizes: [{ size: "42", quantity: 2 }] },
          { mode: "new", modelId: model.id, color: "Red", sizes: [{ size: "43", quantity }] },
        ],
        /quantity of 1 or more/,
      );
    }
    expect(await stockOf(white.id)).toEqual({ "42": 1 });
  });

  it("refuses a new colour with no name", async () => {
    const model = await seedModel("Air Force 1");
    await expectRefused(
      [{ mode: "new", modelId: model.id, color: "   ", sizes: [{ size: "42", quantity: 1 }] }],
      /model and a colour name/,
    );
  });

  it("refuses a shoe id where a model id belongs, naming it", async () => {
    await expectRefused(
      [{ mode: "new", modelId: "71f4c8482f5", color: "Red", sizes: [{ size: "42", quantity: 1 }] }],
      /Not a valid model id: 71f4c8482f5/,
    );
  });

  it("refuses a model that does not exist, naming it", async () => {
    const ghost = "229780d7-fe62-45f0-b104-295bab148621";
    await expectRefused(
      [{ mode: "new", modelId: ghost, color: "Red", sizes: [{ size: "42", quantity: 1 }] }],
      new RegExp(`Unknown model: ${ghost}`),
    );
  });

  it("ignores a reference or note that is not text rather than failing on it", async () => {
    const model = await seedModel("Air Force 1");

    await saveArrival(
      {
        reference: 42,
        note: { supplier: "X" },
        lines: [
          { mode: "new", modelId: model.id, color: "Red", sizes: [{ size: "42", quantity: 1 }] },
        ],
      },
      db as unknown as Executor,
    );

    const [arrival] = await db.select().from(arrivals);
    expect(arrival).toMatchObject({ reference: null, note: null });
  });

  it("refuses a colour that no longer exists, naming it", async () => {
    await expectRefused(
      [{ mode: "existing", shoeId: "gone1234567", sizes: [{ size: "42", quantity: 1 }] }],
      /Unknown colour: gone1234567/,
    );
  });
});

describe("saveArrival: the Model's Size Scale", () => {
  async function expectRefused(lines: unknown, message: RegExp) {
    const attempt = save(lines);
    await expect(attempt).rejects.toBeInstanceOf(ArrivalError);
    await expect(attempt).rejects.toThrow(message);
    expect(await db.select().from(arrivals)).toEqual([]);
  }

  it("stores a fixed scale's size in the scale's own spelling", async () => {
    const hoodie = await seedModel("Tech Fleece Hoodie", { kind: "clothes", sizeScale: "letters" });

    await save([
      {
        mode: "new",
        modelId: hoodie.id,
        color: "Grey",
        sizes: [
          { size: "xl", quantity: 2 },
          { size: "M", quantity: 1 },
          { size: " xl ", quantity: 1 },
        ],
      },
    ]);

    const [grey] = await coloursOf(hoodie.id);
    expect(await stockOf(grey.id)).toEqual({ XL: 3, M: 1 });
  });

  it("brings a One Size Model in on its single size", async () => {
    const cap = await seedModel("Jordan Cap", { kind: "accessories", sizeScale: "one-size" });

    await save([
      { mode: "new", modelId: cap.id, color: "Standard", sizes: [{ size: "one size", quantity: 5 }] },
    ]);

    const [standard] = await coloursOf(cap.id);
    expect(await stockOf(standard.id)).toEqual({ "One Size": 5 });
  });

  it("refuses a size that is not on a fixed scale, naming it and the scale", async () => {
    const hoodie = await seedModel("Tech Fleece Hoodie", { kind: "clothes", sizeScale: "letters" });
    await expectRefused(
      [{ mode: "new", modelId: hoodie.id, color: "Grey", sizes: [{ size: "XXXXL", quantity: 1 }] }],
      /XXXXL is not a size on Tech Fleece Hoodie's scale \(Letters\)/,
    );
    expect(await coloursOf(hoodie.id)).toEqual([]);
  });

  it("refuses a size off the scale of the colour an existing line names", async () => {
    const shorts = await seedModel("Club Short", { kind: "clothes", sizeScale: "clothing-numbers" });
    const black = await seedColour(shorts.id, "Black", { "40": 1 });

    await expectRefused(
      [{ mode: "existing", shoeId: black.id, sizes: [{ size: "41", quantity: 1 }] }],
      /41 is not a size on Club Short's scale \(Clothing Numbers\)/,
    );
    expect(await stockOf(black.id)).toEqual({ "40": 1 });
  });

  it("refuses a Shoe EU size written as a range", async () => {
    const model = await seedModel("Luka 77");
    await expectRefused(
      [{ mode: "new", modelId: model.id, color: "Blue", sizes: [{ size: "41/42", quantity: 1 }] }],
      /41\/42 is not a size on Luka 77's scale \(Shoe EU\)/,
    );
  });

  it("files 42.0 under the 42 a Shoe EU colour already has", async () => {
    const model = await seedModel("Air Force 1");
    const white = await seedColour(model.id, "White", { "42": 1 });

    await save([{ mode: "existing", shoeId: white.id, sizes: [{ size: "42.0", quantity: 2 }] }]);

    expect(await stockOf(white.id)).toEqual({ "42": 3 });
  });
});

/** The Cost each size of one colour resolves to in the catalog, as `{ size: cost }`. */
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

/** The Arrivage Cost of every size one arrivage received, as `{ size: cost }` per colour. */
async function arrivageCostsOf(arrivalId: string) {
  const rows = await db
    .select({ shoeId: shoeInventory.shoeId, size: shoeInventory.size, cost: arrivalItems.cost })
    .from(arrivalItems)
    .innerJoin(shoeInventory, eq(arrivalItems.shoeInventoryId, shoeInventory.id))
    .where(eq(arrivalItems.arrivalId, arrivalId));
  const out: Record<string, Record<string, number | null>> = {};
  for (const r of rows) (out[r.shoeId] ??= {})[r.size] = r.cost;
  return out;
}

describe("saveArrival: Arrivage Cost and the last Cost paid", () => {
  it("stores a line's Cost on every size it received and makes it the colour's Cost", async () => {
    const model = await seedModel("Air Force 1");
    const red = await seedColour(model.id, "Red", { "42": 1 });

    const { arrivalId } = await save([
      { mode: "existing", shoeId: red.id, cost: 6000, sizes: [
        { size: "42", quantity: 2 },
        { size: "43", quantity: 1 },
      ] },
    ]);

    expect(await arrivageCostsOf(arrivalId)).toEqual({ [red.id]: { "42": 6000, "43": 6000 } });
    expect(await costOf(red.id)).toEqual({ "42": 6000, "43": 6000 });
  });

  it("gives a new colour and its new sizes the line's Cost", async () => {
    const model = await seedModel("Air Max", { cost: 5000 });

    const { arrivalId, created } = await save([
      { mode: "new", modelId: model.id, color: "Blue", cost: 5500, sizes: [{ size: "40", quantity: 3 }] },
    ]);

    expect(await arrivageCostsOf(arrivalId)).toEqual({ [created[0].shoeId]: { "40": 5500 } });
    expect(await costOf(created[0].shoeId)).toEqual({ "40": 5500 });
  });

  it("stores a size's own Cost and makes it that size's Cost", async () => {
    const model = await seedModel("Air Force 1");
    const red = await seedColour(model.id, "Red");

    const { arrivalId } = await save([
      { mode: "existing", shoeId: red.id, cost: 6000, sizes: [
        { size: "42", quantity: 1 },
        { size: "46", quantity: 1, cost: 6500 },
      ] },
    ]);

    expect(await arrivageCostsOf(arrivalId)).toEqual({ [red.id]: { "42": 6000, "46": 6500 } });
    expect(await costOf(red.id)).toEqual({ "42": 6000, "46": 6500 });
  });

  it("takes a received size's old own Cost away, so the colour's new one applies", async () => {
    const model = await seedModel("Air Force 1");
    const red = await seedColour(model.id, "Red", {}, { cost: 5000 });
    await db.insert(shoeInventory).values({ shoeId: red.id, size: "46", quantity: 0, cost: 5800 });

    await save([
      { mode: "existing", shoeId: red.id, cost: 6000, sizes: [{ size: "46", quantity: 1 }] },
    ]);

    expect(await costOf(red.id)).toEqual({ "46": 6000 });
  });

  it("leaves the own Cost of a size the arrivage did not receive", async () => {
    const model = await seedModel("Air Force 1");
    const red = await seedColour(model.id, "Red", {}, { cost: 5000 });
    await db.insert(shoeInventory).values([
      { shoeId: red.id, size: "42", quantity: 0 },
      { shoeId: red.id, size: "46", quantity: 0, cost: 5800 },
    ]);

    await save([
      { mode: "existing", shoeId: red.id, cost: 6000, sizes: [{ size: "42", quantity: 1 }] },
    ]);

    expect(await costOf(red.id)).toEqual({ "42": 6000, "46": 5800 });
  });

  it("stores no cost for a blank line and leaves the catalog as it was", async () => {
    const model = await seedModel("Air Force 1", { cost: 4000 });
    const red = await seedColour(model.id, "Red", {}, { cost: 5000 });
    await db.insert(shoeInventory).values({ shoeId: red.id, size: "46", quantity: 0, cost: 5800 });

    const { arrivalId } = await save([
      { mode: "existing", shoeId: red.id, sizes: [
        { size: "42", quantity: 1 },
        { size: "46", quantity: 1 },
      ] },
    ]);

    expect(await arrivageCostsOf(arrivalId)).toEqual({ [red.id]: { "42": null, "46": null } });
    expect(await costOf(red.id)).toEqual({ "42": 5000, "46": 5800 });
  });

  it("keeps one Cost per size when one colour is staged on two lines", async () => {
    const model = await seedModel("Air Force 1");
    const red = await seedColour(model.id, "Red");

    const { arrivalId } = await save([
      { mode: "existing", shoeId: red.id, cost: 6000, sizes: [{ size: "42", quantity: 1 }] },
      { mode: "new", modelId: model.id, color: "red", cost: 6000, sizes: [{ size: "42", quantity: 1 }] },
    ]);

    expect(await receivedIn(arrivalId)).toEqual({ [red.id]: { "42": 2 } });
    expect(await arrivageCostsOf(arrivalId)).toEqual({ [red.id]: { "42": 6000 } });
  });

  it("leaves the catalog alone for sizes that came on a blank line of a costed colour", async () => {
    const model = await seedModel("Air Force 1");
    const red = await seedColour(model.id, "Red", {}, { cost: 5000 });
    await db.insert(shoeInventory).values({ shoeId: red.id, size: "46", quantity: 0, cost: 5800 });

    await save([
      { mode: "existing", shoeId: red.id, cost: 6000, sizes: [{ size: "42", quantity: 1 }] },
      { mode: "existing", shoeId: red.id, sizes: [{ size: "46", quantity: 1 }] },
    ]);

    expect(await costOf(red.id)).toEqual({ "42": 6000, "46": 5800 });
  });

  describe("refuses, saving nothing", () => {
    async function expectRefused(lines: unknown, message: RegExp) {
      const attempt = save(lines);
      await expect(attempt).rejects.toBeInstanceOf(ArrivalError);
      await expect(attempt).rejects.toThrow(message);
      expect(await db.select().from(arrivals)).toEqual([]);
    }

    it.each([0, -100, 5999.5, "6000"])("a Cost of %s", async (cost) => {
      const model = await seedModel("Air Force 1");
      const red = await seedColour(model.id, "Red");
      await expectRefused(
        [{ mode: "existing", shoeId: red.id, cost, sizes: [{ size: "42", quantity: 1 }] }],
        /whole number/,
      );
      await expectRefused(
        [{ mode: "existing", shoeId: red.id, cost: 6000, sizes: [{ size: "42", quantity: 1, cost }] }],
        /whole number/,
      );
    });

    it("a size's own Cost on a blank line", async () => {
      const model = await seedModel("Air Force 1");
      const red = await seedColour(model.id, "Red");
      await expectRefused(
        [{ mode: "existing", shoeId: red.id, sizes: [{ size: "42", quantity: 1, cost: 6000 }] }],
        /own Cost/,
      );
    });

    it("one size given two different Costs", async () => {
      const model = await seedModel("Air Force 1");
      const red = await seedColour(model.id, "Red");
      await expectRefused(
        [
          { mode: "existing", shoeId: red.id, cost: 6000, sizes: [{ size: "42", quantity: 1 }] },
          { mode: "existing", shoeId: red.id, cost: 6500, sizes: [{ size: "43", quantity: 1 }] },
        ],
        /two different Costs/,
      );
    });
  });
});
