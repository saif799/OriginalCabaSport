"use client";

import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { Customer, CustomerSummary } from "@/lib/customers/customers";

/** What a screen holds of a Customer: dates arrive as strings off the wire. */
export type CustomerRecord = Omit<Customer, "createdAt"> & { createdAt?: string };

type Props = {
  /** Add posts a new Customer; edit patches this one. */
  target: { kind: "add" } | { kind: "edit"; id: string };
  initial?: { name?: string; phone?: string; note?: string | null };
  submitLabel: string;
  onSaved: (customer: CustomerRecord) => void;
  onCancel?: () => void;
  /** Rendered under the "phone taken" message, e.g. a way to use that Customer. */
  clashAction?: (existing: CustomerSummary) => ReactNode;
};

/**
 * The one Customer form: name, phone and a free note, under the same rules
 * wherever it opens (the Till's picker, the Customers page). The server module
 * owns the rules; this shows its message, and the Customer who already holds
 * the phone when it answers 409.
 */
export function CustomerForm({
  target,
  initial,
  submitLabel,
  onSaved,
  onCancel,
  clashAction,
}: Props) {
  const [name, setName] = useState(initial?.name ?? "");
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clash, setClash] = useState<CustomerSummary | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    setClash(null);
    try {
      const res = await fetch(
        target.kind === "add" ? "/api/customers" : `/api/customers/${target.id}`,
        {
          method: target.kind === "add" ? "POST" : "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, phone, note }),
        },
      );
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        onSaved(body as CustomerRecord);
        return;
      }
      if (res.status === 409 && body?.existing) setClash(body.existing);
      setError(body?.error ?? "Could not save the Customer.");
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) void submit();
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="customer-phone">Phone</Label>
        <Input
          id="customer-phone"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          placeholder="0555 60 57 70"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          disabled={busy}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="customer-name">Name</Label>
        <Input
          id="customer-name"
          autoComplete="off"
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          autoFocus
          disabled={busy}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="customer-note">Note (optional)</Label>
        <Textarea
          id="customer-note"
          rows={2}
          maxLength={500}
          placeholder="e.g. cousin of Karim, works at the market"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          disabled={busy}
        />
      </div>

      {error ? (
        <div
          role="alert"
          className="space-y-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm"
        >
          <p className="text-destructive">{error}</p>
          {clash ? (
            <div className="flex items-center justify-between gap-3">
              <span className="min-w-0 truncate font-medium">
                {clash.name} · {clash.phone}
              </span>
              {clashAction?.(clash)}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="flex justify-end gap-2">
        {onCancel ? (
          <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" disabled={busy}>
          {busy ? "Saving..." : submitLabel}
        </Button>
      </div>
    </form>
  );
}
