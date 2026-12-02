"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDA } from "@/lib/format";
import { KIND_LABELS, SIZE_SCALE_LABELS } from "@/lib/catalog/kinds";
import { cn } from "@/lib/utils";
import type { Till } from "./useTill";

/**
 * The Cockpit's lookup panel: the last colour scanned or searched, so the Till
 * doubles as "do you have it in black?". It shows what the counter needs and
 * nothing else — no cost, no Borrower holdings (the lookup never returns them).
 * A tap on a size adds one more of it, and a Model's other colours open here.
 */
export function ItemPanel({ till }: { till: Till }) {
  const { colour, actions } = till;

  if (!colour) {
    return (
      <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
        Scan or search an item to see its sizes and counts here.
      </div>
    );
  }

  return (
    <div className="space-y-4 rounded-lg border p-4">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold">
            {colour.modelName} — {colour.color}
          </h2>
          {colour.archived && <Badge variant="secondary">Archived</Badge>}
        </div>
        <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Kind</dt>
          <dd>{KIND_LABELS[colour.kind]}</dd>
          <dt className="text-muted-foreground">Size Scale</dt>
          <dd>{SIZE_SCALE_LABELS[colour.sizeScale]}</dd>
          <dt className="text-muted-foreground">Price</dt>
          <dd className="font-medium">
            {colour.price === null ? (
              <span className="text-amber-700">Unpriced</span>
            ) : (
              formatDA(colour.price)
            )}
          </dd>
          <dt className="text-muted-foreground">Product Code</dt>
          <dd className="font-mono">{colour.productCode ?? "—"}</dd>
        </dl>
      </div>

      <div>
        <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Sizes — tap to add one
        </p>
        <div className="flex flex-wrap gap-2">
          {colour.sizes.map((size) => (
            <Button
              key={size.inventoryId}
              type="button"
              variant="outline"
              className={cn(
                "h-auto flex-col gap-0 px-3 py-1.5",
                size.quantity <= 0 && "border-dashed border-amber-500 text-amber-700",
              )}
              onClick={() => actions.addSize(colour, size)}
            >
              <span className="font-semibold">{size.size}</span>
              <span className="text-xs text-muted-foreground">×{size.quantity}</span>
              {size.ownPrice && size.price !== null && (
                <span className="text-xs">{formatDA(size.price)}</span>
              )}
            </Button>
          ))}
        </div>
      </div>

      {colour.otherColours.length > 0 && (
        <div>
          <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Other colours of {colour.modelName}
          </p>
          <div className="flex flex-wrap gap-2">
            {colour.otherColours.map((other) => (
              <Button
                key={other.id}
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void actions.openColourById(other.id)}
              >
                {other.color}
                {other.productCode !== null && (
                  <span className="ml-1.5 font-mono text-xs text-muted-foreground">
                    {other.productCode}
                  </span>
                )}
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
