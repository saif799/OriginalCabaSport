"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Trash2 } from "lucide-react";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { formatDA } from "@/lib/format";
import { unitPrice } from "@/lib/till/basket";
import { cn } from "@/lib/utils";
import { isShort, type BasketLine } from "./model";
import type { Till } from "./useTill";

/**
 * A number the seller types. It commits on blur or Enter rather than on every
 * keystroke, so clearing the field to retype it never snaps back mid-edit.
 */
function NumberCell({
  value,
  onCommit,
  onDone,
  label,
  placeholder,
  className,
}: {
  value: string;
  onCommit: (text: string) => void;
  onDone: () => void;
  label: string;
  placeholder?: string;
  className?: string;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);

  return (
    <input
      aria-label={label}
      inputMode="numeric"
      value={text}
      placeholder={placeholder}
      onChange={(event) => setText(event.target.value.replace(/[^\d]/g, ""))}
      onFocus={(event) => event.target.select()}
      onBlur={() => text !== value && onCommit(text)}
      onKeyDown={(event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        if (text !== value) onCommit(text);
        onDone();
      }}
      className={cn(
        "h-8 rounded-md border bg-background px-2 text-right tabular-nums",
        className,
      )}
    />
  );
}

function LineRow({
  line,
  till,
  onDone,
}: {
  line: BasketLine;
  till: Till;
  onDone: () => void;
}) {
  const { actions } = till;
  const unit = unitPrice(line);
  const short = isShort(line);
  const unpriced = unit === null;
  const differs =
    line.listPrice !== null && unit !== null && unit !== line.listPrice;

  return (
    <TableRow className={cn(short && "bg-amber-50")}>
      <TableCell className="max-w-48">
        <div className="truncate font-medium">{line.label}</div>
        <div className="truncate text-xs text-muted-foreground">{line.detail}</div>
        {short && (
          <div className="mt-0.5 flex items-center gap-1 text-xs font-medium text-amber-700">
            <AlertTriangle className="size-3" />
            {line.held === 0 ? "none held" : `only ${line.held} held`}
          </div>
        )}
      </TableCell>
      <TableCell className="w-20 text-right">
        <NumberCell
          label={`Quantity of ${line.label} ${line.detail}`}
          value={String(line.quantity)}
          onCommit={(text) => actions.setQuantity(line.key, Number(text))}
          onDone={onDone}
          className="w-16"
        />
      </TableCell>
      <TableCell className="w-36 text-right">
        <NumberCell
          label={`Price of ${line.label} ${line.detail}`}
          value={line.chargedPrice === null ? "" : String(line.chargedPrice)}
          placeholder={line.listPrice === null ? "type a price" : String(line.listPrice)}
          onCommit={(text) => actions.setPrice(line.key, text)}
          onDone={onDone}
          className={cn(
            "w-28",
            unpriced && "border-red-400 bg-red-50 placeholder:text-red-600",
          )}
        />
        {differs && (
          <div className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            <span className="line-through">{formatDA(line.listPrice!)}</span>{" "}
            <span className={unit! < line.listPrice! ? "text-green-700" : "text-red-700"}>
              {unit! < line.listPrice! ? "−" : "+"}
              {formatDA(Math.abs(line.listPrice! - unit!))}
            </span>
          </div>
        )}
      </TableCell>
      <TableCell className="w-28 text-right font-medium tabular-nums">
        {unit === null ? "—" : formatDA(unit * line.quantity)}
      </TableCell>
      <TableCell className="w-10 text-right">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label={`Remove ${line.label} ${line.detail}`}
          onClick={() => actions.removeLine(line.key)}
        >
          <Trash2 className="size-4" />
        </Button>
      </TableCell>
    </TableRow>
  );
}

export function BasketTable({ till, onDone }: { till: Till; onDone: () => void }) {
  const { basket } = till;
  return (
    <div className="overflow-hidden rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Item</TableHead>
            <TableHead className="text-right">Qty</TableHead>
            <TableHead className="text-right">Price</TableHead>
            <TableHead className="text-right">Total</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {basket.lines.length === 0 ? (
            <TableRow>
              <TableCell colSpan={5} className="h-24 text-center text-sm text-muted-foreground">
                The Basket is empty. Scan an item to start a sale.
              </TableCell>
            </TableRow>
          ) : (
            basket.lines.map((line) => (
              <LineRow key={line.key} line={line} till={till} onDone={onDone} />
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}
