"use client";

import { ScanBarcode } from "lucide-react";

import { formatDA } from "@/lib/format";
import { SIZE_SCALE_LABELS } from "@/lib/catalog/kinds";
import type { TillColour, TillSize } from "@/lib/till/lookup";
import { cn } from "@/lib/utils";
import { KindBadge } from "./KindBadge";
import type { Till } from "./useTill";

/**
 * One tappable size: its count in the shop, its own price when it has one. A
 * size at 0 is flagged (amber, dashed: the Till's one warning hue) but still
 * tappable — a piece in hand is never refused.
 */
export function SizeButton({
  colour,
  size,
  onPick,
  big,
}: {
  colour: TillColour;
  size: TillSize;
  onPick: () => void;
  big?: boolean;
}) {
  const own = size.ownPrice && size.price !== null && size.price !== colour.price;
  // A size's Cost, only for those who may see Cost (absent otherwise), and
  // only where it differs from the colour's shown above.
  const ownCost = size.cost != null && size.cost !== colour.cost;
  const empty = size.quantity <= 0;
  return (
    <button
      type="button"
      onClick={onPick}
      className={cn(
        "flex flex-col items-center justify-center rounded-md border bg-background text-center transition-colors hover:border-foreground hover:bg-accent",
        big ? "min-h-24 min-w-24 p-3" : "min-h-16 min-w-16 p-2",
        empty && "border-dashed border-amber-500",
      )}
    >
      <span className={cn("font-medium", big ? "text-2xl" : "text-lg")}>{size.size}</span>
      <span className={cn("text-xs", empty ? "font-medium text-amber-700" : "text-muted-foreground")}>
        {Math.max(size.quantity, 0)} in shop
      </span>
      {own && (
        <span className="mt-0.5 text-xs text-emerald-700 tabular-nums">{formatDA(size.price!)}</span>
      )}
      {ownCost && (
        <span className="text-[11px] text-muted-foreground tabular-nums">
          Cost {formatDA(size.cost!)}
        </span>
      )}
    </button>
  );
}

/**
 * The Cockpit's lookup panel: the last colour scanned or searched, so the Till
 * doubles as "do you have it in black?". It shows what the counter needs and
 * nothing else — no Borrower holdings, and Cost only when the lookup sent it
 * (the Owner, or someone holding Products, Add Stock or Arrivages: ADR-0017).
 * A tap on a size adds one more of it, and a Model's other colours open here.
 *
 * When a scan is waiting on a size, this is where it is chosen (no pop-up over
 * the same sizes): the panel says so and the scan box takes the typed size.
 */
export function ItemPanel({ till, awaitingSize }: { till: Till; awaitingSize: boolean }) {
  const { colour, actions } = till;

  if (!colour) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-2 rounded-md border border-dashed px-6 text-center text-sm text-muted-foreground">
        <ScanBarcode className="size-8" />
        Scan a Label — the item shows here with its sizes.
      </div>
    );
  }

  return (
    <section
      aria-label={`${colour.modelName} ${colour.color}`}
      className={cn(
        "space-y-4 rounded-md border p-5",
        awaitingSize && "border-foreground",
      )}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <KindBadge kind={colour.kind} className="ms-0" />
            {SIZE_SCALE_LABELS[colour.sizeScale]}
            {colour.archived && <span>· Archived</span>}
          </p>
          <p className="mt-1 text-2xl font-medium tracking-tight">{colour.modelName}</p>
          <p className="text-lg text-muted-foreground">{colour.color}</p>
        </div>
        <div className="text-right">
          <p
            className={cn(
              "text-2xl font-medium tabular-nums tracking-tight",
              colour.price === null ? "text-amber-700" : "text-emerald-700",
            )}
          >
            {colour.price === null ? "Unpriced" : formatDA(colour.price)}
          </p>
          <p className="font-mono text-xs text-muted-foreground">
            {colour.productCode !== null ? `#${colour.productCode}` : "no Product Code"}
          </p>
          {colour.cost !== undefined && (
            <p className="text-xs text-muted-foreground tabular-nums">
              {colour.cost === null ? "no cost" : `Cost ${formatDA(colour.cost)}`}
            </p>
          )}
        </div>
      </div>

      <div>
        <p className={cn("mb-2 text-sm", awaitingSize ? "font-medium" : "text-muted-foreground")}>
          {awaitingSize
            ? "Which size? Type it in the box and press Enter, or tap it."
            : colour.sizeScale === "one-size"
              ? "Tap to add another"
              : "In the shop — tap a size to add one"}
        </p>
        <div className="flex flex-wrap gap-2">
          {colour.sizes.map((size) => (
            <SizeButton
              key={size.inventoryId}
              big
              colour={colour}
              size={size}
              onPick={() => {
                actions.addSize(colour, size);
                actions.closeSizePicker();
              }}
            />
          ))}
        </div>
      </div>

      {colour.otherColours.length > 0 && (
        <div>
          <p className="mb-2 text-sm text-muted-foreground">Other colours of {colour.modelName}</p>
          <div className="flex flex-wrap gap-2">
            <span
              aria-current="true"
              className="rounded-md border border-primary bg-primary px-3 py-1 text-sm text-primary-foreground"
            >
              {colour.color}
            </span>
            {colour.otherColours.map((other) => (
              <button
                key={other.id}
                type="button"
                onClick={() => void actions.openColourById(other.id)}
                className="rounded-md border px-3 py-1 text-sm transition-colors hover:bg-accent"
              >
                {other.color}
                {other.productCode !== null && (
                  <span className="ms-1.5 font-mono text-xs text-muted-foreground">
                    {other.productCode}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
