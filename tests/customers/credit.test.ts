import { beforeEach, describe, expect, it } from "vitest";
import { addEmployee } from "@/lib/auth/employees";
import type { Actor } from "@/lib/auth/actor";
import type { Executor } from "@/lib/db";
import { addCustomer, listCustomers } from "@/lib/customers/customers";
import {
  RepaymentRefused,
  getCustomerStatement,
  getDebt,
  getDebts,
  repaidBeyondIfVoided,
  takeRepayment,
  voidRepayment,
} from "@/lib/customers/credit";
import {
  confirmTillSale,
  voidTillSale,
  type DraftLine,
  type TillSaleDraft,
} from "@/lib/till/tillSales";
import { stockMovements, tillSales } from "@/lib/schema";
import { createTestDb, type TestDb } from "../testDb";
import { seedPiece } from "../till/seed";

/**
 * A Customer's Debt (issue #44): the Credit Parts of their Till Sales minus
 * their Repayments, leaving out anything voided, never below zero. Sales are
 * always made through the Till's own Confirm and void, never inserted raw, so
 * these break if the till's notion of a Credit Part or a void moves.
 */

let db: TestDb;
const exec = () => db as unknown as Executor;

const OWNER: Actor = { kind: "owner" };
const NOON = new Date("2026-11-30T11:00:00Z");
const LATER = new Date("2026-11-30T15:00:00Z");
const NEXT_WEEK = new Date("2026-12-07T11:00:00Z");

beforeEach(async () => {
  process.env.AUTH_SECRET = "test-secret";
  db = await createTestDb();
});

let phoneSeq = 0;
async function customer(name = "Karim") {
  const phone = `0555${String(100000 + phoneSeq++).slice(-6)}`;
  return (await addCustomer({ name, phone }, exec())).id;
}

/** A sale of Free Lines (no stock needed) paid as asked. */
async function sell(
  opts: {
    customerId?: string | null;
    cash?: number;
    credit?: number;
    lines?: DraftLine[];
    actor?: Actor;
    now?: Date;
    repayment?: { id: string; amount: number };
  },
) {
  const cash = opts.cash ?? 0;
  const credit = opts.credit ?? 0;
  const draft: TillSaleDraft = {
    id: crypto.randomUUID(),
    lines: opts.lines ?? [
      { freeName: "Laces", quantity: 1, chargedPrice: cash + credit },
    ],
    basketDiscount: 0,
    cash,
    creditPart: credit,
    customerId: opts.customerId ?? null,
    repayment: opts.repayment,
  };
  return confirmTillSale(draft, opts.actor ?? OWNER, opts.now ?? NOON, exec());
}

async function sold(opts: Parameters<typeof sell>[0]) {
  const result = await sell(opts);
  if (!result.ok) throw new Error(`refused: ${JSON.stringify(result)}`);
  return result;
}

const repay = (
  customerId: string,
  amount: number,
  over: { actor?: Actor | null; now?: Date; id?: string } = {},
) =>
  takeRepayment(
    {
      id: over.id ?? crypto.randomUUID(),
      customerId,
      amount,
      actor: over.actor === undefined ? OWNER : over.actor,
      now: over.now ?? LATER,
    },
    exec(),
  );

const debtOf = (id: string) => getDebt(id, exec());

describe("the Debt", () => {
  it("is zero for a new Customer", async () => {
    expect(await debtOf(await customer())).toBe(0);
  });

  it("grows by exactly a credit sale's Credit Part", async () => {
    const karim = await customer();
    await sold({ customerId: karim, credit: 4000 });
    expect(await debtOf(karim)).toBe(4000);
  });

  it("takes only the credit share of a split sale, and nothing of a cash sale", async () => {
    const karim = await customer();
    await sold({ customerId: karim, cash: 1000, credit: 2500 });
    await sold({ customerId: karim, cash: 7000 });
    expect(await debtOf(karim)).toBe(2500);
  });

  it("drops a voided sale's Credit Part", async () => {
    const karim = await customer();
    await sold({ customerId: karim, credit: 4000 });
    const second = await sold({ customerId: karim, credit: 1500 });
    await voidTillSale(second.sale.id, OWNER, LATER, exec());
    expect(await debtOf(karim)).toBe(4000);
  });

  it("goes down by a Repayment, and back up when it is voided", async () => {
    const karim = await customer();
    await sold({ customerId: karim, credit: 4000 });
    const { repayment } = await repay(karim, 1500);
    expect(await debtOf(karim)).toBe(2500);
    await voidRepayment({ repaymentId: repayment.id, actor: OWNER }, exec());
    expect(await debtOf(karim)).toBe(4000);
  });

  it("never goes below zero", async () => {
    const karim = await customer();
    const sale = await sold({ customerId: karim, credit: 4000 });
    await repay(karim, 3000);
    // The same-day void after a Repayment: the records sum below zero.
    await voidTillSale(sale.sale.id, OWNER, LATER, exec());
    expect(await debtOf(karim)).toBe(0);
  });

  it("counts only the Customer's own sales and Repayments", async () => {
    const karim = await customer("Karim");
    const sara = await customer("Sara");
    await sold({ customerId: karim, credit: 4000 });
    await sold({ customerId: sara, credit: 900 });
    await repay(sara, 400);
    expect(await debtOf(karim)).toBe(4000);
    const debts = await getDebts([karim, sara], exec());
    expect(debts.get(karim)).toBe(4000);
    expect(debts.get(sara)).toBe(500);
  });
});

