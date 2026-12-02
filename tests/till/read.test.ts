import { beforeEach, describe, expect, it } from "vitest";
import { tillSaleLines, tillSales } from "@/lib/schema";
import { addEmployee } from "@/lib/auth/employees";
import type { Actor } from "@/lib/auth/actor";
import type { Executor } from "@/lib/db";
import { confirmTillSale, voidTillSale } from "@/lib/till/tillSales";
import {
  countTillSalesToday,
  listTillSales,
  todaysTillSales,
} from "@/lib/till/read";
import { createTestDb, type TestDb } from "../testDb";
import { seedCustomer, seedPiece } from "./seed";

let db: TestDb;
const exec = () => db as unknown as Executor;

const OWNER: Actor = { kind: "owner" };
const NOON = new Date("2026-11-30T11:00:00Z");
const LATER = new Date("2026-11-30T14:00:00Z");
const YESTERDAY = new Date("2026-11-29T11:00:00Z");

beforeEach(async () => {
  process.env.AUTH_SECRET = "test-secret";
  db = await createTestDb();
});

async function sell(
  actor: Actor,
  at: Date,
  extra: {
    modelName?: string;
    freeName?: string;
    customerId?: string;
  } = {},
) {
  const piece = await seedPiece(db, {
    modelName: extra.modelName ?? "Air Force 1",
    basePrice: 5000,
  });
  const lines = [
    { inventoryId: piece.id, quantity: 1, chargedPrice: 4000, shownListPrice: 5000 },
    ...(extra.freeName
      ? [{ freeName: extra.freeName, quantity: 1, chargedPrice: 100 }]
      : []),
  ];
  const total = 4000 + (extra.freeName ? 100 : 0);
  const result = await confirmTillSale(
    {
      id: crypto.randomUUID(),
      lines,
      basketDiscount: 0,
      cash: extra.customerId ? 0 : total,
      creditPart: extra.customerId ? total : 0,
      customerId: extra.customerId,
    },
    actor,
    at,
    exec(),
  );
  if (!result.ok) throw new Error(JSON.stringify(result));
  return result.sale;
}

describe("todaysTillSales", () => {
  it("lists today's sales by everyone, newest first, each line with both prices", async () => {
    const { id: employeeId } = await addEmployee({ name: "Amine", pin: "111111" }, exec());
    await sell(OWNER, NOON);
    await sell({ kind: "employee", employeeId }, LATER, { freeName: "Laces" });
    await sell(OWNER, YESTERDAY);

    const today = await todaysTillSales(LATER, exec());
    expect(today.map((s) => [s.saleNumber, s.seller])).toEqual([
      [2, "Amine"],
      [1, "Owner"],
    ]);
    const [second] = today;
    expect(second).toMatchObject({
      shopDay: "2026-11-30",
      total: 4100,
      cash: 4100,
      creditPart: 0,
      hasFreeLine: true,
      voided: null,
      customer: null,
    });
    expect(second.lines).toEqual([
      expect.objectContaining({
        modelName: "Air Force 1",
        color: "White",
        size: "42",
        quantity: 1,
        listPrice: 5000,
        chargedPrice: 4000,
        freeName: null,
      }),
      expect.objectContaining({
        inventoryId: null,
        freeName: "Laces",
        modelName: null,
        listPrice: null,
        chargedPrice: 100,
      }),
    ]);
  });

  it("keeps a voided sale in the list, marked with who voided it", async () => {
    const { id: employeeId } = await addEmployee({ name: "Sara", pin: "222222" }, exec());
    const sale = await sell(OWNER, NOON);
    await voidTillSale(sale.id, { kind: "employee", employeeId }, LATER, exec());

    const [row] = await todaysTillSales(LATER, exec());
    expect(row.voided).toEqual({ at: LATER, by: "Sara" });
    expect(await countTillSalesToday(LATER, exec())).toBe(0);
  });

  it("names the Customer on a sale with a Credit Part", async () => {
    const customer = await seedCustomer(db, "0555605770");
    await sell(OWNER, NOON, { customerId: customer.id });
    const [row] = await todaysTillSales(LATER, exec());
    expect(row.customer).toEqual({ id: customer.id, name: "Karim", phone: "0555605770" });
    expect(row.creditPart).toBe(4000);
  });
});

