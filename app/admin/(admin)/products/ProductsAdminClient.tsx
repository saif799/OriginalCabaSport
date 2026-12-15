"use client";

import { formatDA } from "@/lib/format";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import AdminPage from "@/components/admin/AdminPage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  KindSelect,
  SizeScaleSelect,
  WebsiteVisibilityToggle,
} from "@/components/admin/KindScaleSelect";
import {
  Edit2,
  Save,
  X,
  ImageOff,
  CircleAlert,
  Archive,
  ArchiveRestore,
  ChevronDown,
  ChevronRight,
  Globe,
  Store,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  KINDS,
  KIND_LABELS,
  SIZE_SCALE_LABELS,
  type Kind,
  type SizeScale,
} from "@/lib/catalog/kinds";
import {
  DEFAULT_WEBSITE_VISIBILITY,
  UNLISTED_REASON_LABELS,
  WEBSITE_VISIBILITY_LABELS,
  type UnlistedReason,
  type WebsiteVisibility,
} from "@/lib/catalog/listing";
import { useDebouncedSearchParam, useUrlParams } from "@/lib/hooks/useUrlParams";
import ProductsFilterBar from "./ProductsFilterBar";
import {
  clearedFilters,
  colourBadges,
  countInScope,
  countVariants,
  filterModels,
  inKind,
  isFiltered,
  needsAttention,
  parseFilters,
  parseKindTab,
  serializeFilters,
  serializeKindTab,
  type ProductFilters,
} from "./params";
import type { ModelRow } from "./types";

// Per-viewer convenience only: a bare /admin/products reopens the last tab.
const KIND_TAB_KEY = "ocs:products-kind-tab";

