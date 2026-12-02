/**
 * What the Till's routes accept: request bodies are `unknown` until they pass
 * here. A body that is not the right shape is refused outright (null); the
 * business rules (prices, totals, credit) are `confirmTillSale`'s to judge.
 */

import type { PausedBasketData } from "@/lib/schema";
import type { DraftLine, TillSaleDraft } from "./tillSales";

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const isNumber = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);

const priceOrNull = (v: unknown): number | null | undefined =>
  v === null || v === undefined ? null : isNumber(v) ? v : undefined;

function parseLine(raw: unknown): DraftLine | null {
  if (!isObject(raw) || !isNumber(raw.quantity)) return null;
  const chargedPrice = priceOrNull(raw.chargedPrice);
  if (chargedPrice === undefined) return null;
  if (typeof raw.inventoryId === "string") {
    const shownListPrice = priceOrNull(raw.shownListPrice);
    if (shownListPrice === undefined) return null;
    return {
      inventoryId: raw.inventoryId,
      quantity: raw.quantity,
      chargedPrice,
      shownListPrice,
    };
  }
  if (typeof raw.freeName === "string") {
    return { freeName: raw.freeName, quantity: raw.quantity, chargedPrice };
  }
  return null;
}

export function parseTillSaleDraft(body: unknown): TillSaleDraft | null {
  if (!isObject(body)) return null;
  if (typeof body.id !== "string" || !Array.isArray(body.lines)) return null;
  if (
    !isNumber(body.basketDiscount) ||
    !isNumber(body.cash) ||
    !isNumber(body.creditPart)
  ) {
    return null;
  }
  const lines = body.lines.map(parseLine);
  if (lines.some((line) => line === null)) return null;
  const customerId =
    typeof body.customerId === "string" && body.customerId
      ? body.customerId
      : null;
  let repayment: TillSaleDraft["repayment"] = null;
  if (body.repayment !== undefined && body.repayment !== null) {
    const raw = body.repayment;
    if (!isObject(raw) || typeof raw.id !== "string" || !isNumber(raw.amount)) {
      return null;
    }
    repayment = { id: raw.id, amount: raw.amount };
  }
  return {
    id: body.id,
    lines: lines as DraftLine[],
    basketDiscount: body.basketDiscount,
    cash: body.cash,
    creditPart: body.creditPart,
    customerId,
    repayment,
  };
}

export function parsePausedBasket(
  body: unknown,
): { id: string; basket: PausedBasketData } | null {
  if (!isObject(body) || typeof body.id !== "string") return null;
  const basket = body.basket;
  if (!isObject(basket) || !Array.isArray(basket.lines)) return null;
  if (!isNumber(basket.basketDiscount) || !isNumber(basket.cash)) return null;
  if (
    basket.payment !== "cash" &&
    basket.payment !== "credit" &&
    basket.payment !== "split"
  ) {
    return null;
  }
  const lines: PausedBasketData["lines"] = [];
  for (const raw of basket.lines) {
    if (!isObject(raw) || !isNumber(raw.quantity)) return null;
    const chargedPrice = priceOrNull(raw.chargedPrice);
    if (chargedPrice === undefined) return null;
    if (typeof raw.inventoryId === "string") {
      lines.push({ inventoryId: raw.inventoryId, quantity: raw.quantity, chargedPrice });
    } else if (typeof raw.freeName === "string") {
      lines.push({ freeName: raw.freeName, quantity: raw.quantity, chargedPrice });
    } else {
      return null;
    }
  }
  return {
    id: body.id,
    basket: {
      lines,
      basketDiscount: basket.basketDiscount,
      payment: basket.payment,
      cash: basket.cash,
      customerId:
        typeof basket.customerId === "string" && basket.customerId
          ? basket.customerId
          : null,
    },
  };
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isUuid = (v: string): boolean => UUID.test(v);
