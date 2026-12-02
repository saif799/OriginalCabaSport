import { describe, expect, it } from "vitest";
import {
  addLine,
  basketDiscountForAsk,
  basketMath,
  type BasketInput,
  type MathLine,
} from "@/lib/till/basket";

const item = (over: Partial<MathLine> = {}): MathLine => ({
  quantity: 1,
  listPrice: 5000,
  chargedPrice: null,
  ...over,
});

const basket = (over: Partial<BasketInput> = {}): BasketInput => ({
  lines: [item()],
  basketDiscount: 0,
  payment: "cash",
  cash: 0,
  hasCustomer: false,
  ...over,
});

const codes = (input: BasketInput) =>
  basketMath(input).problems.map((p) => p.code);

describe("basketMath totals", () => {
  it("charges an untouched line its List Price", () => {
    const m = basketMath(basket({ lines: [item({ quantity: 2 })] }));
    expect(m).toMatchObject({
      listTotal: 10000,
      subtotal: 10000,
      total: 10000,
      cash: 10000,
      creditPart: 0,
      problems: [],
    });
  });

  it("charges a typed price instead, and keeps the list total apart", () => {
    const m = basketMath(
      basket({ lines: [item({ chargedPrice: 4000 }), item({ listPrice: 3000 })] }),
    );
    expect(m).toMatchObject({ listTotal: 8000, subtotal: 7000, total: 7000 });
  });

  it("accepts a Charged Price of 0 as a gift", () => {
    const m = basketMath(basket({ lines: [item({ chargedPrice: 0 })] }));
    expect(m).toMatchObject({ subtotal: 0, total: 0, problems: [] });
  });

  it("takes the Basket Discount off the subtotal", () => {
    const m = basketMath(basket({ basketDiscount: 1500 }));
    expect(m).toMatchObject({ subtotal: 5000, total: 3500, cash: 3500 });
  });

  it("counts a Free Line at its typed price in both totals", () => {
    const m = basketMath(
      basket({
        lines: [
          item(),
          { quantity: 2, listPrice: null, chargedPrice: 700, freeName: "Laces" },
        ],
      }),
    );
    expect(m).toMatchObject({ listTotal: 6400, subtotal: 6400, problems: [] });
  });
});

describe("payment", () => {
  it("puts everything on credit", () => {
    const m = basketMath(basket({ payment: "credit", hasCustomer: true }));
    expect(m).toMatchObject({ cash: 0, creditPart: 5000, problems: [] });
  });

  it("works the credit out as the rest of a split", () => {
    const m = basketMath(
      basket({ payment: "split", cash: 2000, hasCustomer: true }),
    );
    expect(m).toMatchObject({ cash: 2000, creditPart: 3000, problems: [] });
  });

  it("splits the total as charged, discount included", () => {
    const m = basketMath(
      basket({
        basketDiscount: 1000,
        payment: "split",
        cash: 1000,
        hasCustomer: true,
      }),
    );
    expect(m).toMatchObject({ total: 4000, cash: 1000, creditPart: 3000 });
  });
});

describe("basketDiscountForAsk", () => {
  it("is what the subtotal is above the total to ask", () => {
    expect(basketDiscountForAsk(16000, 14000)).toBe(2000);
  });

  it("is never below 0", () => {
    expect(basketDiscountForAsk(16000, 20000)).toBe(0);
    expect(basketDiscountForAsk(16000, 16000)).toBe(0);
  });

  it("keeps the discount when a line is added after it was typed", () => {
    const lines = [item({ listPrice: 16000 })];
    const discount = basketDiscountForAsk(basketMath(basket({ lines })).subtotal, 14000);
    const grown = addLine(lines, item({ listPrice: 3000 }));
    expect(
      basketMath(basket({ lines: grown, basketDiscount: discount })).total,
    ).toBe(16000 + 3000 - 2000);
  });
});

describe("addLine", () => {
  it("makes the same size one line with quantity + 1", () => {
    const first = addLine([], { ...item(), inventoryId: "s1" });
    const twice = addLine(first, { ...item(), inventoryId: "s1" });
    expect(twice).toHaveLength(1);
    expect(twice[0].quantity).toBe(2);
  });

  it("keeps different sizes apart", () => {
    const lines = addLine(
      addLine([], { ...item(), inventoryId: "s1" }),
      { ...item(), inventoryId: "s2" },
    );
    expect(lines).toHaveLength(2);
  });

  it("never merges Free Lines", () => {
    const free = { quantity: 1, listPrice: null, chargedPrice: 100, freeName: "x" };
    expect(addLine(addLine([], free), free)).toHaveLength(2);
  });
});

