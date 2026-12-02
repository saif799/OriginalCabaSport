"use client";

import { useEffect, useState, type RefObject } from "react";
import { AlertTriangle, ScanBarcode } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SEARCH_DEBOUNCE_MS, type Till } from "./useTill";

/**
 * The one box for everything: six digits and Enter is a Product Code (a
 * scanner types exactly that), letters search live by Model and colour name,
 * anything else submitted is a failed scan. A failed scan buzzes (in the hook)
 * and leaves its message here until the next scan.
 */
export function ItemBox({
  till,
  inputRef,
  onFreeLine,
}: {
  till: Till;
  inputRef: RefObject<HTMLInputElement | null>;
  onFreeLine: () => void;
}) {
  const { results, failedScan, actions } = till;
  const [value, setValue] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => void actions.search(value), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // `actions.search` is stable; `value` is the only thing that should re-run it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <div className="space-y-2">
      <div className="relative">
        <ScanBarcode className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
        <Input
          ref={inputRef}
          data-scan-input
          autoFocus
          autoComplete="off"
          inputMode="text"
          value={value}
          placeholder="Scan a Label, type its 6 digits, or search by name"
          aria-label="Scan or search"
          className="h-12 pl-11 text-lg"
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            const typed = value;
            setValue("");
            void actions.scan(typed);
          }}
        />
        {results.length > 0 && (
          <ul
            role="listbox"
            className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-md border bg-popover shadow-md"
          >
            {results.map((colour) => (
              <li key={colour.id}>
                <button
                  type="button"
                  className="flex w-full items-baseline justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-accent"
                  onClick={() => {
                    setValue("");
                    actions.pickColour(colour);
                  }}
                >
                  <span>
                    <span className="font-medium">{colour.modelName}</span>{" "}
                    <span className="text-muted-foreground">— {colour.color}</span>
                    {colour.archived && (
                      <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                        archived
                      </span>
                    )}
                  </span>
                  {colour.productCode !== null && (
                    <span className="font-mono text-xs text-muted-foreground">
                      {colour.productCode}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {failedScan && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-2 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900"
        >
          <AlertTriangle className="size-4 shrink-0" />
          <span className="min-w-0 flex-1">{failedScan.message}</span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              actions.clearFailedScan();
              setValue("");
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
              onFreeLine();
            }}
          >
            Free line
          </Button>
        </div>
      )}
    </div>
  );
}