describe("takeRepayment", () => {
  it("takes an amount up to the Debt, naming who took it, and lowers the Debt", async () => {
    const karim = await customer();
    const { id: employeeId } = await addEmployee({ name: "Amine", pin: "111111" }, exec());
    await sold({ customerId: karim, credit: 5000 });

    const taken = await repay(karim, 2000, { actor: { kind: "employee", employeeId } });

    expect(taken.debt).toBe(3000);
    expect(taken.repayment).toMatchObject({ amount: 2000, customerId: karim });
    expect(await debtOf(karim)).toBe(3000);
    const [entry] = (await getCustomerStatement(karim, exec())).filter(
      (e) => e.kind === "repayment",
    );
    expect(entry).toMatchObject({ amount: 2000, takenBy: "Amine" });
  });

  it("brings the Debt to zero when it takes exactly the Debt", async () => {
    const karim = await customer();
    await sold({ customerId: karim, credit: 5000 });
    expect((await repay(karim, 5000)).debt).toBe(0);
    expect(await debtOf(karim)).toBe(0);
  });

  it("refuses an amount above the Debt, at a zero Debt, and any amount that is not whole dinars above zero, recording nothing", async () => {
    const karim = await customer();
    const owesNothing = await customer("Sara");
    await sold({ customerId: karim, credit: 5000 });

    for (const [who, amount, debt] of [
      [karim, 5001, 5000],
      [owesNothing, 100, 0],
      [karim, 0, 5000],
      [karim, -100, 5000],
      [karim, 10.5, 5000],
    ] as const) {
      const refusal = await repay(who, amount).catch((e) => e);
      expect(refusal, `${amount}`).toBeInstanceOf(RepaymentRefused);
      expect((refusal as RepaymentRefused).debt, `${amount}`).toBe(debt);
    }
    expect(await debtOf(karim)).toBe(5000);
    expect(
      (await getCustomerStatement(karim, exec())).filter((e) => e.kind === "repayment"),
    ).toEqual([]);
  });

  it("refuses a Repayment nobody took", async () => {
    const karim = await customer();
    await sold({ customerId: karim, credit: 5000 });
    await expect(repay(karim, 100, { actor: null })).rejects.toThrow(RepaymentRefused);
    expect(await debtOf(karim)).toBe(5000);
  });

  it("records one Repayment when the same id is sent twice", async () => {
    const karim = await customer();
    await sold({ customerId: karim, credit: 5000 });
    const id = crypto.randomUUID();
    const first = await repay(karim, 2000, { id });
    const again = await repay(karim, 2000, { id });

    expect(again.replay).toBe(true);
    expect(again.repayment.id).toBe(first.repayment.id);
    expect(await debtOf(karim)).toBe(3000);
  });

  it("refuses an id already taken from another Customer", async () => {
    const karim = await customer();
    const amina = await customer("Amina");
    await sold({ customerId: karim, credit: 5000 });
    await sold({ customerId: amina, credit: 5000 });
    const id = crypto.randomUUID();
    await repay(karim, 2000, { id });

    await expect(repay(amina, 2000, { id })).rejects.toThrow(RepaymentRefused);
    expect(await debtOf(amina)).toBe(5000);
    expect(await debtOf(karim)).toBe(3000);
  });

  it("carries the Algiers shop day it was taken on, not the UTC date", async () => {
    const karim = await customer();
    await sold({ customerId: karim, credit: 5000 });
    // 23:30 UTC on the 30th is 00:30 on 1 December in Algiers.
    const { repayment } = await repay(karim, 100, {
      now: new Date("2026-11-30T23:30:00Z"),
    });
    expect(repayment.shopDay).toBe("2026-12-01");
  });
});

