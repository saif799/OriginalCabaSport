import { beforeEach, describe, expect, it } from "vitest";
import { pausedBaskets as pausedTable, type PausedBasketData } from "@/lib/schema";
import { addEmployee } from "@/lib/auth/employees";
import type { Executor } from "@/lib/db";
import {
  discardPausedBasket,
  listPausedBaskets,
  pauseBasket,
  resumePausedBasket,
} from "@/lib/till/pausedBaskets";
import { createTestDb, type TestDb } from "../testDb";

let db: TestDb;
const exec = () => db as unknown as Executor;

const MORNING = new Date("2026-11-30T08:00:00Z");
const NOON = new Date("2026-11-30T11:00:00Z");
const NEXT_DAY = new Date("2026-11-30T23:30:00Z"); // 00:30 in Algiers

beforeEach(async () => {
  process.env.AUTH_SECRET = "test-secret";
  db = await createTestDb();
});

const basket = (over: Partial<PausedBasketData> = {}): PausedBasketData => ({
  lines: [{ inventoryId: crypto.randomUUID(), quantity: 2, chargedPrice: 4000 }],
  basketDiscount: 500,
  payment: "split",
  cash: 3000,
  customerId: null,
  ...over,
});

describe("Paused Baskets", () => {
  it("lists a paused Basket with its lines, payment choice and who paused it", async () => {
    const { id: employeeId } = await addEmployee({ name: "Amine", pin: "111111" }, exec());
    const id = crypto.randomUUID();
    const data = basket();
    await pauseBasket({ id, basket: data }, { kind: "employee", employeeId }, MORNING, exec());

    const listed = await listPausedBaskets(NOON, exec());
    expect(listed).toEqual([
      { id, pausedAt: MORNING, pausedBy: "Amine", basket: data },
    ]);
  });

  it("names the Owner, and lists the newest first", async () => {
    const first = crypto.randomUUID();
    const second = crypto.randomUUID();
    await pauseBasket({ id: first, basket: basket() }, { kind: "owner" }, MORNING, exec());
    await pauseBasket({ id: second, basket: basket() }, { kind: "owner" }, NOON, exec());
    const listed = await listPausedBaskets(NOON, exec());
    expect(listed.map((b) => b.id)).toEqual([second, first]);
    expect(listed[0].pausedBy).toBe("Owner");
  });

  it("hands a Basket to the first resume and tells the second it is gone", async () => {
    const id = crypto.randomUUID();
    const data = basket({ customerId: null });
    await pauseBasket({ id, basket: data }, { kind: "owner" }, MORNING, exec());

    const first = await resumePausedBasket(id, NOON, exec());
    expect(first?.basket).toEqual(data);
    expect(await resumePausedBasket(id, NOON, exec())).toBeNull();
    expect(await listPausedBaskets(NOON, exec())).toEqual([]);
  });

  it("gives it to only one of two Tills resuming at once", async () => {
    const id = crypto.randomUUID();
    await pauseBasket({ id, basket: basket() }, { kind: "owner" }, MORNING, exec());
    const results = await Promise.all([
      resumePausedBasket(id, NOON, exec()),
      resumePausedBasket(id, NOON, exec()),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it("discards a Basket, once", async () => {
    const id = crypto.randomUUID();
    await pauseBasket({ id, basket: basket() }, { kind: "owner" }, MORNING, exec());
    expect(await discardPausedBasket(id, NOON, exec())).toBe(true);
    expect(await discardPausedBasket(id, NOON, exec())).toBe(false);
    expect(await listPausedBaskets(NOON, exec())).toEqual([]);
  });

  it("pausing the same Basket again replaces it", async () => {
    const id = crypto.randomUUID();
    await pauseBasket({ id, basket: basket({ cash: 1 }) }, { kind: "owner" }, MORNING, exec());
    await pauseBasket({ id, basket: basket({ cash: 2 }) }, { kind: "owner" }, NOON, exec());
    const listed = await listPausedBaskets(NOON, exec());
    expect(listed).toHaveLength(1);
    expect(listed[0].basket.cash).toBe(2);
  });

  it("neither lists nor resumes an earlier day's Basket, and deletes it on the next call", async () => {
    const id = crypto.randomUUID();
    await pauseBasket({ id, basket: basket() }, { kind: "owner" }, MORNING, exec());

    expect(await resumePausedBasket(id, NEXT_DAY, exec())).toBeNull();
    expect(await db.select().from(pausedTable)).toEqual([]);

    const other = crypto.randomUUID();
    await pauseBasket({ id: other, basket: basket() }, { kind: "owner" }, MORNING, exec());
    expect(await listPausedBaskets(NEXT_DAY, exec())).toEqual([]);
    expect(await db.select().from(pausedTable)).toEqual([]);
  });
});
