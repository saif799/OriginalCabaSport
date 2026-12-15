"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ArrivalCostLine } from "@/lib/arrivals/costs";

/** A Cost box's text: blank is no cost. */
const shown = (cost: number | null) => (cost === null ? "" : String(cost));

/** Blank → null; otherwise the number typed, left for the server to refuse if it isn't whole DZD above zero. */
function typed(text: string): number | null {
  const trimmed = text.trim();
  return trimmed === "" ? null : Number(trimmed);
}

/**
 * Corrects one arrivage's costs (ADR-0017): a Cost per line, and any size that
 * cost differently. Correcting a colour's latest arrivage corrects the
 * catalog's Cost too; an older one changes only itself.
 */
export function ArrivalCostEditor({
  arrivalId,
  lines,
  onSaved,
  onCancel,
}: {
  arrivalId: string;
  lines: ArrivalCostLine[];
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [lineCosts, setLineCosts] = useState<Record<string, string>>(() =>
    Object.fromEntries(lines.map((line) => [line.shoeId, shown(line.cost)])),
  );
  // Only sizes whose Cost differs from their line's start filled in.
  const [sizeCosts, setSizeCosts] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      lines.flatMap((line) =>
        line.sizes.map((size) => [
          size.inventoryId,
          size.cost !== null && size.cost !== line.cost ? shown(size.cost) : "",
        ]),
      ),
    ),
  );
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch(`/api/arrivals/${arrivalId}/costs`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lines: lines.map((line) => ({
            shoeId: line.shoeId,
            cost: typed(lineCosts[line.shoeId]),
            sizes: line.sizes
              .filter((size) => sizeCosts[size.inventoryId].trim() !== "")
              .map((size) => ({
                inventoryId: size.inventoryId,
                cost: typed(sizeCosts[size.inventoryId]),
              })),
          })),
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        toast.error(body?.error ?? "Couldn't save the costs");
        return;
      }
      toast.success("Costs saved");
      onSaved();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3 rounded-md border bg-background p-3">
      <p className="text-xs text-muted-foreground">
        Cost per piece, in DA. Leave a line blank if you don&apos;t know it. A
        size&apos;s own box is only for a size that cost something else.
      </p>
      {lines.map((line) => (
        <div key={line.shoeId} className="space-y-2">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-40">
              <div className="font-medium">{line.modelName}</div>
              <div className="text-xs text-muted-foreground">{line.color}</div>
            </div>
            <label className="space-y-1 text-xs">
              <span className="text-muted-foreground">Cost</span>
              <Input
                inputMode="numeric"
                className="h-8 w-28"
                value={lineCosts[line.shoeId]}
                onChange={(e) =>
                  setLineCosts((prev) => ({ ...prev, [line.shoeId]: e.target.value }))
                }
                aria-label={`Cost of ${line.modelName} ${line.color}`}
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-2 pl-1">
            {line.sizes.map((size) => (
              <label key={size.inventoryId} className="space-y-1 text-xs">
                <span className="text-muted-foreground">
                  {size.size} ×{size.quantity}
                </span>
                <Input
                  inputMode="numeric"
                  className="h-8 w-24"
                  placeholder={lineCosts[line.shoeId] || "—"}
                  value={sizeCosts[size.inventoryId]}
                  onChange={(e) =>
                    setSizeCosts((prev) => ({
                      ...prev,
                      [size.inventoryId]: e.target.value,
                    }))
                  }
                  aria-label={`Cost of size ${size.size}`}
                />
              </label>
            ))}
          </div>
        </div>
      ))}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button size="sm" onClick={save} disabled={saving}>
          {saving ? "Saving…" : "Save costs"}
        </Button>
      </div>
    </div>
  );
}
