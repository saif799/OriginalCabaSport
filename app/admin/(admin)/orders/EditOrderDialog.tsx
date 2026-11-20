"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertCircle, ChevronsUpDown, Info, RefreshCw, X } from "lucide-react";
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit Order {order.id}</DialogTitle>
          <DialogDescription>
            Update customer information, delivery details, and products while ready to ship.
          </DialogDescription>
        </DialogHeader>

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
          <div className="space-y-6 py-2">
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

            {/* Line items section */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Ordered Products</h3>
                <span className="text-xs text-muted-foreground">
                  Merchandise: {formatDA(merchandiseTotal)}
                </span>
              </div>

              <div className="space-y-2 rounded-lg border p-3 bg-muted/20">
                {items.map((row) => {
                  const product = data?.products.find((p) => p.shoeId === row.shoeId);
                  const size = sizeByInventoryId.get(row.inventoryId);
                  return (
                    <div
                      key={row.key}
                      className="flex flex-wrap items-center gap-2 border-b pb-2 last:border-0 last:pb-0"
                    >
                      <span className="min-w-[140px] flex-1 text-sm font-medium">
                        {product?.label ?? "Product"}
                      </span>

                      {!isLineItemsLocked ? (
                        <>
                          <Select
                            value={row.inventoryId}
                            onValueChange={(inventoryId) =>
                              setItems((prev) =>
                                prev.map((r) =>
                                  r.key === row.key ? { ...r, inventoryId } : r,
                                ),
                              )
                            }
                          >
                            <SelectTrigger className="w-32">
                              <SelectValue>{size?.size}</SelectValue>
                            </SelectTrigger>
                            <SelectContent>
                              {product?.sizes.map((s) => (
                                <SelectItem
                                  key={s.inventoryId}
                                  value={s.inventoryId}
                                >
                                  Size {s.size} ({s.quantity} in stock)
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>

                          <div className="flex items-center gap-1">
                            <Label className="text-xs text-muted-foreground">Qty:</Label>
                            <Input
                              type="number"
                              min={1}
                              max={20}
                              value={row.quantity}
                              onChange={(e) => {
                                const q = Math.max(
                                  1,
                                  Math.floor(Number(e.target.value) || 1),
                                );
                                setItems((prev) =>
                                  prev.map((r) =>
                                    r.key === row.key ? { ...r, quantity: q } : r,
                                  ),
                                );
                              }}
                              className="h-9 w-16"
                            />
                          </div>

                          <span className="w-24 text-right text-sm font-medium">
                            {size ? formatDA(size.price * row.quantity) : ""}
                          </span>

                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-8 w-8 p-0"
                            onClick={() => removeItem(row.key)}
                          >
                            <X className="h-4 w-4 text-muted-foreground hover:text-destructive" />
                          </Button>
                        </>
                      ) : (
                        <div className="flex items-center gap-4 text-sm text-muted-foreground">
                          <span>Size: {size?.size}</span>
                          <span>Qty: {row.quantity}</span>
                          <span>{size ? formatDA(size.price * row.quantity) : ""}</span>
                        </div>
                      )}
                    </div>
                  );
                })}

                {!isLineItemsLocked && data ? (
                  <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        role="combobox"
                        className="mt-2 w-full justify-between"
                      >
                        Add another shoe to this order
                        <ChevronsUpDown className="h-4 w-4 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      align="start"
                      className="w-[var(--radix-popover-trigger-width)] p-0"
                    >
                      <Command>
                        <CommandInput placeholder="Search shoes..." className="h-9" />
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
              </div>
            </section>

            {/* Customer Details */}
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="edit-nom">Customer Name *</Label>
                <Input
                  id="edit-nom"
                  value={fields.nom_client}
                  onChange={(e) => patchFields({ nom_client: e.target.value })}
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="edit-tel">Phone *</Label>
                <Input
                  id="edit-tel"
                  type="tel"
                  value={fields.telephone}
                  onChange={(e) => patchFields({ telephone: e.target.value })}
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="edit-tel2">Secondary Phone</Label>
                <Input
                  id="edit-tel2"
                  type="tel"
                  value={fields.telephone_2 ?? ""}
                  onChange={(e) =>
                    patchFields({ telephone_2: e.target.value || null })
                  }
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="edit-addr">Delivery Address *</Label>
                <Input
                  id="edit-addr"
                  value={fields.adresse}
                  onChange={(e) => patchFields({ adresse: e.target.value })}
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="edit-wilaya">Wilaya *</Label>
                <Select
                  value={fields.code_wilaya}
                  onValueChange={(code) => {
                    patchFields({ code_wilaya: code, commune: "" });
                  }}
                >
                  <SelectTrigger id="edit-wilaya">
                    <SelectValue placeholder="Select Wilaya" />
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

              <div className="space-y-1">
                <Label htmlFor="edit-commune">Commune *</Label>
                <Select
                  value={fields.commune}
                  onValueChange={(commune) => patchFields({ commune })}
                  disabled={!fields.code_wilaya}
                >
                  <SelectTrigger id="edit-commune">
                    <SelectValue placeholder="Select Commune" />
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

              <div className="space-y-1">
                <Label htmlFor="edit-mode">Delivery Mode</Label>
                <Select
                  value={String(fields.stop_desk)}
                  onValueChange={(val) => patchFields({ stop_desk: Number(val) })}
                >
                  <SelectTrigger id="edit-mode">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="0">Home Delivery (À domicile)</SelectItem>
                    <SelectItem value="1">Stop Desk (Bureau)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label htmlFor="edit-montant">Montant (DZD) *</Label>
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
                        <RefreshCw className="h-3 w-3" />
                        Auto-calc ({formatDA(calculatedMontant)})
                      </button>
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        Auto-calculated (fee: {formatDA(fee ?? 0)})
                      </span>
                    )
                  ) : null}
                </div>
                <Input
                  id="edit-montant"
                  value={effectiveMontant}
                  onChange={(e) => {
                    setIsManualMontant(true);
                    setMontant(e.target.value);
                  }}
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="edit-remarque">Remarks / Notes</Label>
                <Input
                  id="edit-remarque"
                  value={fields.remarque ?? ""}
                  onChange={(e) =>
                    patchFields({ remarque: e.target.value || null })
                  }
                  placeholder="Optional delivery instructions..."
                />
              </div>
            </section>
          </div>
        )}

        <DialogFooter className="gap-2">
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
            {submitting ? "Saving..." : "Save Changes"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
