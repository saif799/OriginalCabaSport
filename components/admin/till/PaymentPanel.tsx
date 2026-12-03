"use client";

import { Banknote, CreditCard, Pause, Split, Trash2, UserRound, X } from "lucide-react";

import { debtLabel } from "@/components/customers/debtLabel";
import { Button } from "@/components/ui/button";
import { formatDA } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { PaymentChoice } from "@/lib/till/basket";
import { Key } from "./KindBadge";
import { MoneyField } from "./MoneyField";
import type { Till } from "./useTill";

const CHOICES: { value: PaymentChoice; label: string; title: string; icon: typeof Banknote }[] = [
  { value: "cash", label: "Cash", title: "All paid in cash now", icon: Banknote },
  { value: "credit", label: "Credit", title: "All on credit to the Customer", icon: CreditCard },
  { value: "split", label: "Split", title: "Part cash now, the rest on credit", icon: Split },
];

/**
 * The payment column: who is buying, the list total beside the total as
 * charged, the Total to ask, how it is paid, every problem in plain words, and
 * the three ways out (Confirm, Pause, Throw away). No "cash given / change"
 * field: the sale records what was paid, not what was handed over.
 *
 * Colour follows DESIGN.md's Admin rules: green is money in hand and Confirm,
 * amber is what is owed or needs attention, red is only for throwing away.
 */
