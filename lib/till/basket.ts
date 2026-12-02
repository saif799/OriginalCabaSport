/**
 * The Basket maths: pure and client-safe, shared by the Till screen and by
 * `confirmTillSale`, so what the seller sees and what the server accepts cannot
 * disagree. Prices are integer DZD.
 *
 * A line is charged what the seller typed (`chargedPrice`), or else its List
 * Price. A line with neither is unpriced and blocks Confirm until it is typed.
 */

import { formatDA } from "@/lib/format";

export type MathLine = {
  quantity: number;
  /** The resolved price; null when the piece is unpriced, or on a Free Line. */
  listPrice: number | null;
  /** What the seller typed for the unit; null charges the List Price. */
  chargedPrice: number | null;
  /** Set only on a Free Line. */
  freeName?: string;
};

export type PaymentChoice = "cash" | "credit" | "split";

export type BasketInput = {
  lines: MathLine[];
  /** DZD taken off the subtotal; whole Basket, not one line. */
  basketDiscount: number;
  payment: PaymentChoice;
  /** The cash part, read only on a split. */
  cash: number;
  hasCustomer: boolean;
  /**
   * Extra cash taken as a Repayment in the same step (issue #44); 0 or absent
   * is none. It never changes the sale's own total, cash or Credit Part.
   */
  repayment?: number;
  /** The picked Customer's Debt; null while it is not known (no check then). */
  debt?: number | null;
};

export type ProblemCode =
  | "empty"
  | "no-price"
  | "free-name"
  | "quantity"
  | "amount"
  | "discount"
  | "cash-split"
  | "credit-customer"
  | "repayment-amount"
  | "repayment-customer"
  | "repayment-credit"
  | "repayment-over-debt";

export type BasketProblem = { code: ProblemCode; message: string };

export type BasketMath = {
  /** What the pieces cost before any typed price or discount. */
  listTotal: number;
  /** The Charged Prices added up, before the Basket Discount. */
  subtotal: number;
  /** What the customer owes: subtotal − Basket Discount. */
  total: number;
  cash: number;
  creditPart: number;
  problems: BasketProblem[];
};

const isWhole = (n: number) => Number.isInteger(n) && n >= 0;

/** The unit price a line is charged, or null while it has none. */
export function unitPrice(line: MathLine): number | null {
  return line.chargedPrice ?? line.listPrice;
}

/** How a sale was paid, read back from its cash and Credit Part. */
export function paymentOf(cash: number, creditPart: number): PaymentChoice {
  return creditPart === 0 ? "cash" : cash === 0 ? "credit" : "split";
}

/** The Basket Discount that makes the Basket cost `ask`; never below 0. */
export function basketDiscountForAsk(subtotal: number, ask: number): number {
  return Math.max(0, subtotal - ask);
}

type Addable = MathLine & { inventoryId?: string };

/** Adds a line; the same size again becomes quantity + 1. Never mutates. */
export function addLine<L extends Addable>(lines: L[], line: L): L[] {
  const same = line.inventoryId
    ? lines.findIndex((l) => l.inventoryId === line.inventoryId)
    : -1;
  if (same === -1) return [...lines, line];
  return lines.map((l, i) =>
    i === same ? { ...l, quantity: l.quantity + line.quantity } : l,
  );
}

export function basketMath(input: BasketInput): BasketMath {
  const problems: BasketProblem[] = [];
  const problem = (code: ProblemCode, message: string) =>
    problems.push({ code, message });

  let listTotal = 0;
  let subtotal = 0;
  let unpriced = 0;
  let badQuantity = 0;
  let badAmount = 0;
  let unnamed = 0;

  for (const line of input.lines) {
    const quantity = isWhole(line.quantity) && line.quantity >= 1 ? line.quantity : 0;
    if (quantity === 0) badQuantity++;

    const charged = unitPrice(line);
    if (charged === null) unpriced++;
    else if (!isWhole(charged)) badAmount++;

    if (line.freeName !== undefined && !line.freeName.trim()) unnamed++;

    const unit = charged !== null && isWhole(charged) ? charged : 0;
    subtotal += quantity * unit;
    listTotal += quantity * (line.listPrice ?? unit);
  }

  if (input.lines.length === 0) problem("empty", "The Basket is empty.");
  if (badQuantity > 0) {
    problem("quantity", "Every line needs a whole quantity of at least 1.");
  }
  if (unpriced > 0) {
    problem(
      "no-price",
      unpriced === 1
        ? "A line has no price: type one."
        : `${unpriced} lines have no price: type one for each.`,
    );
  }
  if (badAmount > 0) {
    problem("amount", "Prices are whole dinars, 0 or more.");
  }
  if (unnamed > 0) problem("free-name", "A free line needs a name.");

  const discount = input.basketDiscount;
  if (!Number.isInteger(discount) || discount < 0 || discount > subtotal) {
    problem("discount", "The discount cannot be more than the Basket costs.");
  }

  const total = subtotal - (Number.isInteger(discount) ? discount : 0);

  let cash = total;
  let creditPart = 0;
  if (input.payment === "credit") {
    cash = 0;
    creditPart = total;
  } else if (input.payment === "split") {
    cash = input.cash;
    creditPart = total - cash;
    if (!Number.isInteger(cash) || cash < 0 || cash >= total) {
      problem("cash-split", "The cash part must be less than the total.");
    }
  }

  if (creditPart > 0 && !input.hasCustomer) {
    problem("credit-customer", "Credit needs a Customer.");
  }

  const repayment = input.repayment ?? 0;
  if (repayment !== 0) {
    if (!Number.isInteger(repayment) || repayment < 0) {
      problem("repayment-amount", "A repayment is whole dinars above zero.");
    } else if (!input.hasCustomer) {
      problem("repayment-customer", "A repayment needs a Customer.");
    } else if (creditPart > 0) {
      // One step never both lends and repays.
      problem("repayment-credit", "A repayment can't be taken on a sale with credit.");
    } else if (input.debt != null && repayment > input.debt) {
      problem(
        "repayment-over-debt",
        input.debt === 0
          ? "This Customer owes nothing: no repayment."
          : `The repayment can't be more than the Debt of ${formatDA(input.debt)}.`,
      );
    }
  }

  return { listTotal, subtotal, total, cash, creditPart, problems };
}
