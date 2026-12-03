"use client";

import { useRef, useState } from "react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatDA } from "@/lib/format";
import type { TillColour, TillSize } from "@/lib/till/lookup";
import { SizeButton } from "./ItemPanel";
import { KindBadge } from "./KindBadge";

const sizeKey = (size: string) => size.trim().toUpperCase().replace(",", ".");

/**
 * "Which size?" for a colour with several (the Counter layout; the Cockpit
 * asks in its own panel). Each size shows its count, and its price when the
 * size carries one of its own; a size at 0 is marked but still tappable,
 * because a piece in the seller's hand is never refused.
 *
 * The size can be typed ("42", "xl") and Enter, so the hand never leaves the
 * keyboard. It must open with NO button focused: the scanner types six digits
 * and then Enter, and an Enter landing on a size button would pick a size for
 * the seller. Focus goes to the typing box, where an empty Enter does nothing
 * and six digits are a new scan.
 */
export function SizeDialog({
  colour,
  onPick,
  onClose,
  onScan,
}: {
  colour: TillColour | null;
  onPick: (size: TillSize) => void;
  /** Called as the dialog closes: put focus back in the scan box. */
  onClose: () => void;
  /** Six digits typed here: the next item, scanned while this was open. */
  onScan?: (code: string) => void;
}) {
  const typing = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState("");
  const [miss, setMiss] = useState<string | null>(null);

  const submit = () => {
    const value = typed.trim();
    if (!value || !colour) return;
    if (/^\d{6}$/.test(value) && onScan) {
      setTyped("");
      onScan(value);
      return;
    }
    const size = colour.sizes.find((s) => sizeKey(s.size) === sizeKey(value));
    if (size) {
      setTyped("");
      setMiss(null);
      onPick(size);
    } else {
      setMiss(`No size "${value}" for this colour.`);
    }
  };

  return (
    <Dialog
      open={colour !== null}
      onOpenChange={(open) => {
        if (open) return;
        setTyped("");
        setMiss(null);
        onClose();
      }}
    >
      <DialogContent
        className="outline-none sm:max-w-lg"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          typing.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
        }}
        // The Till listens for digits on the window; typing here is a size.
        onKeyDown={(event) => event.stopPropagation()}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {colour?.modelName} — {colour?.color}
            {colour && <KindBadge kind={colour.kind} />}
          </DialogTitle>
          <DialogDescription>
            Which size? Read it off the box or tag.{" "}
            {colour && (colour.price === null ? "Unpriced" : formatDA(colour.price))}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <Input
            ref={typing}
            autoComplete="off"
            aria-label="Type the size"
            placeholder={
              colour?.sizes[0] ? `Type the size (e.g. ${colour.sizes[0].size}) and press Enter` : "Type the size"
            }
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
              setMiss(null);
            }}
          />
          {miss && <p className="mt-1.5 text-sm text-amber-700">{miss}</p>}
        </form>
        <div className="flex flex-wrap gap-2">
          {colour?.sizes.map((size) => (
            <SizeButton
              key={size.inventoryId}
              colour={colour}
              size={size}
              onPick={() => onPick(size)}
            />
          ))}
        </div>
        {colour && colour.sizes.length === 0 && (
          <p className="text-sm text-muted-foreground">This colour has no sizes yet.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
