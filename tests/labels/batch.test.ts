import { beforeEach, describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { eq } from "drizzle-orm";
import type { Executor } from "@/lib/db";
import { arrivalBatch, batchPdf, labelsForBatch } from "@/lib/labels/batch";
import { MAX_COPIES_PER_LINE, MAX_LABELS_PER_BATCH } from "@/lib/labels/copies";
import { arrivalItems, arrivals, shoeInventory, shoeModels } from "@/lib/schema";
import { createTestDb, type TestDb } from "../testDb";
import { seedPiece } from "../till/seed";

let db: TestDb;
const exec = () => db as unknown as Executor;

beforeEach(async () => {
  db = await createTestDb();
});

describe("labelsForBatch: what a print request turns into", () => {
  it("repeats each colour's Label its count, in batch order", async () => {
    const white = await seedPiece(db, { color: "White", productCode: 111111 });
    const black = await seedPiece(db, {
      modelId: white.modelId,
      color: "Black",
      productCode: 222222,
    });

    const result = await labelsForBatch(
      [
        { shoeId: black.shoeId, copies: 1 },
        { shoeId: white.shoeId, copies: 2 },
      ],
      exec(),
    );
    expect(result.ok && result.labels.map((l) => l.productCode)).toEqual([
      222222, 111111, 111111,
    ]);
  });

  it("prints the colour's price over the Model's, never a size's own", async () => {
    const piece = await seedPiece(db, {
      productCode: 123456,
      basePrice: 5000,
      colourPrice: 6000,
      sizePrice: 7000,
    });
    const result = await labelsForBatch([{ shoeId: piece.shoeId, copies: 1 }], exec());
    expect(result).toEqual({
      ok: true,
      labels: [
        { modelName: "Air Force 1", color: "White", price: 6000, productCode: 123456 },
      ],
    });
  });

  it("gives an unpriced colour a Label with no price", async () => {
    const piece = await seedPiece(db, { productCode: 123456, basePrice: 0 });
    const result = await labelsForBatch([{ shoeId: piece.shoeId, copies: 1 }], exec());
    expect(result.ok && result.labels[0].price).toBeNull();
  });

  it("prints an archived colour, and a colour of an archived Model", async () => {
    const archived = await seedPiece(db, { productCode: 111111, archived: true });
    const ofArchivedModel = await seedPiece(db, { modelName: "Old", productCode: 222222 });
    await db
      .update(shoeModels)
      .set({ archived: true })
      .where(eq(shoeModels.id, ofArchivedModel.modelId));

    const result = await labelsForBatch(
      [
        { shoeId: archived.shoeId, copies: 1 },
        { shoeId: ofArchivedModel.shoeId, copies: 1 },
      ],
      exec(),
    );
    expect(result.ok && result.labels).toHaveLength(2);
  });

  it("refuses colours with no Product Code, naming each", async () => {
    const coded = await seedPiece(db, { productCode: 111111 });
    const uncoded = await seedPiece(db, { modelName: "Dunk", color: "Panda", productCode: null });
    const result = await labelsForBatch(
      [
        { shoeId: coded.shoeId, copies: 1 },
        { shoeId: uncoded.shoeId, copies: 3 },
      ],
      exec(),
    );
    expect(result).toEqual({
      ok: false,
      refusal: {
        kind: "no-product-code",
        colours: [{ shoeId: uncoded.shoeId, modelName: "Dunk", color: "Panda" }],
      },
    });
  });

  it("refuses a colour that does not exist", async () => {
    const result = await labelsForBatch([{ shoeId: "nope", copies: 1 }], exec());
    expect(result).toEqual({
      ok: false,
      refusal: { kind: "unknown-colour", shoeIds: ["nope"] },
    });
  });

  it("refuses counts out of bounds before reading anything", async () => {
    const piece = await seedPiece(db, { productCode: 123456 });
    const id = piece.shoeId;
    for (const lines of [
      [{ shoeId: id, copies: 0 }],
      [{ shoeId: id, copies: MAX_COPIES_PER_LINE + 1 }],
      Array.from({ length: MAX_LABELS_PER_BATCH / MAX_COPIES_PER_LINE + 1 }, () => ({
        shoeId: id,
        copies: MAX_COPIES_PER_LINE,
      })),
    ]) {
      const result = await labelsForBatch(lines, exec());
      expect(result.ok ? null : result.refusal.kind).toBe("invalid");
    }
  });
});

describe("batchPdf: the PDF a print request answers with", () => {
  it("has one 40 × 35 mm page per Label: 2 + 3 copies make 5 pages", async () => {
    const a = await seedPiece(db, { color: "White", productCode: 111111 });
    const b = await seedPiece(db, { modelId: a.modelId, color: "Black", productCode: 222222 });

    const result = await batchPdf(
      [
        { shoeId: a.shoeId, copies: 2 },
        { shoeId: b.shoeId, copies: 3 },
      ],
      exec(),
    );
    if (!result.ok) throw new Error(result.refusal.kind);
    const pages = (await PDFDocument.load(result.pdf)).getPages();
    expect(pages).toHaveLength(5);
    const mm = 72 / 25.4;
    for (const page of pages) {
      expect(page.getWidth()).toBeCloseTo(40 * mm, 3);
      expect(page.getHeight()).toBeCloseTo(35 * mm, 3);
    }
  });

  it("passes a refusal through, with no PDF", async () => {
    const result = await batchPdf([{ shoeId: "nope", copies: 1 }], exec());
    expect(result.ok).toBe(false);
  });
});

async function seedArrival(createdAt = new Date("2026-12-01T10:00:00Z")) {
  const [row] = await db.insert(arrivals).values({ createdAt }).returning();
  return row.id;
}

async function receive(arrivalId: string, inventoryId: string, quantity: number, at: Date) {
  await db
    .insert(arrivalItems)
    .values({ arrivalId, shoeInventoryId: inventoryId, quantity, createdAt: at });
}

describe("arrivalBatch: an arrivage's colours at the pieces received", () => {
  it("sums the pieces received per colour across sizes, by Model then colour", async () => {
    const white40 = await seedPiece(db, { color: "White", size: "40", productCode: 111111 });
    const white41 = await seedPiece(db, {
      shoeId: white40.shoeId,
      modelId: white40.modelId,
      size: "41",
    });
    const black = await seedPiece(db, {
      modelId: white40.modelId,
      color: "Black",
      productCode: 222222,
    });
    const samba = await seedPiece(db, { modelName: "Aaa Samba", color: "Green" });
    // One insert, one timestamp: the shape saveArrival writes.
    const at = new Date("2026-12-01T10:00:00Z");
    const id = await seedArrival();
    await receive(id, white40.id, 2, at);
    await receive(id, black.id, 4, at);
    await receive(id, white41.id, 3, at);
    await receive(id, samba.id, 1, at);

    expect(await arrivalBatch(id, exec())).toEqual([
      { shoeId: samba.shoeId, modelName: "Aaa Samba", color: "Green", received: 1 },
      { shoeId: black.shoeId, modelName: "Air Force 1", color: "Black", received: 4 },
      { shoeId: white40.shoeId, modelName: "Air Force 1", color: "White", received: 5 },
    ]);
  });

  it("reads the received snapshot, not today's stock", async () => {
    const piece = await seedPiece(db, { quantity: 6, productCode: 111111 });
    const id = await seedArrival();
    await receive(id, piece.id, 2, new Date());
    await db.update(shoeInventory).set({ quantity: 0 }).where(eq(shoeInventory.id, piece.id));

    expect((await arrivalBatch(id, exec()))![0].received).toBe(2);
  });

  it("leaves out another arrivage's lines", async () => {
    const piece = await seedPiece(db, { productCode: 111111 });
    const mine = await seedArrival();
    const other = await seedArrival();
    await receive(mine, piece.id, 1, new Date());
    await receive(other, piece.id, 9, new Date());

    expect((await arrivalBatch(mine, exec()))![0].received).toBe(1);
  });

  it("is null for an arrivage that does not exist, or an id that is no id", async () => {
    expect(await arrivalBatch(crypto.randomUUID(), exec())).toBeNull();
    expect(await arrivalBatch("not-a-uuid", exec())).toBeNull();
  });

  it("is an empty list for an arrivage with no lines", async () => {
    expect(await arrivalBatch(await seedArrival(), exec())).toEqual([]);
  });
});
