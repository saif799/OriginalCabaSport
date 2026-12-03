"use client";

import { AlertTriangle, CheckCircle2, Minus, Plus, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { formatDA } from "@/lib/format";
import { formatShopDay } from "@/lib/shopTime";
import { unitPrice } from "@/lib/till/basket";
import { cn } from "@/lib/utils";
import { isShort, type BasketLine } from "./model";
import { MoneyField } from "./MoneyField";
import type { Confirmed, Till } from "./useTill";

function LineRow({
  line,
  till,
  onDone,
  dense,
}: {
  line: BasketLine;
  till: Till;
  onDone: () => void;
  dense?: boolean;
}) {
  const { actions } = till;
  const unit = unitPrice(line);
  const short = isShort(line);
  const unpriced = unit === null;
  const differs =
    line.listPrice !== null && unit !== null && unit !== line.listPrice;
  const free = line.inventoryId === undefined;
  const px = dense ? "px-2" : "px-3";

  return (
    <tr className={cn("border-t align-top", short && "bg-amber-50/60 dark:bg-amber-950/40")}>
      <td className={cn(px, "w-full max-w-0 py-2")}>
        <div className="truncate font-medium leading-tight">{line.label}</div>
        <div className="truncate text-xs text-muted-foreground">
          {free ? <span className="text-amber-700">Free line · no stock</span> : line.detail}
        </div>
        {short && (
          <div className="mt-1 flex items-center gap-1 text-xs font-medium text-amber-700">
            <AlertTriangle className="size-3" />
            {line.held === 0 ? "none held" : `only ${line.held} held`} — sells anyway
          </div>
        )}
      </td>
      <td className={cn(px, "py-2")}>
        <div className="flex items-center">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-7"
            aria-label={`One less ${line.label} ${line.detail}`}
            disabled={line.quantity <= 1}
            onClick={() => actions.setQuantity(line.key, line.quantity - 1)}
          >
            <Minus className="size-3" />
          </Button>
          <MoneyField
            grouped={false}
            label={`Quantity of ${line.label} ${line.detail}`}
            value={line.quantity}
            onCommit={(text) => actions.setQuantity(line.key, Number(text))}
            onDone={onDone}
            className="w-10 px-1 text-center"
          />
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-7"
            aria-label={`One more ${line.label} ${line.detail}`}
            onClick={() => actions.setQuantity(line.key, line.quantity + 1)}
          >
            <Plus className="size-3" />
          </Button>
        </div>
      </td>
      <td className={cn(px, "py-2")}>
        {/* The price in force, in ink: typed, or the List Price. Clearing it
            charges the List Price again. */}
        <MoneyField
          label={`Price of ${line.label} ${line.detail}`}
          value={unit}
          placeholder={unpriced ? "type a price" : undefined}
          onCommit={(text) => actions.setPrice(line.key, text)}
          onDone={onDone}
          className={cn(
            dense ? "w-20 sm:w-24" : "w-20 sm:w-28",
            unpriced && "border-2 border-amber-500 placeholder:text-amber-700",
          )}
        />
        {differs && (
          <div className="mt-1 text-xs text-muted-foreground tabular-nums">
            List {formatDA(line.listPrice!)}
            <span className={cn("ms-1", unit! < line.listPrice! && "text-emerald-700")}>
              {unit! < line.listPrice! ? "−" : "+"}
              {formatDA(Math.abs(line.listPrice! - unit!))}
            </span>
          </div>
        )}
        {dense && unit !== null && line.quantity > 1 && (
          <div className="mt-1 text-xs font-medium tabular-nums">
            = {formatDA(unit * line.quantity)}
          </div>
        )}
      </td>
      {!dense && (
        <td className={cn(px, "py-2 text-right font-medium tabular-nums")}>
          {unit === null ? "—" : formatDA(unit * line.quantity)}
        </td>
      )}
      <td className="px-1 py-2 text-right">
        {/* Undone from the toast it raises, so one tap is safe. */}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-7 text-muted-foreground hover:text-destructive"
          aria-label={`Remove ${line.label} ${line.detail}`}
          onClick={() => actions.removeLine(line.key)}
        >
          <X className="size-4" />
        </Button>
      </td>
    </tr>
  );
}

/** The Basket; `dense` for the Cockpit's narrower column. */
export function BasketTable({
  till,
  onDone,
  dense,
}: {
  till: Till;
  onDone: () => void;
  dense?: boolean;
}) {
  const { basket } = till;
  const px = dense ? "px-2" : "px-3";
  return (
    <div className="overflow-x-auto rounded-md border">
      <table className="w-full text-sm">
        <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
          <tr>
            <th className={cn(px, "py-2 font-medium")}>Item</th>
            <th className={cn(px, "py-2 font-medium")}>Qty</th>
            <th className={cn(px, "py-2 font-medium")}>{dense ? "Price" : "Charged Price"}</th>
            {!dense && <th className={cn(px, "py-2 text-right font-medium")}>Line</th>}
            <th>
              <span className="sr-only">Remove</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {basket.lines.length === 0 ? (
            <tr>
              <td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">
                Basket empty. Scan a Label to start.
              </td>
            </tr>
          ) : (
            basket.lines.map((line) => (
              <LineRow key={line.key} line={line} till={till} onDone={onDone} dense={dense} />
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

/** Shown in the Basket's place once a sale is recorded, until the next scan. */
export function DoneCard({
  confirmed,
  onNew,
}: {
  confirmed: Confirmed;
  onNew: () => void;
}) {
  return (
    <div role="status" className="space-y-3 rounded-md border p-5 text-center">
      <p className="flex items-center justify-center gap-1.5 text-sm text-emerald-700">
        <CheckCircle2 className="size-4" /> Recorded
      </p>
      <p className="text-4xl font-medium tracking-tight">Sale {confirmed.saleNumber}</p>
      <p className="text-sm text-muted-foreground">of {formatShopDay(confirmed.shopDay)}</p>
      {/* The read-back: what to take in hand, what went on credit, and what
          the Customer owes now. */}
      <dl className="mx-auto max-w-sm space-y-1.5 border-y py-3 text-sm">
        <div className="flex items-baseline justify-between gap-3">
          <dt>Take in cash</dt>
          <dd className="text-2xl font-medium tabular-nums tracking-tight text-emerald-700">
            {formatDA(confirmed.cashToTake)}
          </dd>
        </div>
        {confirmed.cashToTake !== confirmed.cash && (
          <div className="flex justify-between gap-3 text-muted-foreground">
            <dt>of which the sale</dt>
            <dd className="tabular-nums">{formatDA(confirmed.cash)}</dd>
          </div>
        )}
        {confirmed.creditPart > 0 && (
          <div className="flex justify-between gap-3">
            <dt className="min-w-0 truncate text-left">
              On credit{confirmed.customerName ? ` to ${confirmed.customerName}` : ""}
            </dt>
            <dd className="shrink-0 font-medium tabular-nums text-amber-700">
              {formatDA(confirmed.creditPart)}
            </dd>
          </div>
        )}
        {confirmed.repayment && (
          <div className="text-start">
            <dt className="sr-only">Repayment</dt>
            <dd>{confirmed.repayment}</dd>
          </div>
        )}
        {confirmed.creditPart > 0 && confirmed.debtAfter !== null && (
          <div className="flex justify-between gap-3">
            <dt>Debt now</dt>
            <dd className="font-medium tabular-nums text-amber-700">
              {formatDA(confirmed.debtAfter)}
            </dd>
          </div>
        )}
      </dl>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <p className="text-xs text-muted-foreground">
          Tell the customer their number. The next scan starts a new sale.
        </p>
        <Button size="sm" variant="outline" onClick={onNew}>
          New sale
        </Button>
      </div>
    </div>
  );
}