describe("a Repayment taken in the same step as a sale", () => {
  it("records the sale and the Repayment, leaving the sale's cash and Credit Part as paid", async () => {
    const karim = await customer();
    await sold({ customerId: karim, credit: 5000 });

    const result = await sold({
      customerId: karim,
      cash: 3000,
      repayment: { id: crypto.randomUUID(), amount: 3000 },
    });

    expect(result.sale).toMatchObject({ total: 3000, cash: 3000, creditPart: 0 });
    expect(result.repayment).toMatchObject({ amount: 3000, debt: 2000 });
    expect(await debtOf(karim)).toBe(2000);
    const stored = await db.select().from(tillSales);
    expect(stored.find((s) => s.id === result.sale.id)).toMatchObject({
      cash: 3000,
      creditPart: 0,
    });
  });

  it("refuses the whole Confirm for an extra above the Debt, so no sale is recorded and no stock moves", async () => {
    const karim = await customer();
    await sold({ customerId: karim, credit: 2000 });
    const piece = await seedPiece(db, { quantity: 3 });

    const result = await sell({
      customerId: karim,
      cash: 5000,
      lines: [
        { inventoryId: piece.id, quantity: 1, chargedPrice: null, shownListPrice: 5000 },
      ],
      repayment: { id: crypto.randomUUID(), amount: 2001 },
    });

    expect(result.ok).toBe(false);
    if (!result.ok && result.reason === "invalid") {
      expect(result.problems.map((p) => p.code)).toContain("repayment-over-debt");
    } else {
      throw new Error(`expected invalid, got ${JSON.stringify(result)}`);
    }
    expect(await db.select().from(tillSales)).toHaveLength(1);
    expect(await db.select().from(stockMovements)).toEqual([]);
    expect(await debtOf(karim)).toBe(2000);
  });

  it("refuses any extra on a sale with a Credit Part", async () => {
    const karim = await customer();
    await sold({ customerId: karim, credit: 2000 });

    const result = await sell({
      customerId: karim,
      cash: 1000,
      credit: 1000,
      repayment: { id: crypto.randomUUID(), amount: 500 },
    });

    expect(result.ok).toBe(false);
    if (!result.ok && result.reason === "invalid") {
      expect(result.problems.map((p) => p.code)).toContain("repayment-credit");
    }
    expect(await db.select().from(tillSales)).toHaveLength(1);
    expect(await debtOf(karim)).toBe(2000);
  });

  it("refuses an extra on a sale that names no Customer", async () => {
    const result = await sell({
      cash: 1000,
      repayment: { id: crypto.randomUUID(), amount: 500 },
    });
    expect(result.ok).toBe(false);
    expect(await db.select().from(tillSales)).toEqual([]);
  });

  it("leaves the Repayment standing when that sale is voided later", async () => {
    const karim = await customer();
    await sold({ customerId: karim, credit: 5000 });
    const result = await sold({
      customerId: karim,
      cash: 3000,
      repayment: { id: crypto.randomUUID(), amount: 1000 },
    });

    await voidTillSale(result.sale.id, OWNER, LATER, exec());

    expect(await debtOf(karim)).toBe(4000);
  });

  it("records one Repayment when the same Confirm is sent twice", async () => {
    const karim = await customer();
    await sold({ customerId: karim, credit: 5000 });
    const draft: TillSaleDraft = {
      id: crypto.randomUUID(),
      lines: [{ freeName: "Socks", quantity: 1, chargedPrice: 1000 }],
      basketDiscount: 0,
      cash: 1000,
      creditPart: 0,
      customerId: karim,
      repayment: { id: crypto.randomUUID(), amount: 1000 },
    };
    await confirmTillSale(draft, OWNER, NOON, exec());
    const again = await confirmTillSale(draft, OWNER, NOON, exec());

    expect(again.ok && again.replay).toBe(true);
    expect(again.ok && again.repayment).toMatchObject({ amount: 1000 });
    expect(await debtOf(karim)).toBe(4000);
  });
});

