import { beforeEach, describe, expect, it } from "vitest";

import {
  LendedShoes,
  borrower,
  orderItems,
  ordersTable,
  shoeInventory,
  shoeModels,
  shoes,
  stautsGroupsTable,
} from "@/lib/schema";
import { DELIVERED_STATUS_ID, EN_LIVRAISON_STATUS_ID } from "@/lib/orders/status";
import { classifyNewModel } from "@/lib/catalog/kinds";
import { reclassificationBlocker } from "@/lib/catalog/models";
import { createTestDb, type TestDb } from "../testDb";
import type { Executor } from "@/lib/db";

let db: TestDb;

beforeEach(async () => {
  db = await createTestDb();
});

async function seedModel(values: Partial<typeof shoeModels.$inferInsert> = {}) {
  const [model] = await db
    .insert(shoeModels)
    .values({ modelName: "Air Force 1", ...values })
    .returning();
  return model;
}

async function seedSize(modelId: string, size: string, quantity: number) {
  const [shoe] = await db
    .insert(shoes)
    .values({ id: crypto.randomUUID().slice(0, 11), modelId, color: "White" })
    .returning();
  const [inv] = await db
    .insert(shoeInventory)
    .values({ shoeId: shoe.id, size, quantity })
    .returning();
  return inv;
}

async function lend(inventoryId: string, quantity: number) {
  const [b] = await db.insert(borrower).values({ name: "Yacine" }).returning();
  await db.insert(LendedShoes).values({ borrowerId: b.id, shoeInventoryId: inventoryId, quantity });
  return b;
}

async function borrowerOrder(id: string, borrowerId: string, inventoryId: string, statusId: string) {
  await db.insert(stautsGroupsTable).values({ id: statusId, name: statusId }).onConflictDoNothing();
  await db.insert(ordersTable).values({
    id,
    nom_client: "A",
    telephone: "0555",
    adresse: "x",
    commune: "x",
    code_wilaya: "16",
    montant: "1000",
    type: 1,
    stop_desk: 0,
    statusId,
    borrowerId,
  });
  await db.insert(orderItems).values({ orderId: id, shoeInventoryId: inventoryId });
}

/** Why the change is refused, in the owner's words — or null when it is allowed. */
const blocker = async (modelId: string, patch: Parameters<typeof reclassificationBlocker>[1]) =>
  (await reclassificationBlocker(modelId, patch, db as unknown as Executor))?.error ?? null;

describe("a new Model's Kind and Size Scale", () => {
  it("defaults to Shoes on Shoe EU", () => {
    expect(classifyNewModel({})).toEqual({
      kind: "shoes",
      sizeScale: "shoe-eu",
      websiteVisibility: "on-website",
    });
  });

  it("takes the scale its Kind pre-selects unless one is picked", () => {
    expect(classifyNewModel({ kind: "clothes" })).toEqual({
      kind: "clothes",
      sizeScale: "letters",
      websiteVisibility: "store-only",
    });
    expect(classifyNewModel({ kind: "accessories" })).toEqual({
      kind: "accessories",
      sizeScale: "one-size",
      websiteVisibility: "store-only",
    });
    expect(classifyNewModel({ kind: "clothes", sizeScale: "clothing-numbers" })).toEqual({
      kind: "clothes",
      sizeScale: "clothing-numbers",
      websiteVisibility: "store-only",
    });
  });

  it("refuses a Kind or a scale that is not on the list", () => {
    expect(classifyNewModel({ kind: "hats" })).toEqual({ error: expect.stringMatching(/Kind/) });
    expect(classifyNewModel({ kind: "clothes", sizeScale: "ages" })).toEqual({
      error: expect.stringMatching(/Size Scale/),
    });
  });
});

describe("changing a Model's Kind", () => {
  it("is allowed at any time while no Borrower holds any of it", async () => {
    const model = await seedModel();
    await seedSize(model.id, "42", 3);

    expect(await blocker(model.id, { kind: "clothes" })).toBeNull();
  });

  it("is refused away from Shoes while a Borrower holds a piece of it", async () => {
    const model = await seedModel();
    const inv = await seedSize(model.id, "42", 3);
    await lend(inv.id, 1);

    expect(await blocker(model.id, { kind: "accessories" })).toMatch(
      /A Borrower still holds pieces of Air Force 1/,
    );
    // Staying Shoes is no change at all.
    expect(await blocker(model.id, { kind: "shoes" })).toBeNull();
  });

  it("is refused away from Shoes while a Borrower's order of it is on its way", async () => {
    // A cancel or retour of that order would put the piece back at the
    // Borrower — on a Model that could no longer be held.
    const model = await seedModel();
    const inv = await seedSize(model.id, "42", 2);
    const b = await lend(inv.id, 1);
    await db.insert(LendedShoes).values({ borrowerId: b.id, shoeInventoryId: inv.id, quantity: -1 });
    await borrowerOrder("T-1", b.id, inv.id, EN_LIVRAISON_STATUS_ID);

    expect(await blocker(model.id, { kind: "clothes" })).toMatch(
      /A Borrower's order of Air Force 1 is still on its way/,
    );
  });

  it("is allowed once that Borrower's order has resolved", async () => {
    const model = await seedModel();
    const inv = await seedSize(model.id, "42", 2);
    const b = await lend(inv.id, 1);
    await db.insert(LendedShoes).values({ borrowerId: b.id, shoeInventoryId: inv.id, quantity: -1 });
    await borrowerOrder("T-2", b.id, inv.id, DELIVERED_STATUS_ID);

    expect(await blocker(model.id, { kind: "clothes" })).toBeNull();
  });

  it("is allowed again once every lent piece has come back", async () => {
    const model = await seedModel();
    const inv = await seedSize(model.id, "42", 3);
    const b = await lend(inv.id, 2);
    await db.insert(LendedShoes).values({ borrowerId: b.id, shoeInventoryId: inv.id, quantity: -2 });

    expect(await blocker(model.id, { kind: "clothes" })).toBeNull();
  });
});

describe("changing a Model's Size Scale", () => {
  it("is allowed while the Model has no sizes", async () => {
    const model = await seedModel();
    expect(await blocker(model.id, { sizeScale: "letters" })).toBeNull();
  });

  it("is refused while any of its sizes holds a piece", async () => {
    const model = await seedModel({ kind: "clothes", sizeScale: "letters" });
    await seedSize(model.id, "M", 0);
    await seedSize(model.id, "L", 2);

    expect(await blocker(model.id, { sizeScale: "clothing-numbers" })).toMatch(
      /Air Force 1 still has pieces in stock.*correct its stock to zero first/,
    );
    // Re-sending the scale it already has changes nothing.
    expect(await blocker(model.id, { sizeScale: "letters" })).toBeNull();
  });

  it("is allowed once its stock has been corrected to zero", async () => {
    const model = await seedModel({ kind: "clothes", sizeScale: "letters" });
    await seedSize(model.id, "M", 0);

    expect(await blocker(model.id, { sizeScale: "one-size" })).toBeNull();
  });

  it("reports an unknown Model as not found, not as a refusal", async () => {
    const ghost = "229780d7-fe62-45f0-b104-295bab148621";
    expect(
      await reclassificationBlocker(ghost, { kind: "clothes" }, db as unknown as Executor),
    ).toEqual({ status: 404, error: "Model not found" });
  });
});
