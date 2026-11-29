"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertCircle, ChevronsUpDown, Info, Plus, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useDeliveryCoverage } from "@/lib/delivery/useDeliveryCoverage";
import { formatDA } from "@/lib/format";
import type { DeliveryProviderName } from "@/lib/delivery";
import type { EditOrderStart } from "@/lib/orders/editOrder";
import type { OrderType } from "./columns";

type Props = {
  order: OrderType;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUpdated: () => void;
};

type EditableItemRow = {
  key: number;
  shoeId: string;
  inventoryId: string;
  quantity: number;
};

type CustomerFields = {
  nom_client: string;
  telephone: string;
  telephone_2: string | null;
  adresse: string;
  commune: string;
  code_wilaya: string;
  stop_desk: number;
  remarque: string | null;
};

export function EditOrderDialog({
  order,
  open,
  onOpenChange,
  onUpdated,
}: Props) {
  const [data, setData] = useState<EditOrderStart | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const [fields, setFields] = useState<CustomerFields>({
    nom_client: order.nom_client,
    telephone: order.telephone,
    telephone_2: order.telephone_2,
    adresse: order.adresse,
    commune: order.commune,
    code_wilaya: order.code_wilaya,
    stop_desk: order.stop_desk,
    remarque: order.remarque,
  });

  const [items, setItems] = useState<EditableItemRow[]>([]);
  const [nextKey, setNextKey] = useState(1);
  const [montant, setMontant] = useState<string>(order.montant);
  const [isManualMontant, setIsManualMontant] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  const provider = (order.provider || "dhd") as DeliveryProviderName;
  const isLineItemsLocked = order.type === 2 || order.borrowerId !== null;

  const { wilayas, communeNames, fee } = useDeliveryCoverage(
    provider,
    fields.code_wilaya,
    fields.stop_desk === 1 ? 1 : 0,
  );

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setLoadError("");
    setError("");

    fetch(`/api/admin/orders/${encodeURIComponent(order.id)}/edit`)
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body?.error || "Failed to load order");
        return body as EditOrderStart;
      })
      .then((loaded) => {
        setData(loaded);
        setFields({
          nom_client: loaded.order.nom_client,
          telephone: loaded.order.telephone,
          telephone_2: loaded.order.telephone_2,
          adresse: loaded.order.adresse,
          commune: loaded.order.commune,
          code_wilaya: loaded.order.code_wilaya,
          stop_desk: loaded.order.stop_desk,
          remarque: loaded.order.remarque,
        });
        setMontant(loaded.order.montant);
        setIsManualMontant(true);

        const initialRows: EditableItemRow[] = loaded.lines.map((l, index) => ({
          key: index + 1,
          shoeId: l.shoeId,
          inventoryId: l.shoeInventoryId,
          quantity: l.quantity,
        }));
        setItems(initialRows);
        setNextKey(initialRows.length + 1);
      })
      .catch((e: Error) => setLoadError(e.message))
      .finally(() => setLoading(false));
  }, [open, order.id]);

  const sizeByInventoryId = useMemo(() => {
    const map = new Map<
      string,
      { inventoryId: string; size: string; quantity: number; price: number }
    >();
    for (const p of data?.products ?? []) {
      for (const s of p.sizes) map.set(s.inventoryId, s);
    }
    return map;
  }, [data]);

  const merchandiseTotal = useMemo(() => {
    return items.reduce((sum, row) => {
      const size = sizeByInventoryId.get(row.inventoryId);
      return sum + (size?.price ?? 0) * row.quantity;
    }, 0);
  }, [items, sizeByInventoryId]);

  const calculatedMontant = useMemo(() => {
    const deliveryFee = fee ?? 0;
    return merchandiseTotal + deliveryFee;
  }, [merchandiseTotal, fee]);

  const effectiveMontant = isManualMontant ? montant : String(calculatedMontant);

  const patchFields = (next: Partial<CustomerFields>) =>
    setFields((prev) => ({ ...prev, ...next }));

  const addItem = (product: EditOrderStart["products"][number]) => {
    const defaultSize = product.sizes[0];
    if (!defaultSize) return;
    setItems((prev) => [
      ...prev,
      {
        key: nextKey,
        shoeId: product.shoeId,
        inventoryId: defaultSize.inventoryId,
        quantity: 1,
      },
    ]);
    setNextKey((k) => k + 1);
  };

  const removeItem = (key: number) => {
    if (items.length <= 1) {
      toast.error("An order must contain at least one item.");
      return;
    }
    setItems((prev) => prev.filter((r) => r.key !== key));
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    setError("");

    try {
      const selectedSizeShoeId = isLineItemsLocked
        ? undefined
        : items.flatMap((it) => Array(it.quantity).fill(it.inventoryId));

      const payload = {
        nom_client: fields.nom_client,
        telephone: fields.telephone,
        telephone_2: fields.telephone_2 || null,
        adresse: fields.adresse,
        commune: fields.commune,
        code_wilaya: fields.code_wilaya,
        montant: effectiveMontant,
        remarque: fields.remarque || null,
        stop_desk: fields.stop_desk,
        selectedSizeShoeId,
      };

      const res = await fetch(
        `/api/admin/orders/${encodeURIComponent(order.id)}/edit`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );

      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body?.error || "Failed to update order");
      }

      toast.success("Order updated successfully");
      onOpenChange(false);
      onUpdated();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  // A line whose size has sold out since the order was placed is missing from
  // `data.products` (in-stock only), so fall back to what the order recorded.
  const lineByInventoryId = useMemo(() => {
    const map = new Map<string, EditOrderStart["lines"][number]>();
    for (const l of data?.lines ?? []) map.set(l.shoeInventoryId, l);
    return map;
  }, [data]);

  const updateItem = (key: number, next: Partial<EditableItemRow>) =>
    setItems((prev) => prev.map((r) => (r.key === key ? { ...r, ...next } : r)));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Header and footer stay put; only the form between them scrolls. */}
      <DialogContent className="flex max-h-[calc(100dvh-1rem)] max-w-[calc(100%-1rem)] flex-col gap-0 p-0 sm:max-h-[90vh] sm:max-w-3xl">
        <DialogHeader className="shrink-0 border-b px-4 py-4 pe-12 text-start sm:px-6">
          <DialogTitle className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            Edit order
            <span className="break-all font-mono text-sm font-normal text-muted-foreground">
              {order.id}
            </span>
          </DialogTitle>
          <DialogDescription>
            Update customer, delivery and products while the order is ready to ship.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          {loading ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Loading order details...
            </p>
          ) : loadError ? (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{loadError}</AlertDescription>
            </Alert>
          ) : (
            <div className="space-y-6">
              {error ? (
                <Alert variant="destructive">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              ) : null}

              {isLineItemsLocked ? (
                <Alert className="border-blue-200 bg-blue-50 text-blue-900">
                  <Info className="h-4 w-4 text-blue-600" />
                  <AlertDescription className="text-xs">
                    {order.type === 2
                      ? "This is an Échange order. Line items cannot be modified to protect return links and price calculations."
                      : "This order was placed by a borrower. Line items are locked to preserve borrower ledger integrity."}
                  </AlertDescription>
                </Alert>
              ) : null}

              <section className="space-y-3">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="text-sm font-semibold">Products</h3>
                  <span className="text-xs text-muted-foreground">
                    Merchandise{" "}
                    <span className="font-medium tabular-nums text-foreground">
                      {formatDA(merchandiseTotal)}
                    </span>
                  </span>
                </div>

                <div className="divide-y rounded-lg border">
                  {items.map((row) => {
                    const product = data?.products.find((p) => p.shoeId === row.shoeId);
                    const line = lineByInventoryId.get(row.inventoryId);
                    const size = sizeByInventoryId.get(row.inventoryId);
                    const label =
                      product?.label ?? (line ? `${line.modelName} ${line.color}` : "Product");
                    const sizeLabel = size?.size ?? line?.size;
                    const unitPrice = size?.price ?? line?.price;
                    const lineTotal =
                      unitPrice != null ? formatDA(unitPrice * row.quantity) : "";

                    const removeButton = (className: string) => (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove ${label}`}
                        className={`size-8 shrink-0 text-muted-foreground hover:text-destructive ${className}`}
                        onClick={() => removeItem(row.key)}
                      >
                        <X className="size-4" />
                      </Button>
                    );

                    return (
                      <div
                        key={row.key}
                        className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:gap-3"
                      >
                        <div className="flex min-w-0 flex-1 items-start justify-between gap-2">
                          <span className="min-w-0 break-words text-sm font-medium leading-snug">
                            {label}
                          </span>
                          {!isLineItemsLocked ? removeButton("-my-1 sm:hidden") : null}
                        </div>

                        {!isLineItemsLocked ? (
                          <div className="flex items-center gap-2 sm:gap-3">
                            <Select
                              value={row.inventoryId}
                              onValueChange={(inventoryId) =>
                                updateItem(row.key, { inventoryId })
                              }
                            >
                              <SelectTrigger
                                aria-label="Size"
                                className="min-w-0 flex-1 sm:w-32 sm:flex-none"
                              >
                                <SelectValue>
                                  {sizeLabel ? `Size ${sizeLabel}` : "Size"}
                                </SelectValue>
                              </SelectTrigger>
                              <SelectContent>
                                {product?.sizes.map((s) => (
                                  <SelectItem key={s.inventoryId} value={s.inventoryId}>
                                    Size {s.size} ({s.quantity} in stock)
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>

                            <Input
                              type="number"
                              inputMode="numeric"
                              aria-label="Quantity"
                              min={1}
                              max={20}
                              value={row.quantity}
                              onChange={(e) =>
                                updateItem(row.key, {
                                  quantity: Math.max(
                                    1,
                                    Math.floor(Number(e.target.value) || 1),
                                  ),
                                })
                              }
                              className="h-9 w-16 shrink-0 text-center"
                            />

                            <span className="w-24 shrink-0 text-right text-sm font-medium tabular-nums">
                              {lineTotal}
                            </span>

                            {removeButton("hidden sm:inline-flex")}
                          </div>
                        ) : (
                          <div className="flex items-center gap-4 text-sm text-muted-foreground sm:justify-end">
                            <span>Size {sizeLabel}</span>
                            <span>×{row.quantity}</span>
                            <span className="ms-auto font-medium tabular-nums text-foreground sm:ms-0 sm:w-24 sm:text-right">
                              {lineTotal}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {!isLineItemsLocked && data ? (
                  <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        role="combobox"
                        className="w-full justify-between"
                      >
                        <span className="flex items-center gap-2">
                          <Plus className="size-4" />
                          Add a product
                        </span>
                        <ChevronsUpDown className="size-4 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      align="start"
                      className="w-[var(--radix-popover-trigger-width)] p-0"
                    >
                      <Command>
                        <CommandInput placeholder="Search products..." className="h-9" />
                        <CommandList>
                          <CommandEmpty>No in-stock models match.</CommandEmpty>
                          <CommandGroup>
                            {data.products.map((p) => (
                              <CommandItem
                                key={p.shoeId}
                                value={p.label}
                                onSelect={() => {
                                  setPickerOpen(false);
                                  addItem(p);
                                }}
                              >
                                {p.label}
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                ) : null}
              </section>

              <section className="space-y-3">
                <h3 className="text-sm font-semibold">Customer</h3>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="edit-nom">Name *</Label>
                    <Input
                      id="edit-nom"
                      value={fields.nom_client}
                      onChange={(e) => patchFields({ nom_client: e.target.value })}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="edit-tel">Phone *</Label>
                    <Input
                      id="edit-tel"
                      type="tel"
                      inputMode="tel"
                      value={fields.telephone}
                      onChange={(e) => patchFields({ telephone: e.target.value })}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="edit-tel2">Secondary phone</Label>
                    <Input
                      id="edit-tel2"
                      type="tel"
                      inputMode="tel"
                      value={fields.telephone_2 ?? ""}
                      onChange={(e) =>
                        patchFields({ telephone_2: e.target.value || null })
                      }
                    />
                  </div>
                </div>
              </section>

              <section className="space-y-3">
                <h3 className="text-sm font-semibold">Delivery</h3>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-wilaya">Wilaya *</Label>
                    <Select
                      value={fields.code_wilaya}
                      onValueChange={(code) => {
                        patchFields({ code_wilaya: code, commune: "" });
                      }}
                    >
                      <SelectTrigger id="edit-wilaya" className="w-full">
                        <SelectValue placeholder="Select wilaya" />
                      </SelectTrigger>
                      <SelectContent className="max-h-60">
                        {wilayas.map((w) => (
                          <SelectItem key={w.wilayaId} value={String(w.wilayaId)}>
                            {w.wilayaId} - {w.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="edit-commune">Commune *</Label>
                    <Select
                      value={fields.commune}
                      onValueChange={(commune) => patchFields({ commune })}
                      disabled={!fields.code_wilaya}
                    >
                      <SelectTrigger id="edit-commune" className="w-full">
                        <SelectValue placeholder="Select commune" />
                      </SelectTrigger>
                      <SelectContent className="max-h-60">
                        {communeNames.map((c) => (
                          <SelectItem key={c} value={c}>
                            {c}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="edit-addr">Address *</Label>
                    <Input
                      id="edit-addr"
                      value={fields.adresse}
                      onChange={(e) => patchFields({ adresse: e.target.value })}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="edit-mode">Delivery mode</Label>
                    <Select
                      value={String(fields.stop_desk)}
                      onValueChange={(val) => patchFields({ stop_desk: Number(val) })}
                    >
                      <SelectTrigger id="edit-mode" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="0">Home delivery (À domicile)</SelectItem>
                        <SelectItem value="1">Stop desk (Bureau)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="edit-montant">Montant (DZD) *</Label>
                    <Input
                      id="edit-montant"
                      inputMode="numeric"
                      value={effectiveMontant}
                      onChange={(e) => {
                        setIsManualMontant(true);
                        setMontant(e.target.value);
                      }}
                    />
                    {!isLineItemsLocked ? (
                      isManualMontant ? (
                        <button
                          type="button"
                          onClick={() => {
                            setIsManualMontant(false);
                            setMontant(String(calculatedMontant));
                          }}
                          className="flex items-center gap-1 text-xs text-primary hover:underline"
                        >
                          <RefreshCw className="size-3" />
                          Use calculated ({formatDA(calculatedMontant)})
                        </button>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          Products + delivery fee ({formatDA(fee ?? 0)})
                        </p>
                      )
                    ) : null}
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="edit-remarque">Notes</Label>
                    <Textarea
                      id="edit-remarque"
                      rows={2}
                      value={fields.remarque ?? ""}
                      onChange={(e) =>
                        patchFields({ remarque: e.target.value || null })
                      }
                      placeholder="Optional delivery instructions..."
                    />
                  </div>
                </div>
              </section>
            </div>
          )}
        </div>

        <DialogFooter className="shrink-0 gap-2 border-t px-4 py-3 sm:px-6">
          <Button
            type="button"
            variant="outline"
            disabled={submitting}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={submitting || loading || !!loadError}
            onClick={handleSubmit}
          >
            {submitting ? "Saving..." : "Save changes"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