describe("voidRepayment", () => {
  it("lets the Owner void a Repayment from a past day, keeping it on record", async () => {
    const karim = await customer();
    await sold({ customerId: karim, credit: 5000 });
    const { repayment } = await repay(karim, 2000);

    const result = await voidRepayment(
      { repaymentId: repayment.id, actor: OWNER, now: NEXT_WEEK },
      exec(),
    );

    expect(result.debt).toBe(5000);
    const [entry] = (await getCustomerStatement(karim, exec())).filter(
      (e) => e.kind === "repayment",
    );
    expect(entry).toMatchObject({
      amount: 2000,
      voided: { at: NEXT_WEEK, by: "Owner" },
    });
  });

  it("refuses an Employee", async () => {
    const karim = await customer();
    const { id: employeeId } = await addEmployee({ name: "Amine", pin: "111111" }, exec());
    await sold({ customerId: karim, credit: 5000 });
    const { repayment } = await repay(karim, 2000);

    await expect(
      voidRepayment(
        { repaymentId: repayment.id, actor: { kind: "employee", employeeId } },
        exec(),
      ),
    ).rejects.toThrow(RepaymentRefused);
    expect(await debtOf(karim)).toBe(3000);
  });

  it("refuses a Repayment already voided", async () => {
    const karim = await customer();
    await sold({ customerId: karim, credit: 5000 });
    const { repayment } = await repay(karim, 2000);
    await voidRepayment({ repaymentId: repayment.id, actor: OWNER }, exec());

    await expect(
      voidRepayment({ repaymentId: repayment.id, actor: OWNER }, exec()),
    ).rejects.toThrow(RepaymentRefused);
    expect(await debtOf(karim)).toBe(5000);
  });

  it("refuses a Repayment that does not exist", async () => {
    await expect(
      voidRepayment({ repaymentId: crypto.randomUUID(), actor: OWNER }, exec()),
    ).rejects.toThrow(RepaymentRefused);
    await expect(
      voidRepayment({ repaymentId: "not-a-uuid", actor: OWNER }, exec()),
    ).rejects.toThrow(RepaymentRefused);
  });
});

describe("the Customer Statement", () => {
  it("lists credit sales and Repayments newest first, leaving cash-only sales out", async () => {
    const karim = await customer();
    await sold({ customerId: karim, credit: 4000, now: new Date("2026-11-28T10:00:00Z") });
    await sold({ customerId: karim, cash: 3000, now: new Date("2026-11-28T11:00:00Z") });
    await repay(karim, 1000, { now: new Date("2026-11-29T10:00:00Z") });
    await sold({ customerId: karim, cash: 500, credit: 2000, now: new Date("2026-11-30T10:00:00Z") });

    const statement = await getCustomerStatement(karim, exec());

    expect(statement.map((e) => [e.kind, e.debtAfter])).toEqual([
      ["sale", 5000],
      ["repayment", 3000],
      ["sale", 4000],
    ]);
  });

  it("shows a credit sale's Sale Number, lines (a Free Line by name) and Credit Part", async () => {
    const karim = await customer();
    const piece = await seedPiece(db, { modelName: "Air Force 1", color: "White", size: "42" });
    const result = await sold({
      customerId: karim,
      credit: 11000,
      lines: [
        { inventoryId: piece.id, quantity: 2, chargedPrice: null, shownListPrice: 5000 },
        { freeName: "Laces", quantity: 1, chargedPrice: 1000 },
      ],
    });

    const [entry] = await getCustomerStatement(karim, exec());

    expect(entry).toMatchObject({
      kind: "sale",
      saleNumber: result.sale.saleNumber,
      shopDay: "2026-11-30",
      creditPart: 11000,
      voided: null,
    });
    if (entry.kind !== "sale") throw new Error("expected a sale");
    // Lines carry no position of their own, so their order is not asserted.
    expect([...entry.lines].sort()).toEqual(["Air Force 1 White 42 ×2", "Laces ×1"]);
  });

  it("shows voided sales and Repayments, marked, moving nothing", async () => {
    const karim = await customer();
    const { id: employeeId } = await addEmployee({ name: "Amine", pin: "111111" }, exec());
    const amine: Actor = { kind: "employee", employeeId };
    await sold({ customerId: karim, credit: 4000, now: new Date("2026-11-30T08:00:00Z") });
    const voided = await sold({
      customerId: karim,
      credit: 900,
      now: new Date("2026-11-30T09:00:00Z"),
    });
    await voidTillSale(voided.sale.id, amine, new Date("2026-11-30T09:30:00Z"), exec());
    const { repayment } = await repay(karim, 1000, { now: new Date("2026-11-30T10:00:00Z") });
    await voidRepayment({ repaymentId: repayment.id, actor: OWNER }, exec());
    await repay(karim, 500, { now: new Date("2026-11-30T11:00:00Z") });

    const statement = await getCustomerStatement(karim, exec());

    expect(
      statement.map((e) => [e.kind, e.voided?.by ?? null, e.debtAfter]),
    ).toEqual([
      ["repayment", null, 3500],
      ["repayment", "Owner", 4000],
      ["sale", "Amine", 4000],
      ["sale", null, 4000],
    ]);
  });

  it("sorts a same-step Repayment after a sale of the same moment", async () => {
    const karim = await customer();
    await sold({ customerId: karim, credit: 4000, now: new Date("2026-11-30T08:00:00Z") });
    // Only an all-cash sale carries a same-step Repayment, and a cash sale is
    // not on the Statement; so the Repayment's tie is with a credit sale rung
    // up at the same instant, which must count first.
    await sold({
      customerId: karim,
      cash: 500,
      repayment: { id: crypto.randomUUID(), amount: 1000 },
    });
    await sold({ customerId: karim, credit: 300, now: NOON });

    const statement = await getCustomerStatement(karim, exec());
    expect(statement.map((e) => [e.kind, e.debtAfter])).toEqual([
      ["repayment", 3300],
      ["sale", 4300],
      ["sale", 4000],
    ]);
  });

  it("names who took each Repayment", async () => {
    const karim = await customer();
    const { id: employeeId } = await addEmployee({ name: "Amine", pin: "111111" }, exec());
    await sold({ customerId: karim, credit: 4000 });
    await repay(karim, 1000, { actor: { kind: "employee", employeeId } });
    await repay(karim, 1000, { actor: OWNER, now: new Date("2026-11-30T16:00:00Z") });

    const takers = (await getCustomerStatement(karim, exec()))
      .filter((e) => e.kind === "repayment")
      .map((e) => (e.kind === "repayment" ? e.takenBy : null));
    expect(takers).toEqual(["Owner", "Amine"]);
  });
});

