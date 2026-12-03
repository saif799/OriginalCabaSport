"use client";

import { useEffect, useState } from "react";
import { toast } from "./toast";

import {
  CustomerPickerBody,
  type PickedCustomer,
} from "@/components/customers/CustomerPicker";
import { debtLabel } from "@/components/customers/debtLabel";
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

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: (event: Event) => void;
  /** Told who repaid, so the Till can re-read a Debt it is showing. */
  onTaken: (customerId: string) => void;
};

/**
 * "Take a repayment": find the Customer with the same picker as a sale, see
 * their Debt, take any whole amount up to it. Nothing prints; a toast says
 * what was taken and the Debt left. The server decides: its refusal is shown
 * as it comes, with the Debt it read.
 */
export function RepaymentDialog({ open, onOpenChange, onCloseAutoFocus, onTaken }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        // The Till listens for digits on the window; typing here must not scan.
        onKeyDown={(event) => event.stopPropagation()}
        onKeyUp={(event) => event.stopPropagation()}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        {/* Unmounted on close: each opening starts afresh with a new id. */}
        {open ? (
          <RepaymentBody
            onDone={(customerId) => {
              onTaken(customerId);
              onOpenChange(false);
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function RepaymentBody({ onDone }: { onDone: (customerId: string) => void }) {
  const [customer, setCustomer] = useState<PickedCustomer | null>(null);

  if (!customer)
    return (
      <CustomerPickerBody
        onPick={setCustomer}
        title="Take a repayment: find the Customer"
        description="Type their phone number, in any spelling."
      />
    );
  return (
    <AmountStep
      key={customer.id}
      customer={customer}
      onChange={() => setCustomer(null)}
      onDone={onDone}
    />
  );
}

function AmountStep({
  customer,
  onChange,
  onDone,
}: {
  customer: PickedCustomer;
  onChange: () => void;
  onDone: (customerId: string) => void;
}) {
  // Minted once per Customer picked: a double press or a retry after a dropped
  // connection sends the same id, and the server records one Repayment.
  const [id] = useState(() => crypto.randomUUID());
  const [debt, setDebt] = useState<number | null>(customer.debt ?? null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  // Read the Debt afresh even when the search carried it: it is the ceiling.
  useEffect(() => {
    let live = true;
    fetch(`/api/customers/${customer.id}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { debt?: number } | null) => {
        if (live && typeof data?.debt === "number") setDebt(data.debt);
      })
      .catch(() => {
        /* keep what the search said */
      });
    return () => {
      live = false;
    };
  }, [customer.id]);

  const amount = typed === "" ? 0 : Number(typed);
  const valid =
    debt !== null && debt > 0 && Number.isInteger(amount) && amount > 0 && amount <= debt;

  const take = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setRefusal(null);
    try {
      const res = await fetch(`/api/customers/${customer.id}/repayments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, amount }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        debt?: number | null;
        amount?: number;
      };
      if (res.ok) {
        toast.success(
          `Repayment ${formatDA(data.amount ?? amount)} taken · Debt left ${formatDA(data.debt ?? 0)}`,
        );
        onDone(customer.id);
        return;
      }
      if (typeof data.debt === "number") setDebt(data.debt);
      setRefusal(data.error ?? "The repayment was not taken.");
    } catch {
      setRefusal("Connection lost. Press Take again: it will not be taken twice.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Take a repayment</DialogTitle>
        <DialogDescription>
          Any whole amount up to what the Customer owes. Nothing is printed.
        </DialogDescription>
      </DialogHeader>

      <div className="flex items-start justify-between gap-3 rounded-md border px-3 py-2 text-sm">
        <div className="min-w-0">
          <p className="truncate font-medium">{customer.name}</p>
          <p className="text-muted-foreground">{customer.phone}</p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={onChange}>
          Change
        </Button>
      </div>

      <div className="flex items-center justify-between gap-3">
        <p
          className={
            debt !== null && debt > 0
              ? "text-lg font-medium tabular-nums text-amber-700"
              : "text-lg font-medium tabular-nums"
          }
        >
          {debt === null ? "Debt loading…" : debtLabel(debt)}
        </p>
        {debt !== null && debt > 0 && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setTyped(String(debt));
              setRefusal(null);
            }}
          >
            Repay all {formatDA(debt)}
          </Button>
        )}
      </div>

      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void take();
        }}
      >
        <Input
          autoFocus
          inputMode="numeric"
          placeholder="Amount (DA)"
          aria-label="Repayment amount"
          value={typed}
          disabled={debt === 0}
          onChange={(event) => {
            setTyped(event.target.value.replace(/[^\d]/g, ""));
            setRefusal(null);
          }}
        />
        {debt !== null && amount > debt && debt > 0 && (
          <p className="text-sm text-amber-700">
            That is more than the Debt of {formatDA(debt)}.
          </p>
        )}
        {refusal && <p className="text-sm text-destructive">{refusal}</p>}
        <Button type="submit" className="w-full" disabled={!valid || busy}>
          {busy ? "Taking…" : valid ? `Take ${formatDA(amount)}` : "Take"}
        </Button>
      </form>
    </>
  );
}
