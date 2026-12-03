"use client";

import { useEffect, useState } from "react";
import { Pencil, UserPlus } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { CustomerSummary } from "@/lib/customers/customers";
import { MIN_SEARCH_DIGITS, searchDigitCount } from "@/lib/customers/search";
import { CustomerForm, type CustomerRecord } from "./CustomerForm";
import { debtLabel } from "./debtLabel";

/** A search match: the search answers with each Customer's Debt. */
type Match = CustomerRecord & { debt?: number };

/** What the picker hands back: the Debt when it knows it (a match), not after an add. */
export type PickedCustomer = CustomerSummary & { debt?: number };

type Mode =
  | { kind: "search" }
  | { kind: "add"; phone: string }
  | { kind: "edit"; customer: CustomerRecord };

const SEARCH_DEBOUNCE_MS = 200;

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Who was picked: a match, a Customer just added, or the one a refused add found. */
  onPick: (customer: PickedCustomer) => void;
  /**
   * Called as the dialog closes. The Till passes a handler that puts focus back
   * in its scan box and calls `event.preventDefault()`.
   */
  onCloseAutoFocus?: (event: Event) => void;
};

/**
 * "Select or add customer": finds a Customer by phone, adds one with the typed
 * phone already filled in, and corrects a Customer's details on the spot. The
 * Till opens it from its Customer button and learns who was picked from
 * `onPick`.
 *
 * While it is open it owns the keyboard. The dialog is modal, so focus is
 * trapped in it, and its keystrokes stop here rather than reach a window-level
 * listener such as the Till's "digits land in the scan box" — otherwise
 * searching for a Customer would add an item to the Basket.
 */
export function CustomerPicker({
  open,
  onOpenChange,
  onPick,
  onCloseAutoFocus,
}: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onKeyDown={(e) => e.stopPropagation()}
        onKeyUp={(e) => e.stopPropagation()}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        {/* Unmounted on close, so each opening starts from a blank search. */}
        {open ? (
          <CustomerPickerBody
            onPick={(customer) => {
              onPick(customer);
              onOpenChange(false);
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/**
 * The picker's steps without their dialog, for a dialog of its own that starts
 * by finding a Customer (the Till's "Take a repayment").
 */
export function CustomerPickerBody({
  onPick,
  title,
  description,
}: {
  onPick: (customer: PickedCustomer) => void;
  /** The search step's heading, when the dialog around it is about something else. */
  title?: string;
  description?: string;
}) {
  const [mode, setMode] = useState<Mode>({ kind: "search" });
  const [typed, setTyped] = useState("");

  if (mode.kind === "add") {
    return (
      <>
        <DialogHeader>
          <DialogTitle>Add customer</DialogTitle>
          <DialogDescription>
            A name and a phone are required. The phone is how this Customer is
            found again.
          </DialogDescription>
        </DialogHeader>
        <CustomerForm
          target={{ kind: "add" }}
          initial={{ phone: mode.phone }}
          submitLabel="Add customer"
          onSaved={onPick}
          onCancel={() => setMode({ kind: "search" })}
          clashAction={(existing) => (
            <Button type="button" size="sm" onClick={() => onPick(existing)}>
              Use this Customer
            </Button>
          )}
        />
      </>
    );
  }

  if (mode.kind === "edit") {
    return (
      <>
        <DialogHeader>
          <DialogTitle>Edit customer</DialogTitle>
          <DialogDescription>
            Correct a typo here and it is fixed everywhere this Customer is
            named.
          </DialogDescription>
        </DialogHeader>
        <CustomerForm
          target={{ kind: "edit", id: mode.customer.id }}
          initial={mode.customer}
          submitLabel="Save"
          onSaved={(saved) => {
            setTyped(saved.phone);
            setMode({ kind: "search" });
          }}
          onCancel={() => setMode({ kind: "search" })}
        />
      </>
    );
  }

  return (
    <SearchStep
      title={title}
      description={description}
      typed={typed}
      onTyped={setTyped}
      onPick={onPick}
      onAdd={() => setMode({ kind: "add", phone: typed })}
      onEdit={(customer) => setMode({ kind: "edit", customer })}
    />
  );
}

function SearchStep({
  title = "Select or add customer",
  description = "Type a phone number, in any spelling, to find a Customer.",
  typed,
  onTyped,
  onPick,
  onAdd,
  onEdit,
}: {
  title?: string;
  description?: string;
  typed: string;
  onTyped: (typed: string) => void;
  onPick: (customer: PickedCustomer) => void;
  onAdd: () => void;
  onEdit: (customer: CustomerRecord) => void;
}) {
  // `answered` pairs the matches with what they answered, so a stale list
  // never shows under a newer box and nothing is set synchronously in the effect.
  const [answered, setAnswered] = useState<{
    typed: string;
    matches: Match[];
  } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!typed.trim()) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/customers?phone=${encodeURIComponent(typed)}`,
          { signal: controller.signal },
        );
        if (!res.ok) throw new Error(String(res.status));
        setAnswered({ typed, matches: await res.json() });
        setFailed(false);
      } catch (error) {
        if ((error as Error).name !== "AbortError") setFailed(true);
      }
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [typed]);

  const current = answered?.typed === typed ? answered.matches : null;

  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>

      <Input
        type="tel"
        inputMode="tel"
        autoComplete="off"
        autoFocus
        placeholder="0555 60 57 70"
        aria-label="Customer phone"
        value={typed}
        onChange={(e) => onTyped(e.target.value)}
        onKeyDown={(e) => {
          // Enter takes the match when there is exactly one: no reach for the
          // mouse. Several stay for the seller to choose (Tab, or a tap).
          if (e.key !== "Enter") return;
          e.preventDefault();
          if (current?.length === 1) onPick(current[0]);
        }}
      />

      <div className="max-h-64 space-y-1 overflow-y-auto" aria-live="polite">
        {failed ? (
          <p className="text-sm text-destructive">Could not search. Try again.</p>
        ) : current && current.length > 0 ? (
          current.map((customer) => (
            <div
              key={customer.id}
              className="flex items-center gap-1 rounded-md border pr-1 transition hover:bg-accent/50"
            >
              <button
                type="button"
                className="min-w-0 flex-1 rounded-md px-3 py-2 text-left text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                onClick={() => onPick(customer)}
              >
                <span className="block truncate font-medium">{customer.name}</span>
                <span className="block text-muted-foreground">{customer.phone}</span>
                {customer.debt !== undefined ? (
                  <span
                    className={
                      customer.debt > 0
                        ? "block text-xs font-medium text-amber-700"
                        : "block text-xs text-muted-foreground"
                    }
                  >
                    {debtLabel(customer.debt)}
                  </span>
                ) : null}
                {customer.note ? (
                  <span className="block truncate text-xs text-muted-foreground">
                    {customer.note}
                  </span>
                ) : null}
              </button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Edit ${customer.name}`}
                onClick={() => onEdit(customer)}
              >
                <Pencil className="size-4" />
              </Button>
            </div>
          ))
        ) : current && searchDigitCount(typed) >= MIN_SEARCH_DIGITS ? (
          <p className="text-sm text-muted-foreground">
            No Customer with that number.
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            Matches appear from the 4th digit. Enter picks a single match.
          </p>
        )}
      </div>

      <Button type="button" variant="outline" onClick={onAdd}>
        <UserPlus className="mr-2 size-4" /> Add customer
      </Button>
    </>
  );
}
