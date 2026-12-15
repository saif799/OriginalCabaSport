import { beforeEach, describe, expect, it } from "vitest";
import type { Executor } from "@/lib/db";
import {
  coloursOfModel,
  describeSizes,
  findByProductCode,
  findColoursByIds,
  findColourById,
  searchTill,
} from "@/lib/till/lookup";
import { shoeInventory, shoeModels, shoes } from "@/lib/schema";
import { eq } from "drizzle-orm";
import { createTestDb, type TestDb } from "../testDb";
import { seedPiece } from "./seed";

let db: TestDb;
const exec = () => db as unknown as Executor;

beforeEach(async () => {
  db = await createTestDb();
});

describe("findByProductCode", () => {
  it("finds a colour by its code, with sizes in Size Scale order, counts and prices", async () => {
    const s40 = await seedPiece(db, { size: "40", quantity: 2, productCode: 123456, basePrice: 5000 });
    const same = { shoeId: s40.shoeId, modelId: s40.modelId };
    await seedPiece(db, { ...same, size: "36.5", quantity: 0 });
    await seedPiece(db, { ...same, size: "36", quantity: 1 });
    await seedPiece(db, { ...same, size: "41", quantity: 4, sizePrice: 5500 });

    const found = await findByProductCode("123456", exec());
    expect(found).toMatchObject({
      id: s40.shoeId,
      modelName: "Air Force 1",
      color: "White",
      kind: "shoes",
      sizeScale: "shoe-eu",
      productCode: 123456,
      price: 5000,
      archived: false,
    });
    expect(found!.sizes.map((s) => s.size)).toEqual(["36", "36.5", "40", "41"]);
    expect(found!.sizes.find((s) => s.size === "36.5")).toMatchObject({
      quantity: 0,
      price: 5000,
      ownPrice: false,
    });
    expect(found!.sizes.find((s) => s.size === "41")).toMatchObject({
      quantity: 4,
      price: 5500,
      ownPrice: true,
    });
  });

  it("finds an archived colour too", async () => {
    await seedPiece(db, { productCode: 222222, archived: true });
    expect(await findByProductCode("222222", exec())).toMatchObject({
      archived: true,
    });
  });

  it("finds nothing for a code that names no colour, or is not six digits", async () => {
    await seedPiece(db, { productCode: 123456 });
    expect(await findByProductCode("654321", exec())).toBeNull();
    expect(await findByProductCode("12345", exec())).toBeNull();
    expect(await findByProductCode("1234567", exec())).toBeNull();
    expect(await findByProductCode("12345a", exec())).toBeNull();
  });

  it("marks an unpriced size with a null price", async () => {
    await seedPiece(db, { productCode: 123456, basePrice: 0 });
    const found = await findByProductCode("123456", exec());
    expect(found!.price).toBeNull();
    expect(found!.sizes[0].price).toBeNull();
  });

  it("lists the Model's other colours, and not this one", async () => {
    const white = await seedPiece(db, { productCode: 111111, color: "White" });
    const black = await seedPiece(db, {
      modelId: white.modelId,
      color: "Black",
      productCode: 222222,
    });
    const found = await findByProductCode("111111", exec());
    expect(found!.otherColours).toEqual([
      { id: black.shoeId, color: "Black", productCode: 222222 },
    ]);
  });

  it("returns no cost unless asked, no holdings and no whole shoes row", async () => {
    await seedPiece(db, { productCode: 123456 });
    const found = (await findByProductCode("123456", exec()))!;
    expect(Object.keys(found).sort()).toEqual([
      "archived",
      "color",
      "id",
      "kind",
      "modelName",
      "otherColours",
      "price",
      "productCode",
      "sizeScale",
      "sizes",
    ]);
    expect(Object.keys(found.sizes[0]).sort()).toEqual([
      "inventoryId",
      "ownPrice",
      "price",
      "quantity",
      "size",
    ]);
  });
});

describe("searchTill", () => {
  it("matches the Model name and the colour name, any case, every word", async () => {
    const af1 = await seedPiece(db, { modelName: "Air Force 1", color: "White" });
    await seedPiece(db, { modelName: "Air Force 1", color: "Black" });
    await seedPiece(db, { modelName: "Samba", color: "White" });

    expect((await searchTill("air force white", exec())).map((c) => c.id)).toEqual([
      af1.shoeId,
    ]);
    expect(await searchTill("AIR", exec())).toHaveLength(2);
    expect(await searchTill("white", exec())).toHaveLength(2);
    expect(await searchTill("nothing like it", exec())).toEqual([]);
    expect(await searchTill("   ", exec())).toEqual([]);
  });

  it("lists live colours before archived ones, and still finds archived", async () => {
    const old = await seedPiece(db, { modelName: "Aaa Old", archived: true });
    const live = await seedPiece(db, { modelName: "Zzz New" });
    const found = await searchTill("white", exec());
    expect(found.map((c) => c.id)).toEqual([live.shoeId, old.shoeId]);
    expect(found.map((c) => c.archived)).toEqual([false, true]);
  });

  it("treats a % or _ typed as plain text", async () => {
    await seedPiece(db, { modelName: "Air Force 1" });
    expect(await searchTill("%", exec())).toEqual([]);
    expect(await searchTill("_", exec())).toEqual([]);
  });

  it("caps the list", async () => {
    for (let i = 0; i < 15; i++) await seedPiece(db, { modelName: `Model ${i}` });
    expect(await searchTill("model", exec())).toHaveLength(12);
  });
});