export default function ProductsAdminClient({ models }: { models: ModelRow[] }) {
  const [modelList, setModelList] = useState(models);
  const [editingModelId, setEditingModelId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<{
    modelName: string;
    basePrice: string;
    compareAtPrice: string;
    cost: string;
    kind: Kind;
    sizeScale: SizeScale;
    websiteVisibility: WebsiteVisibility;
  }>({
    modelName: "",
    basePrice: "",
    compareAtPrice: "",
    cost: "",
    kind: "shoes",
    sizeScale: "shoe-eu",
    websiteVisibility: "on-website",
  });
  const [saving, setSaving] = useState(false);

  const router = useRouter();
  const searchParams = useSearchParams();
  const { setParams } = useUrlParams();
  const filters = useMemo(
    () => parseFilters(new URLSearchParams(searchParams.toString())),
    [searchParams],
  );
  const hasActiveFilters = isFiltered(filters);
  const kindTab = parseKindTab(searchParams.get("kind"));

  // Opens on Shoes the first time, then on whichever tab was last used. Only
  // on arrival at a bare URL: a link naming a tab always wins.
  useEffect(() => {
    if (searchParams.has("kind")) return;
    try {
      const remembered = parseKindTab(window.localStorage.getItem(KIND_TAB_KEY));
      if (remembered !== "shoes") setParams(serializeKindTab(remembered), "replace");
    } catch {
      // Blocked storage: the page simply opens on Shoes.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectKindTab = (kind: Kind) => {
    setEditingModelId(null);
    setParams(serializeKindTab(kind));
    try {
      window.localStorage.setItem(KIND_TAB_KEY, kind);
    } catch {
      // Remembering the tab is a convenience; switching still works.
    }
  };

  // `models` is a prop, and this component never unmounts, so seeding state
  // once would make router.refresh() a no-op after an archive elsewhere.
  useEffect(() => setModelList(models), [models]);

  const [search, setSearch] = useDebouncedSearchParam("q", filters.q);

  const applyFilters = (patch: Partial<ProductFilters>) => {
    if ("q" in patch) setSearch(patch.q ?? "");
    setParams(serializeFilters(patch));
  };

  const clearFilters = () => {
    setSearch("");
    setParams(clearedFilters());
  };

  /**
   * The banners count every live variant regardless of stock, so the click has
   * to reset stock as well — otherwise the banner says 8 and the list shows 3.
   */
  const applyBanner = (patch: Partial<ProductFilters>) =>
    applyFilters({ ...patch, stock: "all", archived: "active", website: "all", q: "" });

  // Every count and list below is of the open tab's Kind only — never a mix.
  const tabModels = useMemo(() => inKind(modelList, kindTab), [modelList, kindTab]);
  const attention = useMemo(() => needsAttention(tabModels), [tabModels]);
  const unpricedCount = attention.unpriced;
  const unphotographedCount = attention.unphotographed;

  const visibleModels = useMemo(
    () => filterModels(tabModels, filters),
    [tabModels, filters],
  );
  const visibleCount = countVariants(visibleModels);
  // The denominator is everything the current scope admits, so "12 of 84"
  // always compares like with like.
  const totalCount = useMemo(() => countInScope(tabModels, filters), [tabModels, filters]);

  // Cards are collapsed until something is filtered, when every match opens.
  // A manual toggle overrides that, and the overrides reset when the
  // filtered/unfiltered state flips so the two never disagree for long.
  const [expandOverrides, setExpandOverrides] = useState<Record<string, boolean>>({});
  useEffect(() => setExpandOverrides({}), [hasActiveFilters]);
  const isExpanded = (modelId: string) => expandOverrides[modelId] ?? hasActiveFilters;
  const toggleExpanded = (modelId: string) =>
    setExpandOverrides((prev) => ({
      ...prev,
      [modelId]: !(prev[modelId] ?? hasActiveFilters),
    }));

  const startEdit = (model: ModelRow) => {
    setEditingModelId(model.modelId);
    setEditForm({
      modelName: model.modelName,
      basePrice: String(model.basePrice),
      compareAtPrice: model.compareAtPrice != null ? String(model.compareAtPrice) : "",
      cost: model.cost != null ? String(model.cost) : "",
      kind: model.kind,
      sizeScale: model.sizeScale,
      websiteVisibility: model.websiteVisibility,
    });
  };

  /**
   * The Size Scale can change only while no size of the Model holds a piece
   * (ADR-0012) — counted over every colour, archived ones and those the
   * filters hide included. The route enforces it; this only says so up front.
   */
  const hasStock = (modelId: string) =>
    modelList
      .find((m) => m.modelId === modelId)
      ?.variants.some((v) => v.totalStock > 0) ?? false;

  const cancelEdit = () => setEditingModelId(null);

  const saveEdit = async (modelId: string) => {
    setSaving(true);
    try {
      const modelName = editForm.modelName.trim();
      if (!modelName) {
        toast.error("Model name cannot be empty");
        return;
      }
      const basePrice = Number(editForm.basePrice) || 0;
      const compareAtPrice = editForm.compareAtPrice ? Number(editForm.compareAtPrice) : null;
      const cost = editForm.cost.trim() ? Number(editForm.cost) : null;
      const before = modelList.find((m) => m.modelId === modelId);
      // Sent only when changed, so a rename never trips a Kind or scale rule.
      const kind = editForm.kind !== before?.kind ? editForm.kind : undefined;
      const sizeScale =
        editForm.sizeScale !== before?.sizeScale ? editForm.sizeScale : undefined;
      // Whatever the form shows — re-flipped by a Kind change or set back by
      // the owner — is what saving applies.
      const websiteVisibility =
        editForm.websiteVisibility !== before?.websiteVisibility
          ? editForm.websiteVisibility
          : undefined;

      const res = await fetch(`/api/admin/models/${modelId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          modelName,
          basePrice,
          compareAtPrice,
          cost,
          kind,
          sizeScale,
          websiteVisibility,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err?.error || "Failed to save model");
        return;
      }

      const priceChanged = basePrice !== before?.basePrice;
      setModelList((prev) =>
        prev.map((m) =>
          m.modelId === modelId
            ? {
                ...m,
                modelName,
                basePrice,
                compareAtPrice,
                cost,
                kind: kind ?? m.kind,
                sizeScale: sizeScale ?? m.sizeScale,
                websiteVisibility: websiteVisibility ?? m.websiteVisibility,
                // Only a new base price moves a colour's price. The optimistic
                // hasPrice ignores size overrides, so the refresh below swaps
                // in the server's (priced the storefront's way).
                variants: m.variants.map((v) => ({
                  ...v,
                  effectiveCost: v.cost ?? cost,
                  ...(priceChanged && {
                    effectivePrice: v.priceOverride ?? basePrice,
                    hasPrice: (v.priceOverride ?? basePrice) > 0,
                  }),
                })),
              }
            : m,
        ),
      );
      // A new Kind moves the Model to another tab, out of sight: say where.
      toast.success(kind ? `Model saved — now under ${KIND_LABELS[kind]}` : "Model saved");
      setEditingModelId(null);
      if (priceChanged) router.refresh();
    } finally {
      setSaving(false);
    }
  };

  /** Flips one Model flag on the server, then here. False when it failed. */
  const patchModel = async (
    modelId: string,
    patch: Pick<ModelRow, "archived"> | Pick<ModelRow, "websiteVisibility">,
  ): Promise<boolean> => {
    const res = await fetch(`/api/admin/models/${modelId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      toast.error(err?.error || "Failed to update model");
      return false;
    }
    setModelList((prev) =>
      prev.map((m) => (m.modelId === modelId ? { ...m, ...patch } : m)),
    );
    return true;
  };

  const setModelArchived = async (modelId: string, archived: boolean) => {
    if (!(await patchModel(modelId, { archived }))) return;
    toast.success(archived ? "Model archived" : "Model restored");
    router.refresh();
  };

  /** One Model at a time, by design — bulk select was declined (#25). */
  const setModelVisibility = async (modelId: string, websiteVisibility: WebsiteVisibility) => {
    if (!(await patchModel(modelId, { websiteVisibility }))) return;
    toast.success(VISIBILITY_COPY[websiteVisibility].saved);
  };

  const setVariantArchived = async (shoeId: string, archived: boolean) => {
    const res = await fetch(`/api/admin/products/${shoeId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ archived }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      toast.error(err?.error || "Failed to update product");
      return;
    }
    setModelList((prev) =>
      prev.map((m) => ({
        ...m,
        variants: m.variants.map((v) => (v.shoeId === shoeId ? { ...v, archived } : v)),
      })),
    );
    toast.success(archived ? "Product archived" : "Product restored");
    router.refresh();
  };

  const archivedCount =
    tabModels.filter((m) => m.archived).length +
    tabModels.reduce((sum, m) => sum + m.variants.filter((v) => v.archived).length, 0);

  return (
    <AdminPage
      title="Products & Pricing"
      description={
        <>
          Prices resolve model → colour override → size override. Set a model&apos;s price to
          price every colour that doesn&apos;t have its own override.
        </>
      }
    >
      <div className="space-y-6">
        <div
          role="tablist"
          aria-label="Kind"
          className="bg-muted inline-flex rounded-lg p-1"
        >
          {KINDS.map((kind) => (
            <button
              key={kind}
              type="button"
              role="tab"
              aria-selected={kindTab === kind}
              onClick={() => selectKindTab(kind)}
              className={cn(
                "text-muted-foreground rounded-md px-4 py-1.5 text-sm font-medium transition-colors",
                kindTab === kind
                  ? "bg-background text-foreground shadow-sm"
                  : "hover:text-foreground",
              )}
            >
              {KIND_LABELS[kind]}
            </button>
          ))}
        </div>

        {(unpricedCount > 0 || unphotographedCount > 0) && (
          <div className="flex flex-wrap gap-3">
            {unpricedCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  applyBanner({ price: filters.price === "unpriced" ? "all" : "unpriced" })
                }
                className={cn(
                  "flex items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-600 transition-colors hover:bg-amber-500/20",
                  filters.price === "unpriced" && "ring-2 ring-amber-500/50",
                )}
              >
                <CircleAlert className="h-4 w-4 shrink-0" />
                {unpricedCount} product{unpricedCount === 1 ? "" : "s"} have no price — hidden from
                the storefront.
              </button>
            )}
            {unphotographedCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  applyBanner({ images: filters.images === "without" ? "all" : "without" })
                }
                className={cn(
                  "border-border bg-muted text-muted-foreground hover:bg-accent flex items-center gap-2 rounded-md border px-3 py-2 text-sm transition-colors",
                  filters.images === "without" && "ring-ring/50 ring-2",
                )}
              >
                <ImageOff className="h-4 w-4 shrink-0" />
                {unphotographedCount} product{unphotographedCount === 1 ? "" : "s"} have no images.
              </button>
            )}
          </div>
        )}

        <ProductsFilterBar
          search={search}
          onSearchChange={setSearch}
          filters={filters}
          onChange={applyFilters}
          onClear={clearFilters}
          showClear={hasActiveFilters}
          resultLabel={`${visibleCount} of ${totalCount} products`}
          archivedCount={archivedCount}
        />

        <div className="space-y-4">
          {visibleModels.length === 0 &&
            (tabModels.length === 0 ? (
              <div className="text-muted-foreground rounded-lg border border-dashed px-4 py-10 text-center text-sm">
                No {KIND_LABELS[kindTab].toLowerCase()} yet. Create a Model of this Kind in{" "}
                <Link href="/admin/add-shoes" className="underline underline-offset-4">
                  Add Stock
                </Link>
                .
              </div>
            ) : (
              <div className="text-muted-foreground rounded-lg border border-dashed px-4 py-10 text-center text-sm">
                No products match these filters.
                <Button size="sm" variant="ghost" className="ml-2 h-7" onClick={clearFilters}>
                  Clear filters
                </Button>
              </div>
            ))}
          {visibleModels.map((model) => {
            const isEditing = editingModelId === model.modelId;
            // Already scoped and filtered by filterModels — the summary below
            // counts these, so it can never contradict the rows it heads.
            const variants = model.variants;
            const expanded = isExpanded(model.modelId);
            const unpriced = variants.filter((v) => !v.hasPrice).length;
            const unphotographed = variants.filter((v) => v.imageCount === 0).length;
            return (
              <div
                key={model.modelId}
                className={cn("rounded-lg border", model.archived && "opacity-60")}
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-muted/40 px-4 py-3">
                  {isEditing ? (
                    <Input
                      value={editForm.modelName}
                      onChange={(e) => setEditForm({ ...editForm, modelName: e.target.value })}
                      className="h-8 w-56 font-semibold"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => toggleExpanded(model.modelId)}
                      aria-expanded={expanded}
                      className="flex flex-1 items-center gap-2 text-left font-semibold"
                    >
                      {expanded ? (
                        <ChevronDown className="text-muted-foreground h-4 w-4 shrink-0" />
                      ) : (
                        <ChevronRight className="text-muted-foreground h-4 w-4 shrink-0" />
                      )}
                      {model.modelName}
                      {/* The Model's own reasons, once here rather than on
                          every colour beneath it. */}
                      {model.websiteVisibility === "store-only" && (
                        <ReasonBadge reason="store-only" />
                      )}
                      {model.archived && <ReasonBadge reason="archived" />}
                      {/* Only while collapsed: expanded, it would just restate
                          the rows immediately beneath it. */}
                      {!expanded && (
                        <span className="text-muted-foreground flex items-center gap-2 text-xs font-normal">
                          {variants.length} colour{variants.length === 1 ? "" : "s"}
                          {" · "}
                          {SIZE_SCALE_LABELS[model.sizeScale]}
                          {unpriced > 0 && (
                            <Badge
                              variant="outline"
                              className="border-amber-500/40 text-amber-600"
                            >
                              {unpriced} unpriced
                            </Badge>
                          )}
                          {unphotographed > 0 && (
                            <Badge variant="outline" className="text-muted-foreground">
                              {unphotographed} no photo
                            </Badge>
                          )}
                        </span>
                      )}
                    </button>
                  )}

                  {isEditing ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-muted-foreground">Kind</span>
                        <KindSelect
                          value={editForm.kind}
                          onChange={(kind) =>
                            // A new Kind visibly re-flips the website switch
                            // to that Kind's default; the owner can set it
                            // back before saving (#25).
                            setEditForm({
                              ...editForm,
                              kind,
                              websiteVisibility:
                                kind === editForm.kind
                                  ? editForm.websiteVisibility
                                  : DEFAULT_WEBSITE_VISIBILITY[kind],
                            })
                          }
                          size="sm"
                          className="h-8 w-32"
                        />
                      </div>
                      <WebsiteVisibilityToggle
                        value={editForm.websiteVisibility}
                        onChange={(websiteVisibility) =>
                          setEditForm({ ...editForm, websiteVisibility })
                        }
                        className="h-8"
                      />
                      <div
                        className="flex items-center gap-1"
                        title={
                          hasStock(model.modelId)
                            ? "Correct this model's stock to zero before changing its Size Scale"
                            : undefined
                        }
                      >
                        <span className="text-xs text-muted-foreground">Sizes</span>
                        <SizeScaleSelect
                          value={editForm.sizeScale}
                          onChange={(sizeScale) => setEditForm({ ...editForm, sizeScale })}
                          disabled={hasStock(model.modelId)}
                          size="sm"
                          className="h-8 w-40"
                        />
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-muted-foreground">Prix</span>
                        <Input
                          type="number"
                          min={0}
                          value={editForm.basePrice}
                          onChange={(e) => setEditForm({ ...editForm, basePrice: e.target.value })}
                          className="h-8 w-24"
                        />
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-muted-foreground">Compare-at</span>
                        <Input
                          type="number"
                          min={0}
                          placeholder="—"
                          value={editForm.compareAtPrice}
                          onChange={(e) =>
                            setEditForm({ ...editForm, compareAtPrice: e.target.value })
                          }
                          className="h-8 w-24"
                        />
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-muted-foreground">Cost</span>
                        <Input
                          type="number"
                          min={1}
                          placeholder="—"
                          value={editForm.cost}
                          onChange={(e) => setEditForm({ ...editForm, cost: e.target.value })}
                          className="h-8 w-24"
                        />
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 w-8 p-0 text-green-500 hover:text-green-400"
                        onClick={() => saveEdit(model.modelId)}
                        disabled={saving}
                      >
                        <Save className="h-4 w-4" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 w-8 p-0 text-muted-foreground"
                        onClick={cancelEdit}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-3">
                      <span className="text-sm">
                        {model.basePrice} DA
                        {model.compareAtPrice != null && (
                          <span className="ml-2 text-xs text-muted-foreground line-through">
                            {model.compareAtPrice} DA
                          </span>
                        )}
                      </span>
                      {model.cost != null && (
                        <span className="text-xs text-muted-foreground">
                          Cost {formatDA(model.cost)}
                        </span>
                      )}
                      <VisibilityButton
                        value={model.websiteVisibility}
                        onChange={(next) => setModelVisibility(model.modelId, next)}
                      />
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                        onClick={() => startEdit(model)}
                        title="Rename / edit Kind, website, sizes and price"
                      >
                        <Edit2 className="h-4 w-4" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                        onClick={() => setModelArchived(model.modelId, !model.archived)}
                        title={model.archived ? "Restore model" : "Archive model"}
                      >
                        {model.archived ? (
                          <ArchiveRestore className="h-4 w-4" />
                        ) : (
                          <Archive className="h-4 w-4" />
                        )}
                      </Button>
                    </div>
                  )}
                </div>

                <div className={cn("divide-y", !expanded && "hidden")}>
                  {variants.length === 0 ? (
                    <div className="px-4 py-3 text-sm text-muted-foreground">
                      No colour variants yet.
                    </div>
                  ) : (
                    variants.map((v) => (
                      <div
                        key={v.shoeId}
                        className={cn(
                          "flex flex-wrap items-center gap-3 px-4 py-3 text-sm hover:bg-accent/50",
                          v.archived && "opacity-60",
                        )}
                      >
                        <Link
                          href={`/admin/products/${v.shoeId}/edit`}
                          className="flex flex-1 flex-wrap items-center gap-3"
                        >
                          <span className="min-w-[100px] font-medium">{v.color}</span>
                          <span
                            className={cn(
                              "min-w-[90px]",
                              !v.hasPrice && "text-amber-600 font-medium",
                            )}
                          >
                            {v.effectivePrice} DA
                            {v.priceOverride != null && (
                              <span className="ml-1 text-xs text-muted-foreground">(override)</span>
                            )}
                          </span>
                          <span className="min-w-[90px] text-muted-foreground">
                            {v.effectiveCost != null ? `Cost ${formatDA(v.effectiveCost)}` : "no cost"}
                          </span>
                          <span className="text-muted-foreground">Stock: {v.totalStock}</span>
                          <span className="text-muted-foreground">
                            {v.imageCount} image{v.imageCount === 1 ? "" : "s"}
                          </span>
                          {/* Why this colour is not on the website, by the
                              storefront's own rule; nothing when it is. */}
                          <div className="ml-auto flex flex-wrap gap-2">
                            {colourBadges(model, v).map((reason) => (
                              <ReasonBadge key={reason} reason={reason} />
                            ))}
                          </div>
                        </Link>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 w-8 shrink-0 p-0 text-muted-foreground hover:text-foreground"
                          onClick={() => setVariantArchived(v.shoeId, !v.archived)}
                          title={v.archived ? "Restore product" : "Archive product"}
                        >
                          {v.archived ? (
                            <ArchiveRestore className="h-4 w-4" />
                          ) : (
                            <Archive className="h-4 w-4" />
                          )}
                        </Button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </AdminPage>
  );
}

/** Unpriced is the one to fix first, so it keeps the amber the old badge had. */
function ReasonBadge({ reason }: { reason: UnlistedReason }) {
  return (
    <Badge
      variant="outline"
      className={
        reason === "unpriced"
          ? "border-amber-500/40 text-amber-600"
          : "text-muted-foreground"
      }
    >
      {UNLISTED_REASON_LABELS[reason]}
    </Badge>
  );
}

/** Everything the per-Model switch shows and does, per state. */
const VISIBILITY_COPY: Record<
  WebsiteVisibility,
  { Icon: typeof Globe; title: string; saved: string; flipTo: WebsiteVisibility; muted: boolean }
> = {
  "on-website": {
    Icon: Globe,
    title: "On website — click to keep it in the shop only",
    saved: "On website — its colours show once priced, in stock and photographed",
    flipTo: "store-only",
    muted: false,
  },
  "store-only": {
    Icon: Store,
    title: "Store only — click to put it on the website",
    saved: "Store only — off the website, still sold in the shop",
    flipTo: "on-website",
    muted: true,
  },
};

/**
 * The per-Model On website / Store only switch, shown as the state it is in;
 * one click flips it. Never derived from the Kind outside the edit form.
 */
function VisibilityButton({
  value,
  onChange,
}: {
  value: WebsiteVisibility;
  onChange: (next: WebsiteVisibility) => void;
}) {
  const { Icon, title, flipTo, muted } = VISIBILITY_COPY[value];
  return (
    <Button
      size="sm"
      variant="outline"
      className={cn("h-8 gap-1.5 px-2 text-xs", muted && "text-muted-foreground")}
      onClick={() => onChange(flipTo)}
      title={title}
    >
      <Icon className="h-3.5 w-3.5" />
      {WEBSITE_VISIBILITY_LABELS[value]}
    </Button>
  );
}
