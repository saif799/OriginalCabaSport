"use client";

import { useState } from "react";
import { Ban, Play, Trash2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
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
import type { TillSaleView } from "@/lib/till/read";
import type { PausedSummary } from "./useTill";

/** Every dialog hands focus straight back to the scan box when it closes. */
type Common = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: (event: Event) => void;
};

const timeOf = (value: string | Date) =>
  new Date(value).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

/** A piece the Till cannot find: a typed name, a price and a quantity. Moves no stock. */
export function FreeLineDialog({
  onAdd,
  ...common
}: Common & { onAdd: (name: string, price: number, quantity: number) => void }) {
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [quantity, setQuantity] = useState("1");

  const priceNumber = Number(price);
  const quantityNumber = Number(quantity);
  const valid =
    name.trim() !== "" &&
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
          />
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
  onDiscard: (id: string) => void;
}) {
  return (
    <Dialog open={common.open} onOpenChange={common.onOpenChange}>
      <DialogContent
        onCloseAutoFocus={common.onCloseAutoFocus}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <DialogHeader>
          <DialogTitle>Paused Baskets</DialogTitle>
          <DialogDescription>
            Resuming one while a Basket is open pauses the open one in its place.
          </DialogDescription>
        </DialogHeader>
        {paused.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No Basket is paused.
          </p>
        ) : (
          <ul className="divide-y rounded-md border">
            {paused.map((basket) => (
              <li key={basket.id} className="flex items-center gap-3 px-3 py-2">
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-medium">
                    {basket.pieces} piece{basket.pieces === 1 ? "" : "s"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {basket.pausedBy ?? "Someone"} · {timeOf(basket.pausedAt)}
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
                  className="size-8 text-red-700"
                  aria-label="Cancel this Paused Basket"
                  onClick={() => onDiscard(basket.id)}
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

/** Today's sales by everyone, each with its void. */
export function TodaysSalesDialog({
  sales,
  onVoid,
  ...common
}: Common & { sales: TillSaleView[]; onVoid: (sale: TillSaleView) => void }) {
  return (
    <Dialog open={common.open} onOpenChange={common.onOpenChange}>
      <DialogContent
        className="max-h-[85vh] overflow-auto sm:max-w-3xl"
        onCloseAutoFocus={common.onCloseAutoFocus}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <DialogHeader>
          <DialogTitle>Today&apos;s sales ({sales.length})</DialogTitle>
          <DialogDescription>
            A mistake is voided here and rung up again. A sale from an earlier day
            cannot be voided.
          </DialogDescription>
        </DialogHeader>
        {sales.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Nothing sold yet today.
          </p>
        ) : (
          <ul className="divide-y rounded-md border">
            {sales.map((sale) => (
              <li
                key={sale.id}
                className={cn("space-y-1 px-3 py-2 text-sm", sale.voided && "bg-muted/50 text-muted-foreground")}
              >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-medium">
                    Sale {sale.saleNumber} of {formatShopDay(sale.shopDay)}
                  </span>
                  <span className="text-xs">{timeOf(sale.createdAt)}</span>
                  <span className="text-xs">{sale.seller ?? "—"}</span>
                  {sale.voided && (
                    <Badge variant="destructive">
                      Voided{sale.voided.by ? ` by ${sale.voided.by}` : ""}
                    </Badge>
                  )}
                  <span className="ml-auto font-medium tabular-nums">
                    {sale.total === null ? "no price" : formatDA(sale.total)}
                  </span>
                  {!sale.voided && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-red-700"
                      onClick={() => onVoid(sale)}
                    >
                      <Ban className="size-4" />
                      Void
                    </Button>
                  )}
                </div>
                <p className={cn("text-xs", sale.voided && "line-through")}>
                  {sale.lines
                    .map((line) =>
                      line.freeName !== null
                        ? `${line.freeName} ×${line.quantity}`
                        : `${line.modelName} ${line.color} ${line.size} ×${line.quantity}`,
                    )
                    .join(" · ")}
                </p>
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