describe("findColourById", () => {
  it("opens one colour, and none for an unknown id", async () => {
    const piece = await seedPiece(db);
    expect((await findColourById(piece.shoeId, exec()))?.id).toBe(piece.shoeId);
    expect(await findColourById("nope", exec())).toBeNull();
  });
});

describe("describeSizes", () => {
  it("names the sizes that exist with today's price, and leaves out the ones that are gone", async () => {
    const a = await seedPiece(db, { basePrice: 6000, size: "43", quantity: 2 });
    const rows = await describeSizes([a.id, crypto.randomUUID()], exec());
    expect(rows).toEqual([
      {
        inventoryId: a.id,
        modelName: "Air Force 1",
        color: "White",
        kind: "shoes",
        size: "43",
        quantity: 2,
        price: 6000,
      },
    ]);
    expect(await describeSizes([], exec())).toEqual([]);
  });
});

describe("coloursOfModel", () => {
  it("lists every colour of the Model, archived ones too, and no other Model's", async () => {
    const white = await seedPiece(db, { color: "White", productCode: 111111 });
    const old = await seedPiece(db, { modelId: white.modelId, color: "Brown", archived: true });
    await seedPiece(db, { modelName: "Samba", color: "Green" });

    const found = await coloursOfModel(white.modelId, exec());
    expect(found.map((c) => [c.color, c.archived])).toEqual([
      ["White", false],
      ["Brown", true],
    ]);
    expect(found[1].id).toBe(old.shoeId);
    expect(Object.keys(found[0])).not.toContain("cost");
  });

  it("is empty for a Model with no colours, or no such Model", async () => {
    expect(await coloursOfModel(crypto.randomUUID(), exec())).toEqual([]);
    expect(await coloursOfModel("not-a-uuid", exec())).toEqual([]);
  });
});

describe("findColoursByIds", () => {
  it("opens each colour asked for, in the order asked, and skips unknown ids", async () => {
    const a = await seedPiece(db, { color: "White" });
    const b = await seedPiece(db, { modelId: a.modelId, color: "Black" });
    const found = await findColoursByIds([b.shoeId, "nope", a.shoeId], exec());
    expect(found.map((c) => c.id)).toEqual([b.shoeId, a.shoeId]);
    expect(await findColoursByIds([], exec())).toEqual([]);
  });
});

describe("the lookup with Cost (for those who may see it)", () => {
  it("carries each size's resolved Cost and the colour's, from a code, an id or a search", async () => {
    const s42 = await seedPiece(db, { productCode: 123456, modelName: "Air Max", color: "Red" });
    const s43 = await seedPiece(db, { shoeId: s42.shoeId, modelId: s42.modelId, size: "43" });
    await seedPiece(db, { shoeId: s42.shoeId, modelId: s42.modelId, size: "44" });
    await db.update(shoeModels).set({ cost: 4000 }).where(eq(shoeModels.id, s42.modelId));
    await db.update(shoes).set({ cost: 4500 }).where(eq(shoes.id, s42.shoeId));
    await db.update(shoeInventory).set({ cost: 5200 }).where(eq(shoeInventory.id, s43.id));

    const costs = (c: Awaited<ReturnType<typeof findColourById>>) => ({
      colour: c!.cost,
      sizes: Object.fromEntries(c!.sizes.map((s) => [s.size, s.cost])),
    });
    const expected = { colour: 4500, sizes: { "42": 4500, "43": 5200, "44": 4500 } };

    expect(costs(await findByProductCode("123456", exec(), { withCost: true }))).toEqual(expected);
    expect(costs(await findColourById(s42.shoeId, exec(), { withCost: true }))).toEqual(expected);
    expect(costs((await searchTill("air red", exec(), { withCost: true }))[0])).toEqual(expected);
  });

  it("says no cost (null) for a size no level gives one", async () => {
    await seedPiece(db, { productCode: 123456 });
    const found = (await findByProductCode("123456", exec(), { withCost: true }))!;
    expect(found.cost).toBeNull();
    expect(found.sizes[0].cost).toBeNull();
  });

  it("carries none without being asked", async () => {
    const piece = await seedPiece(db, { productCode: 123456 });
    await db.update(shoes).set({ cost: 4500 }).where(eq(shoes.id, piece.shoeId));
    const found = (await findByProductCode("123456", exec()))!;
    expect(found).not.toHaveProperty("cost");
    expect(found.sizes[0]).not.toHaveProperty("cost");
  });
});
