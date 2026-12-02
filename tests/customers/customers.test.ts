import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../testDb";
import type { Executor } from "@/lib/db";
import { ordersTable, stautsGroupsTable } from "@/lib/schema";
import {
  DELIVERED_STATUS_ID,
  READY_TO_SHIP_STATUS_ID,
  RETURNED_STATUS_ID,
} from "@/lib/orders/status";
import {
  CustomerRefused,
  PhoneTaken,
  addCustomer,
  findCustomersByPhone,
  getCustomer,
  getOnlineOrdersForCustomer,
  listCustomers,
  updateCustomer,
} from "@/lib/customers/customers";

let db: TestDb;
const exec = () => db as unknown as Executor;

beforeEach(async () => {
  db = await createTestDb();
});

const add = (name: string, phone: string, note?: string) =>
  addCustomer({ name, phone, note }, exec());

const NO_ONE = "00000000-0000-4000-8000-000000000000";

describe("addCustomer", () => {
  it("stores the Canonical Phone and trims the name and note", async () => {
    const { id } = await add("  Karim   Benali ", "+213 555 60 57 70", "  market  ");
    expect(await getCustomer(id, exec())).toMatchObject({
      id,
      name: "Karim Benali",
      phone: "0555605770",
      note: "market",
    });
  });

  it("stores an empty note as none", async () => {
    const a = await add("A", "0555605770", "   ");
    const b = await add("B", "0666605770");
    expect((await getCustomer(a.id, exec()))?.note).toBeNull();
    expect((await getCustomer(b.id, exec()))?.note).toBeNull();
  });

  it("refuses a missing name and a phone with no digits, adding nothing", async () => {
    await expect(add("   ", "0555605770")).rejects.toThrow(CustomerRefused);
    await expect(add("Karim", "call me")).rejects.toThrow(CustomerRefused);
    await expect(add("Karim", "")).rejects.toThrow(CustomerRefused);
    expect(await listCustomers({}, exec())).toEqual([]);
  });

  it("refuses a phone another Customer holds, in any spelling, and names them", async () => {
    const first = await add("Karim", "0555605770");
    const refusal = await add("Sara", "+213555605770").catch((e) => e);
    expect(refusal).toBeInstanceOf(PhoneTaken);
    expect(refusal).toBeInstanceOf(CustomerRefused);
    expect(refusal.existing).toEqual({
      id: first.id,
      name: "Karim",
      phone: "0555605770",
    });
    expect(await listCustomers({}, exec())).toHaveLength(1);
  });

  it("ends two simultaneous adds of one phone with one Customer and a refusal", async () => {
    const results = await Promise.allSettled([
      add("Karim", "0555605770"),
      add("Karim bis", "555605770"),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const refused = results.find((r) => r.status === "rejected");
    expect(refused?.status === "rejected" && refused.reason).toBeInstanceOf(
      PhoneTaken,
    );
    expect(await listCustomers({}, exec())).toHaveLength(1);
  });
});

describe("updateCustomer", () => {
  it("changes the name, phone and note", async () => {
    const { id } = await add("Karim", "0555605770");
    await updateCustomer(
      id,
      { name: " Karim B ", phone: "0666 11 22 33", note: " regular " },
      exec(),
    );
    expect(await getCustomer(id, exec())).toMatchObject({
      name: "Karim B",
      phone: "0666112233",
      note: "regular",
    });
  });

  it("refuses another Customer's phone and names them", async () => {
    const karim = await add("Karim", "0555605770");
    const sara = await add("Sara", "0666112233");
    const refusal = await updateCustomer(
      sara.id,
      { phone: "555 60 57 70" },
      exec(),
    ).catch((e) => e);
    expect(refusal).toBeInstanceOf(PhoneTaken);
    expect(refusal.existing).toEqual({
      id: karim.id,
      name: "Karim",
      phone: "0555605770",
    });
    expect((await getCustomer(sara.id, exec()))?.phone).toBe("0666112233");
  });

  it("accepts the Customer's own phone in another spelling", async () => {
    const { id } = await add("Karim", "0555605770");
    await updateCustomer(id, { name: "Karim B", phone: "+213555605770" }, exec());
    expect(await getCustomer(id, exec())).toMatchObject({
      name: "Karim B",
      phone: "0555605770",
    });
  });

  it("refuses a blank name or a phone with no digits, changing nothing", async () => {
    const { id } = await add("Karim", "0555605770");
    await expect(updateCustomer(id, { name: " " }, exec())).rejects.toThrow(
      CustomerRefused,
    );
    await expect(updateCustomer(id, { phone: "abc" }, exec())).rejects.toThrow(
      CustomerRefused,
    );
    expect(await getCustomer(id, exec())).toMatchObject({
      name: "Karim",
      phone: "0555605770",
    });
  });

  it("clears the note when it is emptied, and leaves it when not given", async () => {
    const { id } = await add("Karim", "0555605770", "cousin");
    await updateCustomer(id, { name: "Karim B" }, exec());
    expect((await getCustomer(id, exec()))?.note).toBe("cousin");
    await updateCustomer(id, { note: "  " }, exec());
    expect((await getCustomer(id, exec()))?.note).toBeNull();
  });

  it("says so for a Customer that does not exist, or an id that is no uuid", async () => {
    await expect(updateCustomer(NO_ONE, { name: "X" }, exec())).rejects.toThrow(
      /no such customer/i,
    );
    await expect(updateCustomer("nope", { name: "X" }, exec())).rejects.toThrow(
      /no such customer/i,
    );
  });
});

describe("getCustomer", () => {
  it("finds nobody for an unknown id or an id that is no uuid", async () => {
    expect(await getCustomer(NO_ONE, exec())).toBeNull();
    expect(await getCustomer("nope", exec())).toBeNull();
  });
});

describe("findCustomersByPhone", () => {
  it("finds by a prefix of 4+ digits, whatever the spelling", async () => {
    const { id } = await add("Karim", "0555605770");
    for (const typed of [
      "0555",
      "+213 555 6",
      "555 60",
      "0555605770",
      "213555605770",
    ]) {
      const found = await findCustomersByPhone(typed, exec());
      expect(
        found.map((c) => c.id),
        typed,
      ).toEqual([id]);
    }
  });

  it("finds nothing under 4 digits, or for a non-match", async () => {
    await add("Karim", "0555605770");
    expect(await findCustomersByPhone("055", exec())).toEqual([]);
    // 3 digits typed, even though canonicalising puts a zero in front.
    expect(await findCustomersByPhone("555", exec())).toEqual([]);
    expect(await findCustomersByPhone("+213 555", exec())).toEqual([]);
    expect(await findCustomersByPhone("", exec())).toEqual([]);
    expect(await findCustomersByPhone("abc", exec())).toEqual([]);
    expect(await findCustomersByPhone("0666", exec())).toEqual([]);
  });

  it("lists an exact match first", async () => {
    // Added first, so only the ranking can put the exact match ahead of it.
    const longer = await add("Long", "05556057701");
    const exact = await add("Exact", "0555605770");
    const found = await findCustomersByPhone("0555605770", exec());
    expect(found.map((c) => c.id)).toEqual([exact.id, longer.id]);
  });

  it("returns at most 10", async () => {
    for (let i = 0; i < 12; i++) {
      await add(`C${i}`, `05556057${String(i).padStart(2, "0")}`);
    }
    expect(await findCustomersByPhone("0555", exec())).toHaveLength(10);
  });
});

describe("listCustomers", () => {
  it("lists Customers who owe nothing by name", async () => {
    await add("Sara", "0666112233");
    await add("Amine", "0555605770");
    expect((await listCustomers({}, exec())).map((c) => c.name)).toEqual([
      "Amine",
      "Sara",
    ]);
  });

  it("filters by name, case-insensitively and by containing", async () => {
    await add("Karim Benali", "0555605770");
    await add("Sara", "0666112233");
    expect(
      (await listCustomers({ filter: "BENA" }, exec())).map((c) => c.name),
    ).toEqual(["Karim Benali"]);
  });

  it("filters by phone, however typed, by containing", async () => {
    await add("Karim", "0555605770");
    await add("Sara", "0666112233");
    for (const typed of ["+213 666 11", "11 22", "0666112233"]) {
      expect(
        (await listCustomers({ filter: typed }, exec())).map((c) => c.name),
        typed,
      ).toEqual(["Sara"]);
    }
  });

  it("treats a blank filter as no filter", async () => {
    await add("Karim", "0555605770");
    expect(await listCustomers({ filter: "  " }, exec())).toHaveLength(1);
  });

  it("does not take % or _ in a filter as wildcards", async () => {
    await add("Karim", "0555605770");
    expect(await listCustomers({ filter: "%" }, exec())).toEqual([]);
    expect(await listCustomers({ filter: "_" }, exec())).toEqual([]);
  });
});

describe("getOnlineOrdersForCustomer", () => {
  let n = 0;
  beforeEach(async () => {
    await db.insert(stautsGroupsTable).values([
      { id: READY_TO_SHIP_STATUS_ID, name: "prete a expedier" },
      { id: DELIVERED_STATUS_ID, name: "Livre" },
      { id: RETURNED_STATUS_ID, name: "retour" },
    ]);
  });

  const order = (
    telephone: string,
    statusId: string,
    createdAt: string,
    montant = "5000",
  ) =>
    db.insert(ordersTable).values({
      id: `T-${++n}`,
      nom_client: "Someone",
      telephone,
      adresse: "x",
      commune: "x",
      code_wilaya: "16",
      montant,
      type: 1,
      stop_desk: 0,
      statusId,
      createdAt,
    });

  it("is exactly the orders with that phone, newest first, with the Delivery Record", async () => {
    const { id } = await add("Karim", "+213555605770");
    await order("0555605770", DELIVERED_STATUS_ID, "2026-01-01", "4000");
    await order("0555605770", RETURNED_STATUS_ID, "2026-03-01", "6000");
    await order("0555605770", READY_TO_SHIP_STATUS_ID, "2026-02-01");
    await order("0666112233", DELIVERED_STATUS_ID, "2026-02-01");

    const result = await getOnlineOrdersForCustomer(id, exec());
    expect(result.orders.map((o) => o.createdAt)).toEqual([
      "2026-03-01",
      "2026-02-01",
      "2026-01-01",
    ]);
    expect(result.orders[0]).toMatchObject({
      statusName: "retour",
      amount: "6000",
    });
    expect(result.orders.every((o) => o.id.startsWith("T-"))).toBe(true);
    expect(result.deliveryRecord).toEqual({
      state: "mixed",
      delivered: 1,
      returned: 1,
    });
  });

  it("has no Delivery Record without a decided order, and no orders for no match", async () => {
    const { id } = await add("Karim", "0555605770");
    expect(await getOnlineOrdersForCustomer(id, exec())).toEqual({
      orders: [],
      deliveryRecord: null,
    });
    await order("0555605770", READY_TO_SHIP_STATUS_ID, "2026-02-01");
    const result = await getOnlineOrdersForCustomer(id, exec());
    expect(result.orders).toHaveLength(1);
    expect(result.deliveryRecord).toBeNull();
  });

  it("follows the Customer's phone when it is edited", async () => {
    const { id } = await add("Karim", "0555605770");
    await order("0555605770", DELIVERED_STATUS_ID, "2026-01-01");
    await order("0666112233", DELIVERED_STATUS_ID, "2026-02-01");
    await updateCustomer(id, { phone: "0666 11 22 33" }, exec());

    const result = await getOnlineOrdersForCustomer(id, exec());
    expect(result.orders.map((o) => o.createdAt)).toEqual(["2026-02-01"]);
  });

  it("leaves the orders' own phone untouched when the Customer's is edited", async () => {
    const { id } = await add("Karim", "0555605770");
    await order("0555605770", DELIVERED_STATUS_ID, "2026-01-01");
    await updateCustomer(id, { phone: "0666112233" }, exec());
    const [row] = await db.select().from(ordersTable);
    expect(row.telephone).toBe("0555605770");
  });

  it("is empty for a Customer that does not exist", async () => {
    expect(await getOnlineOrdersForCustomer(NO_ONE, exec())).toEqual({
      orders: [],
      deliveryRecord: null,
    });
  });
});