describe("listTillSales filters", () => {
  it("filters by Seller, the Owner or one Employee", async () => {
    const { id: employeeId } = await addEmployee({ name: "Amine", pin: "111111" }, exec());
    await sell(OWNER, NOON);
    await sell({ kind: "employee", employeeId }, NOON);

    const mine = await listTillSales({ seller: employeeId }, { limit: 10 }, exec());
    expect(mine.sales.map((s) => s.seller)).toEqual(["Amine"]);
    const owner = await listTillSales({ seller: "owner" }, { limit: 10 }, exec());
    expect(owner.sales.map((s) => s.seller)).toEqual(["Owner"]);
    expect((await listTillSales({}, { limit: 10 }, exec())).total).toBe(2);
  });

  it("filters to the sales with a Free Line", async () => {
    await sell(OWNER, NOON);
    await sell(OWNER, NOON, { freeName: "Scarf" });
    const found = await listTillSales({ withFreeLines: true }, { limit: 10 }, exec());
    expect(found.sales).toHaveLength(1);
    expect(found.sales[0].hasFreeLine).toBe(true);
  });

  it("filters by shop day, inclusive at both ends", async () => {
    await sell(OWNER, YESTERDAY);
    await sell(OWNER, NOON);
    expect(
      (await listTillSales({ from: "2026-11-30", to: "2026-11-30" }, { limit: 10 }, exec())).total,
    ).toBe(1);
    expect(
      (await listTillSales({ from: "2026-11-29", to: "2026-11-30" }, { limit: 10 }, exec())).total,
    ).toBe(2);
    expect((await listTillSales({ to: "2026-11-28" }, { limit: 10 }, exec())).total).toBe(0);
  });

  it("searches Model name, colour, Free Line name and Customer name or phone", async () => {
    const customer = await seedCustomer(db, "0555605770");
    await sell(OWNER, NOON, { modelName: "Samba" });
    await sell(OWNER, NOON, { modelName: "Gazelle", freeName: "Hat" });
    await sell(OWNER, NOON, { modelName: "Campus", customerId: customer.id });

    const find = async (search: string) =>
      (await listTillSales({ search }, { limit: 10 }, exec())).sales.length;
    expect(await find("samba")).toBe(1);
    expect(await find("white")).toBe(3);
    expect(await find("hat")).toBe(1);
    expect(await find("karim")).toBe(1);
    expect(await find("0555 60 57")).toBe(1);
    expect(await find("nothing")).toBe(0);
  });

  it("pages, and counts every match", async () => {
    for (let i = 0; i < 3; i++) await sell(OWNER, NOON);
    const first = await listTillSales({}, { limit: 2 }, exec());
    const second = await listTillSales({}, { limit: 2, offset: 2 }, exec());
    expect(first.total).toBe(3);
    expect(first.sales.map((s) => s.saleNumber)).toEqual([3, 2]);
    expect(second.sales.map((s) => s.saleNumber)).toEqual([1]);
  });
});

describe("a pre-till sale", () => {
  it("reads with no price and no Seller", async () => {
    const piece = await seedPiece(db);
    const [sale] = await db
      .insert(tillSales)
      .values({
        shopDay: "2026-11-30",
        saleNumber: 1,
        preTill: true,
        createdAt: NOON,
      })
      .returning();
    await db
      .insert(tillSaleLines)
      .values({ tillSaleId: sale.id, shoeInventoryId: piece.id, quantity: 1 });

    const [row] = await todaysTillSales(NOON, exec());
    expect(row).toMatchObject({ preTill: true, seller: null, total: null, cash: null });
    expect(row.lines[0]).toMatchObject({ listPrice: null, chargedPrice: null });
  });
});
