import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../testDb";
import {
  shoeInventory,
  shoeModels,
  shoes,
  stautsGroupsTable,
  stockMovements,
} from "@/lib/schema";
import type { Actor } from "@/lib/auth/actor";
import type { Executor } from "@/lib/db";
import type { DeliveryProvider } from "@/lib/delivery";
import { saveArrival } from "@/lib/arrivals/saveArrival";
import { cancelOrder } from "@/lib/orders/cancelOrder";
import { editOrder } from "@/lib/orders/editOrder";
import { overrideStatus } from "@/lib/orders/overrideStatus";
import { placeOrder, type OrderDraft } from "@/lib/orders/placeOrder";
import {
  CANCELED_STATUS_ID,
  READY_TO_SHIP_STATUS_ID,
  READY_TO_SHIP_STATUS_NAME,
} from "@/lib/orders/status";

/**
 * Every module that moves stock hands the person on to the Movement Ledger
 * (ADR-0015). The Échange resolver's half is in tests/orders/echange.test.ts.
 */

let db: TestDb;
const exec = () => db as unknown as Executor;
const owner: Actor = { kind: "owner" };

const provider: DeliveryProvider = {
  name: "dhd",
  createOrder: async () => ({ tracking: `FAKE-${crypto.randomUUID()}` }),
  deleteOrder: async () => ({ ok: true }),
  updateOrder: async () => ({ ok: true }),
  fetchStatuses: async () => [],
};

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(stautsGroupsTable).values([
    { id: READY_TO_SHIP_STATUS_ID, name: READY_TO_SHIP_STATUS_NAME },
    { id: CANCELED_STATUS_ID, name: "Cancel" },
  ]);
});

async function seedSize(size: string) {
  const [model] = await db
    .insert(shoeModels)
    .values({ modelName: "Air Force 1" })
    .returning();
  const [shoe] = await db
    .insert(shoes)
    .values({ id: `shoe-${crypto.randomUUID()}`, modelId: model.id, color: "White" })
    .returning();
  const [inv] = await db
    .insert(shoeInventory)
    .values({ shoeId: shoe.id, size, quantity: 5 })
    .returning();
  return { ...inv, modelId: model.id };
}

const contact = {
  nom_client: "Yacine",
  telephone: "0555000000",
  telephone_2: null,
  adresse: "Alger centre",
  commune: "Alger Centre",
  code_wilaya: "16",
  montant: "3000",
  remarque: null,
  stop_desk: 0,
};

async function order(inventoryId: string, actor?: Actor) {
  const draft: OrderDraft = {
    ...contact,
    produit: "Air Force 1",
    type: 1,
    source: "i",
    selectedSizeShoeId: [inventoryId],
    provider: "dhd",
    borrowerId: null,
  };
  const result = await placeOrder(draft, { exec: exec(), provider, actor });
  if (!result.ok) throw new Error(result.error);
  return result.orderId;
}

/** The ledger as [reason, who], oldest first. */
async function ledger() {
  const rows = await db
    .select({ reason: stockMovements.reason, who: stockMovements.actorKind })
    .from(stockMovements)
    .orderBy(stockMovements.occurredAt);
  return rows.map((row) => [row.reason, row.who]);
}

describe("who moved the stock", () => {
  it("is nobody for an order placed with no one signed in", async () => {
    await order((await seedSize("42")).id);
    expect(await ledger()).toEqual([["sale", null]]);
  });

  it("is carried by placing, editing and cancelling an order", async () => {
    const first = await seedSize("42");
    const second = await seedSize("43");
    const orderId = await order(first.id, owner);

    const edited = await editOrder(
      { ...contact, orderId, selectedSizeShoeId: [second.id] },
      { exec: exec(), provider, actor: owner },
    );
    expect(edited).toMatchObject({ ok: true });
    await cancelOrder(orderId, { exec: exec(), provider, actor: owner });

    const rows = await ledger();
    expect(rows.map(([reason]) => reason).sort()).toEqual([
      "cancel",
      "cancel",
      "sale",
      "sale",
    ]);
    expect(rows.every(([, who]) => who === "owner")).toBe(true);
  });

  it("is carried by a status override", async () => {
    const orderId = await order((await seedSize("42")).id);

    const result = await overrideStatus(
      { orderId, targetStatusId: CANCELED_STATUS_ID },
      { exec: exec(), actor: owner },
    );

    expect(result).toMatchObject({ ok: true });
    expect(await ledger()).toEqual([
      ["sale", null],
      ["cancel", "owner"],
    ]);
  });

  it("is carried by an arrivage", async () => {
    const { modelId } = await seedSize("42");

    await saveArrival(
      {
        lines: [
          {
            mode: "new",
            modelId,
            color: "Black",
            sizes: [{ size: "42", quantity: 2 }],
          },
        ],
      },
      exec(),
      owner,
    );

    expect(await ledger()).toEqual([["arrival", "owner"]]);
  });
});
