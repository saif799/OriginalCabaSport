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
import { cancelOrder } from "@/lib/orders/cancelOrder";
import {
  CANCELED_STATUS_ID,
  READY_TO_SHIP_STATUS_ID,
  DELIVERED_STATUS_ID,
} from "@/lib/orders/status";
import { ECHANGE_TYPE } from "@/lib/orders/orderType";
import { createTestDb, type TestDb } from "../testDb";
import type { Executor } from "@/lib/db";
import type { DeliveryProvider } from "@/lib/delivery";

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

function fakeProvider(overrides: Partial<DeliveryProvider> = {}): DeliveryProvider {
  return {
    name: "dhd",
    createOrder: async () => ({ tracking: `FAKE-${crypto.randomUUID()}` }),
    deleteOrder: async () => ({ ok: true }),
    fetchStatuses: async () => [],
    ...overrides,
  };
}

describe("cancelOrder", () => {
  beforeEach(async () => {
    db = await createTestDb();
    await db.insert(stautsGroupsTable).values([
      { id: READY_TO_SHIP_STATUS_ID, name: "prete a expedier", external_statuses: [] },
      { id: DELIVERED_STATUS_ID, name: "Livre", external_statuses: [] },
      { id: CANCELED_STATUS_ID, name: "Cancel", external_statuses: [] },
    ]);
  });

  it("cancels order, restores stock and updates status", async () => {
    const inv = await seedVariant(5);
    const orderId = "ORD-123";

    await db.insert(ordersTable).values({
      id: orderId,
      nom_client: "Amine",
      telephone: "0555000000",
      adresse: "Alger",
      commune: "Bab El Oued",
      code_wilaya: "16",
      montant: "5000",
      type: 1,
      stop_desk: 0,
      provider: "dhd",
      statusId: READY_TO_SHIP_STATUS_ID,
    });

    await db.insert(orderItems).values({
      orderId,
      shoeInventoryId: inv.id,
      quantity: 2,
    });

    let deleteCalledWith: string | null = null;
    const provider = fakeProvider({
      deleteOrder: async (tracking) => {
        deleteCalledWith = tracking;
        return { ok: true };
      },
    });

    const res = await cancelOrder(orderId, {
      provider,
      exec: db as unknown as Executor,
    });

    expect(res.ok).toBe(true);
    expect(deleteCalledWith).toBe(orderId);

    const [updatedOrder] = await db
      .select()
      .from(ordersTable)
      .where(eq(ordersTable.id, orderId));
    expect(updatedOrder.statusId).toBe(CANCELED_STATUS_ID);

    const [updatedInv] = await db
      .select()
      .from(shoeInventory)
      .where(eq(shoeInventory.id, inv.id));
    expect(updatedInv.quantity).toBe(7); // 5 + 2 restored
  });

  it("force cancel succeeds even when provider deleteOrder throws", async () => {
    const inv = await seedVariant(3);
    const orderId = "ORD-FORCE";

    await db.insert(ordersTable).values({
      id: orderId,
      nom_client: "Karim",
      telephone: "0555000000",
      adresse: "Oran",
      commune: "Oran",
      code_wilaya: "31",
      montant: "4000",
      type: 1,
      stop_desk: 0,
      provider: "dhd",
      statusId: READY_TO_SHIP_STATUS_ID,
    });

    await db.insert(orderItems).values({
      orderId,
      shoeInventoryId: inv.id,
      quantity: 1,
    });

    const provider = fakeProvider({
      deleteOrder: async () => {
        throw new Error("Courier 404 or connection error");
      },
    });

    const res = await cancelOrder(orderId, {
      provider,
      exec: db as unknown as Executor,
      force: true,
    });

    expect(res.ok).toBe(true);

    const [updatedOrder] = await db
      .select()
      .from(ordersTable)
      .where(eq(ordersTable.id, orderId));
    expect(updatedOrder.statusId).toBe(CANCELED_STATUS_ID);

    const [updatedInv] = await db
      .select()
      .from(shoeInventory)
      .where(eq(shoeInventory.id, inv.id));
    expect(updatedInv.quantity).toBe(4);
  });

  it("rejects cancelling an Échange that is not in ready-to-ship", async () => {
    const inv = await seedVariant(5);
    const orderId = "ECH-999";

    await db.insert(ordersTable).values({
      id: orderId,
      nom_client: "Sofiane",
      telephone: "0555000000",
      adresse: "Blida",
      commune: "Blida",
      code_wilaya: "09",
      montant: "0",
      type: ECHANGE_TYPE,
      stop_desk: 0,
      provider: "dhd",
      statusId: DELIVERED_STATUS_ID,
    });

    const res = await cancelOrder(orderId, {
      exec: db as unknown as Executor,
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(400);
      expect(res.error).toContain("ready to ship");
    }
  });
});
