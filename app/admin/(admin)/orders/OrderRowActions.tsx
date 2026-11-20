"use client";

import { useState } from "react";
import {
  ArrowLeftRight,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  SlidersHorizontal,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  DELIVERED_STATUS_ID,
  EN_LIVRAISON_STATUS_ID,
  READY_TO_SHIP_STATUS_ID,
  RESOLVED_STATUS_IDS,
} from "@/lib/orders/status";
import type { EchangeLinks } from "@/lib/orders/echange";
import type { OrderType } from "./columns";
import { WhatsAppMessageDialog } from "./WhatsAppMessageDialog";
import { EchangeDialog } from "./EchangeDialog";
import { EditOrderDialog } from "./EditOrderDialog";
import { OverrideStatusDialog } from "./OverrideStatusDialog";

export function OrderRowActions({
  order,
  echange,
  onDeleted,
  onMessaged,
  onExchanged,
}: {
  order: OrderType;
  /** How this row sits in an Échange; absent when the page did not resolve it. */
  echange: EchangeLinks | undefined;
  onDeleted: () => void;
  /** Called after a row is messaged, so its badge appears. */
  onMessaged: () => void;
  /** Called after an Échange is started from this row, so it appears. */
  onExchanged: () => void;
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [forceDelete, setForceDelete] = useState(false);
  const [whatsAppOpen, setWhatsAppOpen] = useState(false);
  const [echangeOpen, setEchangeOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [overrideOpen, setOverrideOpen] = useState(false);

  // Offered only while the parcel is with the livreur.
  const canMessage = order.statusId === EN_LIVRAISON_STATUS_ID;

  // The customer must have the pair to hand it back, only DHD carries an Échange.
  const canExchange =
    order.provider === "dhd" &&
    order.statusId === DELIVERED_STATUS_ID &&
    (echange?.exchangeablePairs ?? 0) > 0;

  // Editable only while ready to ship.
  const canEdit = order.statusId === READY_TO_SHIP_STATUS_ID;

  // Status can be overridden for any non-terminal order.
  const canOverrideStatus = !RESOLVED_STATUS_IDS.includes(order.statusId);

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      const res = await fetch("/api/order", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id, force: forceDelete }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.message || err?.error || "Failed to delete order");
      }
      setConfirmOpen(false);
      setForceDelete(false);
      toast.success("Order deleted — stock restored");
      onDeleted();
    } catch (error) {
      toast.error((error as Error).message || "Failed to delete order");
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" className="h-8 w-8 p-0">
            <span className="sr-only">Open menu</span>
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>Actions</DropdownMenuLabel>
          <DropdownMenuItem
            onClick={() => navigator.clipboard.writeText(order.telephone)}
          >
            Copy Livreur Number
          </DropdownMenuItem>

          {canEdit ? (
            <DropdownMenuItem
              onSelect={(event) => {
                event.preventDefault();
                setEditOpen(true);
              }}
            >
              <Pencil className="h-4 w-4" />
              Edit Order
            </DropdownMenuItem>
          ) : null}

          {canOverrideStatus ? (
            <DropdownMenuItem
              onSelect={(event) => {
                event.preventDefault();
                setOverrideOpen(true);
              }}
            >
              <SlidersHorizontal className="h-4 w-4" />
              Override Status
            </DropdownMenuItem>
          ) : null}

          {canMessage ? (
            <DropdownMenuItem
              onSelect={(event) => {
                event.preventDefault();
                setWhatsAppOpen(true);
              }}
            >
              <MessageCircle className="h-4 w-4" />
              {order.confirmationSentAt
                ? "Send WhatsApp again"
                : "Send WhatsApp"}
            </DropdownMenuItem>
          ) : null}

          {canExchange ? (
            <DropdownMenuItem
              onSelect={(event) => {
                event.preventDefault();
                setEchangeOpen(true);
              }}
            >
              <ArrowLeftRight className="h-4 w-4" />
              Échanger
            </DropdownMenuItem>
          ) : null}

          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onSelect={(event) => {
              event.preventDefault();
              setForceDelete(false);
              setConfirmOpen(true);
            }}
          >
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {canEdit ? (
        <EditOrderDialog
          order={order}
          open={editOpen}
          onOpenChange={setEditOpen}
          onUpdated={onDeleted}
        />
      ) : null}

      {canOverrideStatus ? (
        <OverrideStatusDialog
          order={order}
          open={overrideOpen}
          onOpenChange={setOverrideOpen}
          onUpdated={onDeleted}
        />
      ) : null}

      {canMessage ? (
        <WhatsAppMessageDialog
          order={order}
          open={whatsAppOpen}
          onOpenChange={setWhatsAppOpen}
          onSent={onMessaged}
        />
      ) : null}

      {echangeOpen ? (
        <EchangeDialog
          order={order}
          open={echangeOpen}
          onOpenChange={setEchangeOpen}
          onCreated={onExchanged}
        />
      ) : null}

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this order?</AlertDialogTitle>
            <AlertDialogDescription>
              {order.nom_client} — {order.reference ?? order.id}. The parcel is
              cancelled with the carrier and its items go back into stock. This
              can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="flex items-center space-x-2 py-2">
            <Checkbox
              id="force-delete"
              checked={forceDelete}
              onCheckedChange={(checked) => setForceDelete(Boolean(checked))}
            />
            <Label htmlFor="force-delete" className="text-xs text-muted-foreground cursor-pointer">
              Force delete locally without contacting carrier (e.g. if already deleted on DHD)
            </Label>
          </div>

          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={isDeleting}
              onClick={(event) => {
                event.preventDefault();
                handleDelete();
              }}
            >
              {isDeleting ? "Deleting..." : "Delete order"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
