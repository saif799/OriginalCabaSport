"use client";

import { useEffect, useId, useState, type RefObject } from "react";
import { ScanBarcode, XCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { TillColour } from "@/lib/till/lookup";
import { cn } from "@/lib/utils";
import { KindBadge } from "./KindBadge";
import { buzz } from "./sounds";
import { toast } from "./toast";
import { SEARCH_DEBOUNCE_MS, type Till } from "./useTill";

const CODE = /^\d{6}$/;
const DIGITS = /^\d+$/;

/**
 * The one box for everything. Six digits and Enter is a Product Code (a
 * scanner types exactly that). Letters search live by Model and colour name:
 * ↑/↓ move through the matches and Enter takes the highlighted one, or the
 * only one. A name that matches nothing says so and keeps the text to fix.
 *
 * In the Cockpit, a colour with several sizes waits here for its size instead
 * of opening a pop-up over the panel that already shows them: type it ("42",
 * "xl") and Enter, or tap it. A scan meanwhile simply moves on.
 */
export function ItemBox({
  till,
  inputRef,
  onFreeLine,
  awaitingSize,
  onCancelSize,
}: {
  till: Till;
  inputRef: RefObject<HTMLInputElement | null>;
  /** Opens a Free Line, carrying the code that found nothing when there is one. */
  onFreeLine: (code?: string) => void;
  /** The Cockpit's colour waiting on a size, or null. */
  awaitingSize: TillColour | null;
  onCancelSize: () => void;
}) {
  const { results, failedScan, actions } = till;
  const [value, setValue] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();

  useEffect(() => {
    const timer = setTimeout(() => void actions.search(value), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // `actions.search` is stable; `value` is the only thing that should re-run it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  // A new list starts at its first match.
  useEffect(() => setActive(0), [results]);

  const pick = (colour: TillColour) => {
    setValue("");
    actions.pickColour(colour);
  };

  const submit = async () => {
    const typed = value.trim();
    if (!typed) return;

    // A size for the colour waiting on one (anything but a fresh scan).
    if (awaitingSize && !CODE.test(typed)) {
      if (actions.pickSizeByName(typed)) {
        setValue("");
      } else {
        buzz();
        toast.error(
          `${awaitingSize.modelName} has no size "${typed}". Sizes: ${awaitingSize.sizes.map((s) => s.size).join(", ")}.`,
        );
      }
      return;
    }

    if (DIGITS.test(typed)) {
      setValue("");
      void actions.scan(typed);
      return;
    }

    // A name: the highlighted match, or search now if Enter beat the list.
    if (results.length > 0) {
      pick(results[Math.min(active, results.length - 1)]);
      return;
    }
    const found = await actions.search(typed);
    if (found === null) return;
    if (found.length === 1) pick(found[0]);
    else if (found.length === 0) actions.failName(typed);
    // Several: the list is showing now, its first match highlighted.
  };

  const open = results.length > 0;
  const optionId = (index: number) => `${listId}-${index}`;

  return (
    <div className="space-y-2">
      <div className="relative">
        <ScanBarcode className="pointer-events-none absolute start-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
        <Input
          ref={inputRef}
          data-scan-input
          autoFocus
          autoComplete="off"
          inputMode="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open ? optionId(active) : undefined}
          value={value}
          placeholder={
            awaitingSize
              ? `Size of ${awaitingSize.modelName}? Type it and press Enter, or tap it`
              : "Scan a Label, type its 6 digits, or type a name"
          }
          aria-label="Scan or search"
          className={cn(
            "h-14 border-2 ps-11 text-lg",
            awaitingSize && "border-foreground",
          )}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" && open) {
              event.preventDefault();
              setActive((i) => (i + 1) % results.length);
            } else if (event.key === "ArrowUp" && open) {
              event.preventDefault();
              setActive((i) => (i - 1 + results.length) % results.length);
            } else if (event.key === "Escape" && (open || awaitingSize)) {
              event.preventDefault();
              if (open) void actions.search("");
              else onCancelSize();
            } else if (event.key === "Enter") {
              event.preventDefault();
              void submit();
            }
          }}
        />
        {open && (
          <ul
            id={listId}
            role="listbox"
            aria-label="Matches"
            className="absolute z-20 mt-1 max-h-80 w-full divide-y overflow-auto rounded-md border bg-popover shadow-md"
          >
            {results.map((colour, index) => (
              <li
                key={colour.id}
                id={optionId(index)}
                role="option"
                aria-selected={index === active}
                className={cn(
                  "flex cursor-pointer items-center justify-between gap-3 px-3 py-2.5 text-sm",
                  index === active ? "bg-accent" : "hover:bg-accent/60",
                )}
                // mousedown, not click: the box keeps focus, so the list stays.
                onMouseDown={(event) => {
                  event.preventDefault();
                  pick(colour);
                }}
                onMouseEnter={() => setActive(index)}
              >
                <span>
                  <span className="font-medium">{colour.modelName}</span>{" "}
                  <span>— {colour.color}</span>
                  <KindBadge kind={colour.kind} />
                  {colour.archived && (
                    <span className="ms-2 text-xs text-muted-foreground">archived</span>
                  )}
                </span>
                {colour.productCode !== null && (
                  <span className="font-mono text-xs text-muted-foreground">
                    {colour.productCode}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {failedScan && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-foreground"
        >
          <XCircle className="size-4 shrink-0 text-destructive" />
          <span className="min-w-0 flex-1">{failedScan.message}</span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              actions.clearFailedScan();
              // A name stays to be corrected; digits that found nothing go.
              if (DIGITS.test(value.trim())) setValue("");
              inputRef.current?.focus();
            }}
          >
            Find it by name
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              actions.clearFailedScan();
              onFreeLine(failedScan.code);
            }}
          >
            Free line
          </Button>
        </div>
      )}
    </div>
  );
}
