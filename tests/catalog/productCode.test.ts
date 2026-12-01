import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { shoeModels, shoes } from "@/lib/schema";
import { saveArrival } from "@/lib/arrivals/saveArrival";
import {
  assignMissingProductCodes,
  drawProductCodes,
} from "@/lib/catalog/productCode";
import { createTestDb, type TestDb } from "../testDb";
import type { Executor } from "@/lib/db";

let db: TestDb;

beforeEach(async () => {
  db = await createTestDb();
});

const exec = () => db as unknown as Executor;

async function seedModel(modelName = "Air Force 1") {
  const [model] = await db.insert(shoeModels).values({ modelName }).returning();
  return model;
}

async function codeOf(shoeId: string) {
  const [row] = await db
    .select({ productCode: shoes.productCode })
    .from(shoes)
    .where(eq(shoes.id, shoeId));
  return row.productCode;
}

const newColour = (modelId: string, color: string) => ({
  mode: "new",
  modelId,
  color,
  sizes: [{ size: "42", quantity: 1 }],
});

describe("Product Code: given when a colour is created", () => {
  it("gives each new colour its own six-digit code", async () => {
    const model = await seedModel();

    const { created } = await saveArrival(
      { lines: [newColour(model.id, "Red"), newColour(model.id, "Blue")] },
      exec(),
    );

    const codes = await Promise.all(created.map((c) => codeOf(c.shoeId)));
    expect(codes).toHaveLength(2);
    for (const code of codes) {
      expect(Number.isInteger(code)).toBe(true);
      expect(code).toBeGreaterThanOrEqual(100000);
      expect(code).toBeLessThanOrEqual(999999);
    }
    expect(new Set(codes).size).toBe(2);
  });

  it("keeps the code when the colour is restocked, even after archiving", async () => {
    const model = await seedModel();
    const { created } = await saveArrival({ lines: [newColour(model.id, "Red")] }, exec());
    const [{ shoeId }] = created;
    const first = await codeOf(shoeId);
    expect(first).not.toBeNull();
    await db.update(shoes).set({ archived: true }).where(eq(shoes.id, shoeId));

    await saveArrival({ lines: [newColour(model.id, "red")] }, exec());

    expect(await codeOf(shoeId)).toBe(first);
  });
});

/** A colour as it sits in the table, with or without a code. */
async function seedColour(
  id: string,
  values: Partial<typeof shoes.$inferInsert> = {},
) {
  const model = await seedModel(id);
  await db.insert(shoes).values({ id, modelId: model.id, color: "White", ...values });
}

/** A `draw` that hands out the given numbers in order. */
const drawing = (...codes: number[]) => () => {
  const next = codes.shift();
  if (next === undefined) throw new Error("drew more codes than the test gave");
  return next;
};

describe("Product Code: never two colours on one", () => {
  it("draws again past a code an archived colour holds, and past a repeat", async () => {
    await seedColour("old", { productCode: 111111, archived: true });

    const codes = await drawProductCodes(
      2,
      exec(),
      drawing(111111, 222222, 222222, 333333),
    );

    expect(codes).toEqual([222222, 333333]);
  });

  it("is refused by the table if two colours are written with one", async () => {
    await seedColour("first", { productCode: 111111 });

    await expect(seedColour("second", { productCode: 111111 })).rejects.toThrow();
  });
});

describe("assignMissingProductCodes: the colours older than Product Codes", () => {
  beforeEach(async () => {
    await seedColour("coded", { productCode: 111111 });
    await seedColour("plain");
    await seedColour("archived", { archived: true });
  });

  it("only counts them on a dry run", async () => {
    const result = await assignMissingProductCodes({ apply: false }, exec());

    expect(result).toEqual({ missing: 2, assigned: 0 });
    expect(await codeOf("plain")).toBeNull();
  });

  it("gives each one a code, archived included, and leaves existing codes alone", async () => {
    const result = await assignMissingProductCodes({ apply: true }, exec());

    expect(result).toEqual({ missing: 2, assigned: 2 });
    expect(await codeOf("coded")).toBe(111111);
    const codes = [await codeOf("plain"), await codeOf("archived")];
    for (const code of codes) expect(String(code)).toMatch(/^[1-9]\d{5}$/);
    expect(new Set([111111, ...codes]).size).toBe(3);
  });

  it("changes nothing when run again", async () => {
    await assignMissingProductCodes({ apply: true }, exec());
    const first = await codeOf("plain");

    const again = await assignMissingProductCodes({ apply: true }, exec());

    expect(again).toEqual({ missing: 0, assigned: 0 });
    expect(await codeOf("plain")).toBe(first);
  });
});
