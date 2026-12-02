"use client";

import { Pause, Trash2, UserRound } from "lucide-react";

import { debtLabel } from "@/components/customers/debtLabel";
import { Button } from "@/components/ui/button";
import { formatDA } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { PaymentChoice } from "@/lib/till/basket";
import type { Till } from "./useTill";

const CHOICES: { value: PaymentChoice; label: string }[] = [
  { value: "cash", label: "Cash" },
  { value: "credit", label: "Credit" },
  { value: "split", label: "Cash + credit" },
];

const field =
  "h-9 w-36 rounded-md border bg-background px-2 text-right tabular-nums";

/**
 * The payment column: the list total beside the total as charged, the Total
 * to ask, how it is paid, who is buying, every problem in plain words above
 * Confirm, and the three ways out (Confirm, Pause, Cancel). No "cash given /
 * change" field: the sale records what was paid, not what was handed over.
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
  const { basket, math, busy, confirmed, debt, actions } = till;
  const needsCustomer = math.creditPart > 0;
  // Extra cash as a Repayment: only for a Customer who owes, on an all-cash
  // sale (one step never both lends and repays). Kept on screen while an
  // amount is typed, so a problem with it can always be cleared.
  const offerRepayment =
    basket.customer !== null &&
    ((debt !== null && debt > 0 && math.creditPart === 0) || basket.repayment > 0);
  const total = math.total;
  const discount = basket.basketDiscount;

  return (
    <div className="space-y-4 rounded-lg border p-4">
      {confirmed && (
        <div
          role="status"
          className="rounded-md border border-green-300 bg-green-50 p-3 text-green-900"
        >
          <p className="text-lg font-semibold">{confirmed.label}</p>
          {confirmed.repayment && (
            <p className="text-sm font-medium">{confirmed.repayment}</p>
          )}
          <p className="text-sm">Recorded. Tell the customer their number.</p>
          <Button size="sm" className="mt-2" onClick={actions.startNew}>
            New sale
          </Button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <p className="text-muted-foreground">List total</p>
          <p className="text-lg font-medium tabular-nums">{formatDA(math.listTotal)}</p>
        </div>
        <div>
          <p className="text-muted-foreground">As charged</p>
          <p className="text-2xl font-semibold tabular-nums">{formatDA(total)}</p>
        </div>
      </div>
      {/* The Repayment rides under the total it is collected with. */}
      {basket.repayment > 0 && debt !== null && (
        <p className="-mt-2 text-right text-sm text-green-700">
          + repayment {formatDA(basket.repayment)}, Debt after:{" "}
          {formatDA(Math.max(0, debt - basket.repayment))}
        </p>
      )}

      <div className="flex items-center justify-between gap-3 text-sm">
        <label htmlFor="till-ask" className="text-muted-foreground">
          Total to ask
        </label>
        <input
          id="till-ask"
          inputMode="numeric"
          className={field}
          placeholder={String(math.subtotal)}
          value={discount > 0 ? String(total) : basket.askText}
          onChange={(event) => actions.setAsk(event.target.value.replace(/[^\d]/g, ""))}
        />
      </div>
      {discount > 0 && (
        <p className="-mt-2 text-right text-sm text-green-700">
          Basket Discount −{formatDA(discount)}
        </p>
      )}

      <div>
        <p className="mb-1.5 text-sm text-muted-foreground">Payment</p>
        <div className="inline-flex rounded-lg border bg-muted/40 p-1">
          {CHOICES.map((choice) => (
            <Button
              key={choice.value}
              type="button"
              size="sm"
              variant={basket.payment === choice.value ? "default" : "ghost"}
              onClick={() => actions.setPayment(choice.value)}
            >
              {choice.label}
            </Button>
          ))}
        </div>
      </div>

      {basket.payment === "split" && (
        <div className="space-y-2 text-sm">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="till-cash" className="text-muted-foreground">
              Cash
            </label>
            <input
              id="till-cash"
              inputMode="numeric"
              className={field}
              value={basket.cash === 0 ? "" : String(basket.cash)}
              placeholder="0"
              onChange={(event) =>
                actions.setCash(Number(event.target.value.replace(/[^\d]/g, "")))
              }
            />
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-muted-foreground">Credit (the rest)</span>
            <span className="font-medium tabular-nums">{formatDA(math.creditPart)}</span>
          </div>
        </div>
      )}

      <Button
        type="button"
        variant="outline"
        className={cn(
          "h-auto w-full justify-start gap-2 py-2",
          needsCustomer && !basket.customer && "border-amber-500",
        )}
        onClick={onPickCustomer}
      >
        <UserRound className="size-4 shrink-0" />
        <span className="min-w-0 text-left">
          {basket.customer ? (
            <>
              <span className="block truncate font-medium">{basket.customer.name}</span>
              <span className="block text-xs text-muted-foreground">
                {basket.customer.phone}
              </span>
              <span
                className={cn(
                  "block text-xs",
                  debt !== null && debt > 0
                    ? "font-medium text-amber-700"
                    : "text-muted-foreground",
                )}
              >
                {debt === null ? "Debt loading…" : debtLabel(debt)}
              </span>
            </>
          ) : (
            <>
              Select or add customer
              {needsCustomer && (
                <span className="block text-xs font-medium text-amber-700">
                  needed for credit
                </span>
              )}
            </>
          )}
        </span>
      </Button>

      {offerRepayment && (
        <div className="space-y-1 text-sm">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="till-repayment" className="text-muted-foreground">
              Extra cash as repayment
            </label>
            <input
              id="till-repayment"
              inputMode="numeric"
              className={field}
              placeholder="0"
              value={basket.repayment === 0 ? "" : String(basket.repayment)}
              onChange={(event) =>
                // Capped at the Debt shown: more than owed is change, not a Repayment.
                actions.setRepayment(
                  Math.min(
                    Number(event.target.value.replace(/[^\d]/g, "")),
                    debt ?? Number.MAX_SAFE_INTEGER,
                  ),
                )
              }
            />
          </div>
        </div>
      )}

      {math.problems.length > 0 && basket.lines.length > 0 && (
        <ul className="space-y-1 rounded-md bg-red-50 p-3 text-sm text-red-900">
          {math.problems.map((problem) => (
            <li key={problem.code}>• {problem.message}</li>
          ))}
        </ul>
      )}

      <Button
        type="button"
        size="lg"
        disabled={busy}
        className="h-14 w-full bg-green-600 text-lg hover:bg-green-700"
        onClick={() => void actions.confirm()}
      >
        {busy ? "Recording…" : "Confirm"}
        <kbd className="ml-3 rounded bg-green-800/40 px-1.5 py-0.5 text-xs">F1</kbd>
      </Button>

      <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant="outline"
          className="border-orange-500 text-orange-700 hover:bg-orange-50 hover:text-orange-800"
          onClick={() => void actions.pause()}
        >
          <Pause className="size-4" />
          Pause
          <kbd className="ml-1 rounded bg-muted px-1.5 py-0.5 text-xs">F2</kbd>
        </Button>
        <Button
          type="button"
          variant="outline"
          className="border-red-500 text-red-700 hover:bg-red-50 hover:text-red-800"
          onClick={onCancel}
        >
          <Trash2 className="size-4" />
          Cancel
          <kbd className="ml-1 rounded bg-muted px-1.5 py-0.5 text-xs">F4</kbd>
        </Button>
      </div>
    </div>
  );
}