describe("listCustomers", () => {
  it("sorts by Debt, largest first, then by name, with those who owe nothing last", async () => {
    const zed = await customer("Zed");
    await customer("Amel");
    const bilal = await customer("Bilal");
    const nadia = await customer("Nadia");
    await sold({ customerId: zed, credit: 1000 });
    await sold({ customerId: bilal, credit: 1000 });
    await sold({ customerId: nadia, credit: 9000 });

    const list = await listCustomers({}, exec());

    expect(list.map((c) => [c.name, c.debt])).toEqual([
      ["Nadia", 9000],
      ["Bilal", 1000],
      ["Zed", 1000],
      ["Amel", 0],
    ]);
  });

  it("dates the last Repayment, never counting a voided one", async () => {
    const karim = await customer();
    await sold({ customerId: karim, credit: 5000 });
    await repay(karim, 100, { now: new Date("2026-11-30T12:00:00Z") });
    const { repayment } = await repay(karim, 100, { now: new Date("2026-11-30T14:00:00Z") });
    await voidRepayment({ repaymentId: repayment.id, actor: OWNER }, exec());

    const [row] = await listCustomers({}, exec());
    expect(row.lastRepaymentAt).toEqual(new Date("2026-11-30T12:00:00Z"));
  });

  it("has no last Repayment for a Customer who never repaid", async () => {
    await customer();
    const [row] = await listCustomers({}, exec());
    expect(row).toMatchObject({ debt: 0, lastRepaymentAt: null });
  });
});

describe("repaidBeyondIfVoided", () => {
  it("says how much a Customer would have repaid beyond what they owe if a sale were voided", async () => {
    const karim = await customer();
    const first = await sold({ customerId: karim, credit: 4000 });
    const second = await sold({ customerId: karim, credit: 1000 });
    await repay(karim, 3500);

    const beyond = await repaidBeyondIfVoided(
      [
        { id: first.sale.id, customerId: karim, creditPart: 4000 },
        { id: second.sale.id, customerId: karim, creditPart: 1000 },
      ],
      exec(),
    );

    // Voiding the first leaves 1000 owed against 3500 repaid.
    expect(beyond.get(first.sale.id)).toBe(2500);
    // Voiding the second leaves 4000 owed against 3500 repaid: nothing beyond.
    expect(beyond.get(second.sale.id) ?? 0).toBe(0);
  });
});
