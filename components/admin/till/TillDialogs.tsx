"use client";

import { useEffect, useState } from "react";
import { Ban, Play, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatDA } from "@/lib/format";
import { formatShopDay } from "@/lib/shopTime";
import { cn } from "@/lib/utils";
import type { PausedSummary, TodaySale } from "./useTill";

/** Every dialog hands focus straight back to the scan box when it closes. */
type Common = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: (event: Event) => void;
};

const timeOf = (value: string | Date) =>
  new Date(value).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

/** "Air Force 1 White 42 · Lacets ×2" — what a sale or Basket held. */
export function linesOf(sale: TodaySale): string {
  return sale.lines
    .map((line) => {
      const times = line.quantity > 1 ? ` ×${line.quantity}` : "";
      return line.freeName !== null
        ? `${line.freeName}${times}`
        : `${line.modelName} ${line.color} ${line.size}${times}`;
    })
    .join(" · ");
}

/**
 * A piece the Till cannot find: a typed name, a price and a quantity. Moves no
 * stock. Opened from a scan that found nothing, it starts with that code in
 * the name, so the Owner can trace the Label later.
 */
export function FreeLineDialog({
  onAdd,
  code,
  ...common
}: Common & {
  onAdd: (name: string, price: number, quantity: number) => void;
  /** The Product Code that found nothing, when this came from a failed scan. */
  code?: string;
}) {
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [quantity, setQuantity] = useState("1");

  // Each opening starts from the code it was given, or blank.
  useEffect(() => {
    if (common.open) setName(code ? `#${code} ` : "");
  }, [common.open, code]);

  const priceNumber = Number(price);
  const quantityNumber = Number(quantity);
  const valid =
    name.replace(/^#\d{6}\s*/, "").trim() !== "" &&
    price !== "" &&
    Number.isInteger(priceNumber) &&
    priceNumber >= 0 &&
    Number.isInteger(quantityNumber) &&
    quantityNumber >= 1;

  const submit = () => {
    if (!valid) return;
    onAdd(name, priceNumber, quantityNumber);
    setName("");
    setPrice("");
    setQuantity("1");
    common.onOpenChange(false);
  };

  return (
    <Dialog open={common.open} onOpenChange={common.onOpenChange}>
      <DialogContent
        className="sm:max-w-sm"
        onCloseAutoFocus={common.onCloseAutoFocus}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <DialogHeader>
          <DialogTitle>Free line</DialogTitle>
          <DialogDescription>
            A piece the Till cannot find. It moves no stock and stays flagged for the
            Owner to add through Add Stock.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <Input
            autoFocus
            placeholder="Name"
            aria-label="Free line name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            onFocus={(event) => {
              // Land after the code, ready for the name.
              const input = event.target;
              requestAnimationFrame(() => input.setSelectionRange(input.value.length, input.value.length));
            }}
          />
          {code && (
            <p className="text-xs text-muted-foreground">
              Keeps the code {code} in the name, so the Label can be traced.
            </p>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Input
              inputMode="numeric"
              placeholder="Price (DA)"
              aria-label="Free line price"
              value={price}
              onChange={(event) => setPrice(event.target.value.replace(/[^\d]/g, ""))}
            />
            <Input
              inputMode="numeric"
              placeholder="Quantity"
              aria-label="Free line quantity"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value.replace(/[^\d]/g, ""))}
            />
          </div>
          <Button type="submit" className="w-full" disabled={!valid}>
            Add to Basket
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Every Paused Basket in the shop, from any Till PC. */
export function PausedDialog({
  paused,
  onResume,
  onDiscard,
  ...common
}: Common & {
  paused: PausedSummary[];
  onResume: (id: string) => void;
  /** Asks first (TillScreen): another seller's customer may be waiting on it. */
  onDiscard: (basket: PausedSummary) => void;
}) {
  return (
    <Dialog open={common.open} onOpenChange={common.onOpenChange}>
      <DialogContent
        className="max-h-[85vh] overflow-auto sm:max-w-lg"
        onCloseAutoFocus={common.onCloseAutoFocus}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <DialogHeader>
          <DialogTitle>Paused Baskets ({paused.length})</DialogTitle>
          <DialogDescription>
            Resuming one while a Basket is open pauses the open one in its place.
          </DialogDescription>
        </DialogHeader>
        {paused.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No Basket is paused.
          </p>
        ) : (
          <ul className="space-y-2">
            {paused.map((basket) => (
              <li key={basket.id} className="flex items-center gap-3 rounded-md border p-2.5">
                <div className="min-w-0 flex-1 text-sm">
                  <p className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-medium">{basket.customerName ?? "No Customer"}</span>
                    <span className="tabular-nums">
                      {basket.total === null ? "unpriced line" : formatDA(basket.total)}
                    </span>
                  </p>
                  <p className="truncate text-xs" title={basket.items.join(" · ")}>
                    {basket.items.length > 0
                      ? basket.items.join(" · ")
                      : `${basket.pieces} piece${basket.pieces === 1 ? "" : "s"}`}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Paused by {basket.pausedBy ?? "someone"} · {timeOf(basket.pausedAt)}
                  </p>
                </div>
                <Button
                  size="sm"
                  onClick={() => {
                    common.onOpenChange(false);
                    onResume(basket.id);
                  }}
                >
                  <Play className="size-4" />
                  Resume
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-8 text-muted-foreground hover:text-destructive"
                  aria-label={`Throw away the Basket for ${basket.customerName ?? "no Customer"}`}
                  onClick={() => onDiscard(basket)}
                >
                  <Trash2 className="size-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The header count and the dialog's title say the same thing. */
export function todayCount(sales: TodaySale[]): string {
  const voided = sales.filter((sale) => sale.voided).length;
  const live = sales.length - voided;
  return voided ? `${live} + ${voided} voided` : String(live);
}

/**
 * Today's sales by everyone, newest first, each with its void, under the
 * day's money so far: the cash the sales took and the credit they gave.
 */
export function TodaysSalesDialog({
  sales,
  onVoid,
  ...common
}: Common & { sales: TodaySale[]; onVoid: (sale: TodaySale) => void }) {
  const live = sales.filter((sale) => !sale.voided);
  const cash = live.reduce((n, sale) => n + (sale.cash ?? 0), 0);
  const credit = live.reduce((n, sale) => n + sale.creditPart, 0);
  const newestFirst = [...sales].sort((a, b) => b.saleNumber - a.saleNumber);

  return (
    <Dialog open={common.open} onOpenChange={common.onOpenChange}>
      <DialogContent
        className="max-h-[85vh] overflow-auto sm:max-w-3xl"
        onCloseAutoFocus={common.onCloseAutoFocus}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <DialogHeader>
          <DialogTitle>Today&apos;s sales ({todayCount(sales)})</DialogTitle>
          <DialogDescription>
            {sales[0] ? formatShopDay(sales[0].shopDay) : "Today"}. A mistake is
            voided here and rung up again; an earlier day&apos;s sale cannot be.
          </DialogDescription>
        </DialogHeader>
        {sales.length > 0 && (
          <dl className="grid grid-cols-2 gap-3 rounded-md border p-3 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">Cash from sales</dt>
              <dd className="text-lg font-medium tabular-nums text-emerald-700">{formatDA(cash)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Given on credit</dt>
              <dd className={cn("text-lg font-medium tabular-nums", credit > 0 && "text-amber-700")}>
                {formatDA(credit)}
              </dd>
            </div>
          </dl>
        )}
        {sales.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Nothing sold yet today.
          </p>
        ) : (
          <ul className="space-y-2">
            {newestFirst.map((sale) => (
              <li
                key={sale.id}
                className={cn(
                  "space-y-1 rounded-md border p-2.5 text-sm",
                  sale.voided && "bg-muted/50 text-muted-foreground",
                )}
              >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-medium">Sale {sale.saleNumber}</span>
                  <span className="text-xs">{timeOf(sale.createdAt)}</span>
                  <span className="text-xs">{sale.seller ?? "—"}</span>
                  {sale.hasFreeLine && (
                    <span className="rounded border border-amber-500 px-1.5 text-xs text-amber-700">
                      Free line
                    </span>
                  )}
                  {sale.voided && (
                    <span className="rounded border border-destructive/50 px-1.5 text-xs text-destructive">
                      Voided{sale.voided.by ? ` by ${sale.voided.by}` : ""}
                    </span>
                  )}
                  <span className="ms-auto font-medium tabular-nums">
                    {sale.total === null ? "no price" : formatDA(sale.total)}
                  </span>
                  {!sale.voided && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-destructive hover:text-destructive"
                      onClick={() => onVoid(sale)}
                    >
                      <Ban className="size-4" />
                      Void
                    </Button>
                  )}
                </div>
                <p className={cn("text-xs", sale.voided && "line-through")}>{linesOf(sale)}</p>
                <p className="text-xs">
                  {sale.cash !== null && `Cash ${formatDA(sale.cash)}`}
                  {sale.creditPart > 0 && ` · Credit ${formatDA(sale.creditPart)}`}
                  {sale.customer && ` · ${sale.customer.name} ${sale.customer.phone}`}
                </p>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