describe("problems", () => {
  it("flags an empty Basket", () => {
    expect(codes(basket({ lines: [] }))).toEqual(["empty"]);
  });

  it("flags a line with no price at all", () => {
    expect(codes(basket({ lines: [item({ listPrice: null })] }))).toEqual([
      "no-price",
    ]);
    expect(
      codes(
        basket({
          lines: [{ quantity: 1, listPrice: null, chargedPrice: null, freeName: "x" }],
        }),
      ),
    ).toEqual(["no-price"]);
  });

  it("lets a typed price rescue an unpriced piece", () => {
    expect(
      codes(basket({ lines: [item({ listPrice: null, chargedPrice: 1200 })] })),
    ).toEqual([]);
  });

  it("flags a discount larger than the Basket, or below 0", () => {
    expect(codes(basket({ basketDiscount: 5001 }))).toEqual(["discount"]);
    expect(codes(basket({ basketDiscount: -1 }))).toEqual(["discount"]);
    expect(codes(basket({ basketDiscount: 5000 }))).toEqual([]);
  });

  it("flags a cash part that is not less than the total on a split", () => {
    const split = { payment: "split", hasCustomer: true } as const;
    expect(codes(basket({ ...split, cash: 5000 }))).toEqual(["cash-split"]);
    expect(codes(basket({ ...split, cash: 6000 }))).toEqual(["cash-split"]);
    expect(codes(basket({ ...split, cash: -1 }))).toEqual(["cash-split"]);
    expect(codes(basket({ ...split, cash: 4999 }))).toEqual([]);
  });

  it("flags a Credit Part with no Customer, on credit or on a split", () => {
    expect(codes(basket({ payment: "credit" }))).toEqual(["credit-customer"]);
    expect(codes(basket({ payment: "split", cash: 1000 }))).toEqual([
      "credit-customer",
    ]);
    expect(codes(basket({ payment: "cash" }))).toEqual([]);
  });

  it("flags a Free Line with no name", () => {
    expect(
      codes(
        basket({
          lines: [{ quantity: 1, listPrice: null, chargedPrice: 500, freeName: "  " }],
        }),
      ),
    ).toEqual(["free-name"]);
  });

  it("flags a quantity that is not a whole number of at least 1", () => {
    expect(codes(basket({ lines: [item({ quantity: 0 })] }))).toEqual([
      "quantity",
    ]);
    expect(codes(basket({ lines: [item({ quantity: 1.5 })] }))).toEqual([
      "quantity",
    ]);
  });

  it("flags a price that is not whole dinars", () => {
    expect(codes(basket({ lines: [item({ chargedPrice: 10.5 })] }))).toEqual([
      "amount",
    ]);
    expect(codes(basket({ lines: [item({ chargedPrice: -5 })] }))).toEqual([
      "amount",
    ]);
  });

  it("lists every problem at once, each with a message", () => {
    const m = basketMath(
      basket({
        lines: [item({ listPrice: null, quantity: 0 }), item()],
        payment: "credit",
      }),
    );
    expect(m.problems.map((p) => p.code).sort()).toEqual([
      "credit-customer",
      "no-price",
      "quantity",
    ]);
    expect(m.problems.every((p) => p.message.length > 0)).toBe(true);
  });
});

describe("extra cash taken as a Repayment", () => {
  it("is fine on an all-cash sale up to the Customer's Debt", () => {
    expect(codes(basket({ hasCustomer: true, repayment: 3000, debt: 3000 }))).toEqual([]);
    // No extra at all is no Repayment, whatever the Debt.
    expect(codes(basket({ hasCustomer: true, repayment: 0, debt: 0 }))).toEqual([]);
  });

  it("flags an extra above the Debt, naming the Debt", () => {
    const m = basketMath(basket({ hasCustomer: true, repayment: 3001, debt: 3000 }));
    expect(m.problems.map((p) => p.code)).toEqual(["repayment-over-debt"]);
    expect(m.problems[0].message).toContain("3");
    expect(codes(basket({ hasCustomer: true, repayment: 100, debt: 0 }))).toEqual([
      "repayment-over-debt",
    ]);
  });

  it("skips the Debt check while the Debt is not known yet", () => {
    expect(codes(basket({ hasCustomer: true, repayment: 3000, debt: null }))).toEqual([]);
  });

  it("flags any extra on a sale with a Credit Part", () => {
    expect(
      codes(basket({ hasCustomer: true, payment: "credit", repayment: 100, debt: 9000 })),
    ).toEqual(["repayment-credit"]);
    expect(
      codes(
        basket({ hasCustomer: true, payment: "split", cash: 1000, repayment: 100, debt: 9000 }),
      ),
    ).toEqual(["repayment-credit"]);
  });

  it("flags an extra with no Customer, and one that is not whole dinars", () => {
    expect(codes(basket({ repayment: 100, debt: null }))).toEqual(["repayment-customer"]);
    expect(codes(basket({ hasCustomer: true, repayment: 10.5, debt: 9000 }))).toEqual([
      "repayment-amount",
    ]);
    expect(codes(basket({ hasCustomer: true, repayment: -1, debt: 9000 }))).toEqual([
      "repayment-amount",
    ]);
  });

  it("leaves the sale's own total, cash and Credit Part alone", () => {
    expect(
      basketMath(basket({ hasCustomer: true, repayment: 3000, debt: 9000 })),
    ).toMatchObject({ total: 5000, cash: 5000, creditPart: 0 });
  });
});
