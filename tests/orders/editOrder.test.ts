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
import { editOrder, type EditOrderDraft } from "@/lib/orders/editOrder";
import {
  READY_TO_SHIP_STATUS_ID,
  DELIVERED_STATUS_ID,
} from "@/lib/orders/status";
import { ECHANGE_TYPE } from "@/lib/orders/orderType";
import { createTestDb, type TestDb } from "../testDb";
import type { Executor } from "@/lib/db";
import type { DeliveryProvider } from "@/lib/delivery";

let db: TestDb;

async function seedVariant(quantity: number, size = "42", color = "White") {
  const [model] = await db.insert(shoeModels).values({ modelName: "Air Force 1" }).returning();
  const [shoe] = await db
    .insert(shoes)
    .values({ id: `shoe-${crypto.randomUUID()}`, modelId: model.id, color })
    .returning();
  const [inv] = await db
    .insert(shoeInventory)
    .values({ shoeId: shoe.id, size, quantity })
    .returning();
  return inv;
}

function fakeProvider(overrides: Partial<DeliveryProvider> = {}): DeliveryProvider {
  return {
    name: "dhd",
    createOrder: async () => ({ tracking: `FAKE-${crypto.randomUUID()}` }),
    deleteOrder: async () => ({ ok: true }),
    updateOrder: async () => ({ ok: true }),
    fetchStatuses: async () => [],
    ...overrides,
  };
}

describe("editOrder", () => {
  beforeEach(async () => {
    db = await createTestDb();
    await db.insert(stautsGroupsTable).values([
      { id: READY_TO_SHIP_STATUS_ID, name: "prete a expedier", external_statuses: [] },
      { id: DELIVERED_STATUS_ID, name: "Livre", external_statuses: [] },
    ]);
  });

  it("edits customer contact and address information while in ready-to-ship", async () => {
    const inv = await seedVariant(5);
    const orderId = "ORD-EDIT-1";

    await db.insert(ordersTable).values({
      id: orderId,
      nom_client: "Old Name",
      telephone: "0555111111",
      adresse: "Old Address",
      commune: "Alger",
      code_wilaya: "16",
      montant: "3000",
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

    let updateCalledWith: any = null;
    const provider = fakeProvider({
      updateOrder: async (input) => {
        updateCalledWith = input;
        return { ok: true };
      },
    });

    const draft: EditOrderDraft = {
      orderId,
      nom_client: "New Name",
      telephone: "0555222222",
      telephone_2: "0777333333",
      adresse: "New Address",
      commune: "Bab Ezzouar",
      code_wilaya: "16",
      montant: "3500",
      remarque: "Fragile",
      stop_desk: 1,
    };

    const res = await editOrder(draft, {
      provider,
      exec: db as unknown as Executor,
    });

    expect(res.ok).toBe(true);
    expect(updateCalledWith).toMatchObject({
      tracking: orderId,
      nom_client: "New Name",
      telephone: "0555222222",
      montant: "3500",
    });

    const [updated] = await db.select().from(ordersTable).where(eq(ordersTable.id, orderId));
    expect(updated.nom_client).toBe("New Name");
    expect(updated.telephone).toBe("0555222222");
    expect(updated.montant).toBe("3500");
    expect(updated.stop_desk).toBe(1);
    expect(updated.remarque).toBe("Fragile");
  });

  it("rejects edits if order is not in ready-to-ship", async () => {
    const inv = await seedVariant(5);
    const orderId = "ORD-EDIT-2";

    await db.insert(ordersTable).values({
      id: orderId,
      nom_client: "Test",
      telephone: "0555111111",
      adresse: "Address",
      commune: "Alger",
      code_wilaya: "16",
      montant: "3000",
      type: 1,
      stop_desk: 0,
      provider: "dhd",
      statusId: DELIVERED_STATUS_ID,
    });

    const res = await editOrder(
      {
        orderId,
        nom_client: "New Name",
        telephone: "0555222222",
        telephone_2: null,
        adresse: "Address",
        commune: "Alger",
        code_wilaya: "16",
        montant: "3000",
        remarque: null,
        stop_desk: 0,
      },
      { exec: db as unknown as Executor },
    );

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(400);
      expect(res.error).toContain("ready to ship");
    }
  });

  it("swaps product/size line items, restoring old stock and deducting new stock atomically", async () => {
    const invOld = await seedVariant(5, "42", "White");
    const invNew = await seedVariant(10, "43", "Black");
    const orderId = "ORD-EDIT-SWAP";

    await db.insert(ordersTable).values({
      id: orderId,
      nom_client: "Buyer",
      telephone: "0555111111",
      adresse: "Address",
      commune: "Alger",
      code_wilaya: "16",
      montant: "3000",
      type: 1,
      stop_desk: 0,
      provider: "dhd",
      statusId: READY_TO_SHIP_STATUS_ID,
    });

    await db.insert(orderItems).values({
      orderId,
      shoeInventoryId: invOld.id,
      quantity: 1,
    });

    const res = await editOrder(
      {
        orderId,
        nom_client: "Buyer",
        telephone: "0555111111",
        telephone_2: null,
        adresse: "Address",
        commune: "Alger",
        code_wilaya: "16",
        montant: "3200",
        remarque: null,
        stop_desk: 0,
        selectedSizeShoeId: [invNew.id],
      },
      {
        provider: fakeProvider(),
        exec: db as unknown as Executor,
      },
    );

    expect(res.ok).toBe(true);

    // Old variant restocked from 5 -> 6
    const [oldRow] = await db.select().from(shoeInventory).where(eq(shoeInventory.id, invOld.id));
    expect(oldRow.quantity).toBe(6);

    // New variant deducted from 10 -> 9
    const [newRow] = await db.select().from(shoeInventory).where(eq(shoeInventory.id, invNew.id));
    expect(newRow.quantity).toBe(9);

    // Order items replaced
    const items = await db.select().from(orderItems).where(eq(orderItems.orderId, orderId));
    expect(items.length).toBe(1);
    expect(items[0].shoeInventoryId).toBe(invNew.id);
  });

  it("rejects line item edits for Échange orders", async () => {
    const inv = await seedVariant(5);
    const orderId = "ORD-ECH";

    await db.insert(ordersTable).values({
      id: orderId,
      nom_client: "Exchange Customer",
      telephone: "0555111111",
      adresse: "Address",
      commune: "Alger",
      code_wilaya: "16",
      montant: "0",
      type: ECHANGE_TYPE,
      stop_desk: 0,
      provider: "dhd",
      statusId: READY_TO_SHIP_STATUS_ID,
    });

    const res = await editOrder(
      {
        orderId,
        nom_client: "Updated Name",
        telephone: "0555111111",
        telephone_2: null,
        adresse: "Address",
        commune: "Alger",
        code_wilaya: "16",
        montant: "0",
        remarque: null,
        stop_desk: 0,
        selectedSizeShoeId: [inv.id], // trying to modify line items
      },
      { exec: db as unknown as Executor },
    );

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(400);
      expect(res.error).toContain("Line items cannot be modified");
    }
  });
});
