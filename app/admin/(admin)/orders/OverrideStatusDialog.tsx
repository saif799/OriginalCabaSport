"use client";

import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  CANCELED_STATUS_ID,
  RETURNED_STATUS_ID,
  RESOLVED_STATUS_IDS,
  type StatusGroupRow,
} from "@/lib/orders/status";
import type { OrderType } from "./columns";

type Props = {
  order: OrderType;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUpdated: () => void;
};

export function OverrideStatusDialog({
  order,
  open,
  onOpenChange,
  onUpdated,
}: Props) {
  const [statuses, setStatuses] = useState<StatusGroupRow[]>([]);
  const [selectedStatusId, setSelectedStatusId] = useState<string>(order.statusId);
  const [stockConfirmed, setStockConfirmed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const isTerminal = RESOLVED_STATUS_IDS.includes(order.statusId);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setError("");
    fetch(`/api/admin/orders/${encodeURIComponent(order.id)}/status`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || "Failed to load statuses");
        setStatuses(data.statuses ?? []);
        setSelectedStatusId(data.currentStatusId ?? order.statusId);
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [open, order.id, order.statusId]);

  const isCancel = selectedStatusId === CANCELED_STATUS_ID;
  const isRetour = selectedStatusId === RETURNED_STATUS_ID;
  const isNoChange = selectedStatusId === order.statusId;

  const handleSubmit = async () => {
    if (isNoChange) {
      onOpenChange(false);
      return;
    }
    setSubmitting(true);
    setError("");

    try {
      const res = await fetch(
        `/api/admin/orders/${encodeURIComponent(order.id)}/status`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ targetStatusId: selectedStatusId }),
        },
      );

      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body?.error || "Failed to override status");
      }

      toast.success("Order status updated");
      onOpenChange(false);
      onUpdated();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Override Order Status</DialogTitle>
          <DialogDescription>
            Manually advance or unstick the status for order {order.id}.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            Loading statuses...
          </p>
        ) : isTerminal ? (
          <Alert variant="destructive" className="my-2">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>
              This order has already reached a resolved/terminal status ({order.statusName ?? "Resolved"}).
              Backward transitions from terminal states are blocked to protect inventory ledger integrity.
            </AlertDescription>
          </Alert>
        ) : (
          <div className="space-y-4 py-2">
            {error ? (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}

            <div className="space-y-2">
              <Label htmlFor="status-select">Select New Status</Label>
              <Select
                value={selectedStatusId}
                onValueChange={(val) => {
                  setSelectedStatusId(val);
                  setStockConfirmed(false);
                }}
                disabled={submitting}
              >
                <SelectTrigger id="status-select" className="w-full">
                  <SelectValue placeholder="Choose status..." />
                </SelectTrigger>
                <SelectContent>
                  {statuses.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {isCancel && !isNoChange ? (
              <div className="space-y-2">
                <Alert className="border-amber-300 bg-amber-50 text-amber-900">
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                  <AlertDescription className="text-xs">
                    <strong>Stock Restoration:</strong> Setting this order to <strong>Cancel</strong> will immediately put its items back into stock, cancel any associated Échange links, and stop future courier sync tracking.
                  </AlertDescription>
                </Alert>
                <div className="flex items-center space-x-2 pt-1">
                  <Checkbox
                    id="confirm-cancel-stock"
                    checked={stockConfirmed}
                    onCheckedChange={(c) => setStockConfirmed(Boolean(c))}
                  />
                  <Label htmlFor="confirm-cancel-stock" className="text-xs cursor-pointer">
                    I confirm that items should be returned to stock
                  </Label>
                </div>
              </div>
            ) : null}

            {isRetour && !isNoChange ? (
              <div className="space-y-2">
                <Alert className="border-amber-300 bg-amber-50 text-amber-900">
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                  <AlertDescription className="text-xs">
                    <strong>Stock Restoration:</strong> Setting this order to <strong>Retour</strong> will immediately restore its items to inventory and mark the parcel returned.
                  </AlertDescription>
                </Alert>
                <div className="flex items-center space-x-2 pt-1">
                  <Checkbox
                    id="confirm-retour-stock"
                    checked={stockConfirmed}
                    onCheckedChange={(c) => setStockConfirmed(Boolean(c))}
                  />
                  <Label htmlFor="confirm-retour-stock" className="text-xs cursor-pointer">
                    I confirm that returned items should be restored to stock
                  </Label>
                </div>
              </div>
            ) : null}
          </div>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={submitting}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          {!isTerminal ? (
            <Button
              type="button"
              disabled={
                submitting ||
                isNoChange ||
                ((isCancel || isRetour) && !stockConfirmed)
              }
              onClick={handleSubmit}
            >
              {submitting ? "Updating..." : "Save Status"}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
