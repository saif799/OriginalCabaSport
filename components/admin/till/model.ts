/**
 * The Till screen's state and the pure moves on it. Money maths is
 * `lib/till/basket.ts` (shared with the server); this is only what the screen
 * remembers around it.
 */

import {
  basketMath,
  type BasketMath,
  type MathLine,
  type PaymentChoice,
} from "@/lib/till/basket";
import type { TillColour, TillSize, TillSizeLine } from "@/lib/till/lookup";
import type { TillSaleDraft } from "@/lib/till/tillSales";

export type Customer = { id: string; name: string; phone: string };

export type BasketLine = MathLine & {
  /** The size's id, or a made-up one for a Free Line. */
  key: string;
  inventoryId?: string;
  /** "Air Force 1", or a Free Line's typed name. */
  label: string;
  /** "White · 42". */
  detail: string;
  /** Pieces the shelf held when the line was added; null on a Free Line. */
  held: number | null;
};

export type BasketState = {
  /** Minted when the Basket starts: a repeated Confirm finds its own sale. */
  id: string;
  lines: BasketLine[];
  basketDiscount: number;
  /** What was typed in "Total to ask" while it asks for more than the Basket. */
  askText: string;
  payment: PaymentChoice;
  /** The cash part typed on a split. */
  cash: number;
  customer: Customer | null;
  /** Extra cash typed as a Repayment in the same step; 0 is none. */
  repayment: number;
  /** Minted with the Basket, so a repeated Confirm records one Repayment. */
  repaymentId: string;
};

export const newBasket = (): BasketState => ({
  id: crypto.randomUUID(),
  lines: [],
  basketDiscount: 0,
  askText: "",
  payment: "cash",
  cash: 0,
  customer: null,
  repayment: 0,
  repaymentId: crypto.randomUUID(),
});

export function lineFromSize(colour: TillColour, size: TillSize): BasketLine {
  return {
    key: size.inventoryId,
    inventoryId: size.inventoryId,
    label: colour.modelName,
    detail: `${colour.color} · ${size.size}`,
    quantity: 1,
    listPrice: size.price,
    chargedPrice: null,
    held: size.quantity,
  };
}

let freeCounter = 0;

export function freeLine(name: string, price: number, quantity: number): BasketLine {
  return {
    key: `free-${Date.now()}-${freeCounter++}`,
    freeName: name.trim(),
    label: name.trim(),
    detail: "Free line",
    quantity,
    listPrice: null,
    chargedPrice: price,
    held: null,
  };
}

/** A line rebuilt from a resumed Paused Basket, at today's price. */
export function lineFromResume(
  line: { quantity: number; chargedPrice: number | null; size: TillSizeLine },
): BasketLine {
  const { size } = line;
  return {
    key: size.inventoryId,
    inventoryId: size.inventoryId,
    label: size.modelName,
    detail: `${size.color} · ${size.size}`,
    quantity: line.quantity,
    listPrice: size.price,
    chargedPrice: line.chargedPrice,
    held: size.quantity,
  };
}

/** Whether a line asks for more pieces than the shelf held when it was added. */
export function isShort(line: BasketLine): boolean {
  return line.held !== null && line.quantity > line.held;
}

/** `debt` is the picked Customer's, or null while it is not known. */
export function mathOf(basket: BasketState, debt: number | null = null): BasketMath {
  return basketMath({
    lines: basket.lines,
    basketDiscount: basket.basketDiscount,
    payment: basket.payment,
    cash: basket.cash,
    hasCustomer: basket.customer !== null,
    repayment: basket.repayment,
    debt,
  });
}

/** What Confirm sends: never a List Price to store, a total or a Seller. */
export function draftOf(basket: BasketState): TillSaleDraft {
  const math = mathOf(basket);
  return {
    id: basket.id,
    lines: basket.lines.map((line) =>
      line.inventoryId
        ? {
            inventoryId: line.inventoryId,
            quantity: line.quantity,
            chargedPrice: line.chargedPrice,
            shownListPrice: line.listPrice,
          }
        : {
            freeName: line.freeName ?? line.label,
            quantity: line.quantity,
            chargedPrice: line.chargedPrice,
          },
    ),
    basketDiscount: basket.basketDiscount,
    cash: math.cash,
    creditPart: math.creditPart,
    customerId: basket.customer?.id ?? null,
    repayment:
      basket.repayment > 0
        ? { id: basket.repaymentId, amount: basket.repayment }
        : null,
  };
}

/** What a Paused Basket remembers: no List Price, so a resume shows today's. */
export function pausedOf(basket: BasketState) {
  return {
    id: basket.id,
    basket: {
      lines: basket.lines.map((line) =>
        line.inventoryId
          ? {
              inventoryId: line.inventoryId,
              quantity: line.quantity,
              chargedPrice: line.chargedPrice,
            }
          : {
              freeName: line.freeName ?? line.label,
              quantity: line.quantity,
              chargedPrice: line.chargedPrice,
            },
      ),
      basketDiscount: basket.basketDiscount,
      payment: basket.payment,
      cash: basket.cash,
      customerId: basket.customer?.id ?? null,
    },
  };
}
