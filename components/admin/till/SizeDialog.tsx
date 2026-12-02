"use client";

import { useRef } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatDA } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { TillColour, TillSize } from "@/lib/till/lookup";

/**
 * "Which size?" for a colour with several. Each size shows its count, and its
 * price when the size carries one of its own; a size at 0 is marked but still
 * tappable, because a piece in the seller's hand is never refused.
 *
 * It must open with NO button focused. The scanner types the six digits and
 * then Enter: if Enter landed on a size button the scan that opened this
 * pop-up would pick a size for the seller. Focus goes to the dialog itself.
 */
export function SizeDialog({
  colour,
  onPick,
  onClose,
}: {
  colour: TillColour | null;
  onPick: (size: TillSize) => void;
  /** Called as the dialog closes: put focus back in the scan box. */
  onClose: () => void;
}) {
  const content = useRef<HTMLDivElement>(null);

  return (
    <Dialog open={colour !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        ref={content}
        tabIndex={-1}
        className="outline-none sm:max-w-md"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          content.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle>
            {colour?.modelName} — {colour?.color}
          </DialogTitle>
          <DialogDescription>Pick a size to add to the Basket.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-3 gap-2">
          {colour?.sizes.map((size) => (
            <Button
              key={size.inventoryId}
              type="button"
              variant="outline"
              // The pop-up never takes focus, so no key reaches a size by accident.
              className={cn(
                "h-auto flex-col gap-0.5 py-2",
                size.quantity <= 0 && "border-dashed border-amber-500 text-amber-700",
              )}
              onClick={() => onPick(size)}
            >
              <span className="text-base font-semibold">{size.size}</span>
              <span className="text-xs text-muted-foreground">
                {size.quantity <= 0 ? "0 — none held" : `${size.quantity} in stock`}
              </span>
              {size.ownPrice && size.price !== null && (
                <span className="text-xs font-medium">{formatDA(size.price)}</span>
              )}
            </Button>
          ))}
        </div>
        {colour && colour.sizes.length === 0 && (
          <p className="text-sm text-muted-foreground">This colour has no sizes yet.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