export function PaymentPanel({
  till,
  onPickCustomer,
  onCancel,
}: {
  till: Till;
  onPickCustomer: () => void;
  onCancel: () => void;
}) {
  const { basket, math, debt, actions } = till;
  const needsCustomer = math.creditPart > 0;
  // Extra cash as a Repayment: only for a Customer who owes, on an all-cash
  // sale (one step never both lends and repays). Kept on screen while an
  // amount is typed, so a problem with it can always be cleared.
  const offerRepayment =
    basket.customer !== null &&
    ((debt !== null && debt > 0 && math.creditPart === 0) || basket.repayment > 0);
  const discount = basket.basketDiscount;
  const has = basket.lines.length > 0;
  const pieces = basket.lines.reduce((n, line) => n + line.quantity, 0);
  const overDebt = debt !== null && basket.repayment > debt;

  return (
    <div className="space-y-4">
      <div>
        <p className="mb-1.5 text-xs font-medium text-muted-foreground">Customer</p>
        {basket.customer ? (
          <div className="flex items-start gap-2 rounded-md border px-3 py-2 text-sm">
            <UserRound className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <button type="button" className="min-w-0 flex-1 text-left" onClick={onPickCustomer}>
              <span className="block truncate font-medium">{basket.customer.name}</span>
              <span className="block text-xs text-muted-foreground">{basket.customer.phone}</span>
              <span
                className={cn(
                  "block text-xs",
                  debt !== null && debt > 0 ? "font-medium text-amber-700" : "text-muted-foreground",
                )}
              >
                {debt === null ? "Debt loading…" : debtLabel(debt)}
              </span>
            </button>
            <button
              type="button"
              className="rounded text-muted-foreground hover:text-foreground"
              aria-label="Remove Customer"
              onClick={() => actions.setCustomer(null)}
            >
              <X className="size-4" />
            </button>
          </div>
        ) : (
          <Button
            type="button"
            variant="outline"
            className={cn(
              // Wraps rather than spill on a phone, where the hint won't fit beside it.
              "h-auto min-h-9 w-full flex-wrap justify-start gap-x-2 gap-y-0 whitespace-normal py-1.5",
              needsCustomer && "border-amber-500",
            )}
            onClick={onPickCustomer}
          >
            <UserRound className="size-4" /> Select or add customer
            {needsCustomer && <span className="ms-auto text-xs text-amber-700">needed for credit</span>}
          </Button>
        )}
      </div>

      <div className="space-y-1.5 border-t pt-3 text-sm">
        <Row label={`List (${pieces} piece${pieces === 1 ? "" : "s"})`} value={formatDA(math.listTotal)} />
        {math.listTotal !== math.subtotal && (
          <Row label="Line price changes" value={formatDA(math.subtotal - math.listTotal)} />
        )}
        <Row label="As charged" value={formatDA(math.subtotal)} />
        <div className="flex items-center justify-between gap-2 py-1">
          <label htmlFor="till-ask" className="font-medium">
            Total to ask
          </label>
          {/* Typing a lower total is how a discount is given: the Basket
              Discount below is worked out from it, live. */}
          <MoneyField
            id="till-ask"
            label="Total to ask"
            disabled={!has}
            value={has ? math.total : null}
            onChange={(digits) => actions.setAsk(digits)}
            className="h-11 w-36 border-2 border-emerald-700/60 text-xl font-medium"
          />
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Basket Discount</span>
          <span className={discount ? "font-medium text-emerald-700" : "text-muted-foreground"}>
            {discount ? `−${formatDA(discount)}` : "none"}
          </span>
        </div>
      </div>

      <div className="space-y-2 border-t pt-3">
        <p id="till-payment" className="text-xs font-medium text-muted-foreground">
          Payment
        </p>
        <div
          role="radiogroup"
          aria-labelledby="till-payment"
          className="grid grid-cols-3 gap-1 rounded-md bg-muted p-1"
        >
          {CHOICES.map(({ value, label, title, icon: Icon }) => {
            const on = basket.payment === value;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={on}
                title={title}
                onClick={() => actions.setPayment(value)}
                className={cn(
                  "flex items-center justify-center gap-1 rounded px-2 py-1.5 text-sm transition-colors",
                  on ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-background hover:text-foreground",
                )}
              >
                <Icon className="size-3.5" /> {label}
              </button>
            );
          })}
        </div>
        {basket.payment === "split" && (
          <div className="flex items-center justify-between gap-2 text-sm">
            <label htmlFor="till-cash">Cash now</label>
            <MoneyField
              id="till-cash"
              value={basket.cash === 0 ? null : basket.cash}
              placeholder="0"
              onChange={(digits) => actions.setCash(Number(digits))}
              className="w-32"
            />
          </div>
        )}
        {basket.payment !== "cash" && (
          <div className="space-y-1 text-sm">
            <div className="flex justify-between">
              <span>On credit</span>
              <span className="font-medium tabular-nums text-amber-700">{formatDA(math.creditPart)}</span>
            </div>
            {basket.customer && math.creditPart > 0 && (
              // What this sale does to what they owe, before it is recorded.
              <div className="flex justify-between gap-2">
                <span>Debt after this sale</span>
                <span className="tabular-nums">
                  {debt === null ? (
                    "loading…"
                  ) : (
                    <>
                      <span className="text-muted-foreground">{formatDA(debt)} → </span>
                      <span className="font-medium text-amber-700">{formatDA(debt + math.creditPart)}</span>
                    </>
                  )}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {offerRepayment && (
        <div className="space-y-1 border-t pt-3 text-sm">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="till-repayment" className="text-muted-foreground">
              Extra cash as repayment
            </label>
            <MoneyField
              id="till-repayment"
              value={basket.repayment === 0 ? null : basket.repayment}
              placeholder="0"
              onChange={(digits) => actions.setRepayment(Number(digits))}
              className={cn("w-32", overDebt && "border-amber-500")}
            />
          </div>
          {/* Said in the same words as the Repayment pop-up, never clamped
              silently: more than owed is change, not a Repayment. */}
          {overDebt ? (
            <p className="text-right text-amber-700">
              That is more than the Debt of {formatDA(debt!)}.
            </p>
          ) : basket.repayment > 0 && debt !== null ? (
            <p className="text-right text-muted-foreground">
              + repayment {formatDA(basket.repayment)}, Debt after:{" "}
              <span className="text-foreground">{formatDA(debt - basket.repayment)}</span>
            </p>
          ) : null}
        </div>
      )}

      {/* The first problem rides on Confirm itself; any others are listed here. */}
      <ul aria-live="polite" className="space-y-0.5 text-xs text-amber-700 empty:hidden">
        {has &&
          math.problems.slice(1).map((problem) => (
            <li key={problem.code}>• {problem.message}</li>
          ))}
      </ul>

      {/* Pinned to the bottom of the scrolling side panel on a wide screen, so
          Confirm never falls below the fold however long the panel grows. */}
      <div className="space-y-2 bg-background lg:sticky lg:bottom-0 lg:-mx-4 lg:border-t lg:px-4 lg:pt-3 lg:pb-4">
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="outline"
            className="text-destructive hover:bg-destructive/5 hover:text-destructive"
            onClick={onCancel}
          >
            <Trash2 className="size-4" /> Throw away <Key k="F4" />
          </Button>
          <Button type="button" variant="outline" onClick={() => void actions.pause()}>
            <Pause className="size-4" /> Pause <Key k="F2" />
          </Button>
        </div>
        {/* Below lg the Confirm lives in the bar pinned to the screen's foot. */}
        <ConfirmButton till={till} className="hidden lg:inline-flex" />
      </div>
    </div>
  );
}

/**
 * Confirm, with the split it records under the total, or the first problem
 * stopping it. Blocked still answers a click or F1 (with the problem as a
 * toast), so it is aria-disabled rather than disabled; it just never looks
 * ready.
 */
export function ConfirmButton({ till, className }: { till: Till; className?: string }) {
  const { basket, math, busy, actions } = till;
  const blocked = math.problems.length > 0;
  const breakdown =
    math.creditPart === 0
      ? basket.repayment > 0
        ? `All cash, + ${formatDA(basket.repayment)} repayment`
        : "All cash"
      : math.cash === 0
        ? `All on credit${basket.customer ? ` to ${basket.customer.name}` : ""}`
        : `${formatDA(math.cash)} cash + ${formatDA(math.creditPart)} credit`;

  return (
    <Button
      type="button"
      size="lg"
      disabled={busy}
      aria-disabled={blocked || undefined}
      className={cn(
        "h-auto min-h-14 w-full flex-col gap-0.5 py-2 text-base",
        blocked
          ? "border-2 border-dashed bg-muted text-muted-foreground shadow-none hover:bg-muted"
          : "bg-emerald-700 text-white hover:bg-emerald-800",
        className,
      )}
      onClick={() => void actions.confirm()}
    >
      <span className="flex items-center gap-1">
        {busy ? "Recording…" : blocked ? "Confirm sale" : `Confirm sale · ${formatDA(math.total)}`}
        <Key k="F1" />
      </span>
      {!busy && (
        <span
          className={cn(
            "max-w-full truncate text-xs font-normal",
            blocked ? "text-amber-700" : "text-emerald-50",
          )}
        >
          {blocked ? math.problems[0].message : breakdown}
        </span>
      )}
    </Button>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}
