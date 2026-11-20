import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import {
  orderItems,
  ordersTable,
  shoeInventory,
  shoeModels,
  shoes,
  stautsGroupsTable,
} from "@/lib/schema";
import { overrideStatus } from "@/lib/orders/overrideStatus";
import {
  READY_TO_SHIP_STATUS_ID,
  DELIVERED_STATUS_ID,
  RETURNED_STATUS_ID,
  CANCELED_STATUS_ID,
  EN_LIVRAISON_STATUS_ID,
} from "@/lib/orders/status";
import { createTestDb, type TestDb } from "../testDb";
import type { Executor } from "@/lib/db";

let db: TestDb;

async function seedVariant(quantity: number) {
  const [model] = await db.insert(shoeModels).values({ modelName: "Air Force 1" }).returning();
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

describe("overrideStatus", () => {
  beforeEach(async () => {
    db = await createTestDb();
    await db.insert(stautsGroupsTable).values([
      { id: READY_TO_SHIP_STATUS_ID, name: "prete a expedier", external_statuses: [] },
      { id: EN_LIVRAISON_STATUS_ID, name: "en livraison", external_statuses: [] },
      { id: DELIVERED_STATUS_ID, name: "Livre", external_statuses: [] },
      { id: RETURNED_STATUS_ID, name: "retour", external_statuses: [] },
      { id: CANCELED_STATUS_ID, name: "Cancel", external_statuses: [] },
    ]);
  });

  it("transitions in-flight order to another in-flight status without stock side-effects", async () => {
    const inv = await seedVariant(5);
    const orderId = "ORD-STAT-1";

    await db.insert(ordersTable).values({
      id: orderId,
      nom_client: "Customer",
      telephone: "0555111111",
      adresse: "Alger",
      commune: "Alger",
      code_wilaya: "16",
      montant: "3000",
      type: 1,
      stop_desk: 0,
      statusId: READY_TO_SHIP_STATUS_ID,
    });

    const res = await overrideStatus(
      { orderId, targetStatusId: EN_LIVRAISON_STATUS_ID },
      { exec: db as unknown as Executor },
    );

    expect(res.ok).toBe(true);
    const [updated] = await db.select().from(ordersTable).where(eq(ordersTable.id, orderId));
    expect(updated.statusId).toBe(EN_LIVRAISON_STATUS_ID);

    // Stock unchanged
    const [invRow] = await db.select().from(shoeInventory).where(eq(shoeInventory.id, inv.id));
    expect(invRow.quantity).toBe(5);
  });

  it("transitions in-flight order to Cancel, restoring stock", async () => {
    const inv = await seedVariant(5);
    const orderId = "ORD-STAT-CANCEL";

    await db.insert(ordersTable).values({
      id: orderId,
      nom_client: "Customer",
      telephone: "0555111111",
      adresse: "Alger",
      commune: "Alger",
      code_wilaya: "16",
      montant: "3000",
      type: 1,
      stop_desk: 0,
      statusId: READY_TO_SHIP_STATUS_ID,
    });

    await db.insert(orderItems).values({
      orderId,
      shoeInventoryId: inv.id,
      quantity: 2,
    });

    const res = await overrideStatus(
      { orderId, targetStatusId: CANCELED_STATUS_ID },
      { exec: db as unknown as Executor },
    );

    expect(res.ok).toBe(true);
    const [updated] = await db.select().from(ordersTable).where(eq(ordersTable.id, orderId));
    expect(updated.statusId).toBe(CANCELED_STATUS_ID);

    // Stock restored 5 + 2 = 7
    const [invRow] = await db.select().from(shoeInventory).where(eq(shoeInventory.id, inv.id));
    expect(invRow.quantity).toBe(7);
  });

  it("transitions in-flight order to Retour, restoring stock", async () => {
    const inv = await seedVariant(4);
    const orderId = "ORD-STAT-RETOUR";

    await db.insert(ordersTable).values({
      id: orderId,
      nom_client: "Customer",
      telephone: "0555111111",
      adresse: "Alger",
      commune: "Alger",
      code_wilaya: "16",
      montant: "3000",
      type: 1,
      stop_desk: 0,
      statusId: EN_LIVRAISON_STATUS_ID,
    });

    await db.insert(orderItems).values({
      orderId,
      shoeInventoryId: inv.id,
      quantity: 1,
    });

    const res = await overrideStatus(
      { orderId, targetStatusId: RETURNED_STATUS_ID },
      { exec: db as unknown as Executor },
    );

    expect(res.ok).toBe(true);
    const [updated] = await db.select().from(ordersTable).where(eq(ordersTable.id, orderId));
    expect(updated.statusId).toBe(RETURNED_STATUS_ID);

    // Stock restored 4 + 1 = 5
    const [invRow] = await db.select().from(shoeInventory).where(eq(shoeInventory.id, inv.id));
    expect(invRow.quantity).toBe(5);
  });

  it("blocks backward transition from terminal state", async () => {
    const inv = await seedVariant(5);
    const orderId = "ORD-STAT-TERM";

    await db.insert(ordersTable).values({
      id: orderId,
      nom_client: "Customer",
      telephone: "0555111111",
      adresse: "Alger",
      commune: "Alger",
      code_wilaya: "16",
      montant: "3000",
      type: 1,
      stop_desk: 0,
      statusId: RETURNED_STATUS_ID,
    });

    const res = await overrideStatus(
      { orderId, targetStatusId: READY_TO_SHIP_STATUS_ID },
      { exec: db as unknown as Executor },
    );

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(400);
      expect(res.error).toContain("terminal");
    }
  });

  it("rejects manual override of Échange to Delivered per ADR-0009", async () => {
    const inv = await seedVariant(5);
    const orderId = "ORD-STAT-ECH-DELIV";

    await db.insert(ordersTable).values({
      id: orderId,
      nom_client: "Customer",
      telephone: "0555111111",
      adresse: "Alger",
      commune: "Alger",
      code_wilaya: "16",
      montant: "0",
      type: 2, // Échange
      stop_desk: 0,
      statusId: READY_TO_SHIP_STATUS_ID,
    });

    const res = await overrideStatus(
      { orderId, targetStatusId: DELIVERED_STATUS_ID },
      { exec: db as unknown as Executor },
    );

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(400);
      expect(res.error).toContain("ADR-0009");
    }
  });
});
