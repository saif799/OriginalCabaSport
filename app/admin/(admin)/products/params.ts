/**
 * The URL contract for /admin/products, shared by the filter bar that writes it
 * and the list that reads it. Mirrors orders/params.ts, including its rule that
 * defaults are never written to the URL — a bare /admin/products is canonical.
 *
 *   ?q=<text>  ?price=priced|unpriced  ?images=with|without
 *   ?stock=all|out      (absent => "in", the default)
 *   ?archived=1         (absent => the active scope)
 *   ?website=on|off     (absent => either; off = not Listed, for any reason)
 *   ?kind=clothes|accessories   (absent => the Shoes tab)
 */

import { parseKind, type Kind } from "@/lib/catalog/kinds";
import { unlistedReasons, type UnlistedReason } from "@/lib/catalog/listing";
import type { ModelRow, VariantRow } from "./types";

/** Three-state controls. "all" is the default for price and images. */
export type PriceFilter = "all" | "priced" | "unpriced";
export type ImagesFilter = "all" | "with" | "without";

/**
 * Stock defaults to "in" — the page is a working list, not an archive. This is
 * Physical Quantity (the sum over `shoeInventory.quantity`), not Store-Held
 * Stock: what is sellable, not what is on the owner's shelf. See CONTEXT.md.
 */
export type StockFilter = "all" | "in" | "out";

/**
 * A two-state scope applied *before* the other three, not a fourth filter:
 * "active" hides archived models entirely and archived variants of live models,
 * "archived" shows archived models with all their variants plus live models'
 * archived variants.
 */
export type ArchivedScope = "active" | "archived";

/**
 * Listed (CONTEXT.md) or not, by the storefront's own rule — the owner's
 * "Website filter". ANDed with price, images and stock like any filter; the
 * filter bar widens stock to any when "off" is picked, since sold out is a
 * reason too. "off" alone also reaches past the Active scope to archived rows
 * (see `filterModels`): it lists everything not Listed, for any reason.
 */
export type WebsiteFilter = "all" | "on" | "off";

export type ProductFilters = {
  q: string;
  price: PriceFilter;
  images: ImagesFilter;
  stock: StockFilter;
  archived: ArchivedScope;
  website: WebsiteFilter;
};

export const DEFAULT_FILTERS: ProductFilters = {
  q: "",
  price: "all",
  images: "all",
  stock: "in",
  archived: "active",
  website: "all",
};

export function parsePrice(raw: string | null | undefined): PriceFilter {
  return raw === "priced" || raw === "unpriced" ? raw : "all";
}

export function parseImages(raw: string | null | undefined): ImagesFilter {
  return raw === "with" || raw === "without" ? raw : "all";
}

export function parseStock(raw: string | null | undefined): StockFilter {
  return raw === "all" || raw === "out" ? raw : "in";
}

export function parseArchived(raw: string | null | undefined): ArchivedScope {
  return raw === "1" ? "archived" : "active";
}

export function parseWebsite(raw: string | null | undefined): WebsiteFilter {
  return raw === "on" || raw === "off" ? raw : "all";
}

export function parseFilters(params: URLSearchParams): ProductFilters {
  return {
    q: params.get("q") ?? "",
    price: parsePrice(params.get("price")),
    images: parseImages(params.get("images")),
    stock: parseStock(params.get("stock")),
    archived: parseArchived(params.get("archived")),
    website: parseWebsite(params.get("website")),
  };
}

/** Every param this page owns — the set `clearFilters` has to wipe. */
export const FILTER_KEYS = ["q", "price", "images", "stock", "archived", "website"] as const;

/**
 * The write half of the contract, kept next to the parsers so the encoding and
 * the "defaults are never written to the URL" rule live in one file. Returns
 * the `null`-means-delete shape `useUrlParams().setParams` takes, and only for
 * the keys the patch actually mentions.
 */
export function serializeFilters(
  patch: Partial<ProductFilters>,
): Record<string, string | null> {
  const updates: Record<string, string | null> = {};
  for (const key of FILTER_KEYS) {
    if (!(key in patch)) continue;
    const value = patch[key];
    updates[key] =
      key === "archived"
        ? value === "archived"
          ? "1"
          : null
        : value === DEFAULT_FILTERS[key] || !value
          ? null
          : value;
  }
  return updates;
}

/** Wipes every param this page owns, restoring the canonical bare URL. */
export function clearedFilters(): Record<string, null> {
  return Object.fromEntries(FILTER_KEYS.map((key) => [key, null]));
}

/**
 * Drives both the auto-expand of model cards and the "Clear filters" button, so
 * it has to be the one definition of "the user has narrowed this list".
 */
export function isFiltered(filters: ProductFilters): boolean {
  return (
    filters.q.trim() !== "" ||
    filters.price !== DEFAULT_FILTERS.price ||
    filters.images !== DEFAULT_FILTERS.images ||
    filters.stock !== DEFAULT_FILTERS.stock ||
    filters.archived !== DEFAULT_FILTERS.archived ||
    filters.website !== DEFAULT_FILTERS.website
  );
}

/**
 * Why a colour row's Product is not Listed — empty when it is. The storefront
 * reads with this same rule (lib/catalog/listing.ts), from the same facts.
 */
export function rowUnlistedReasons(model: ModelRow, variant: VariantRow): UnlistedReason[] {
  return unlistedReasons({
    websiteVisibility: model.websiteVisibility,
    modelArchived: model.archived,
    archived: variant.archived,
    priced: variant.hasPrice,
    inStock: variant.totalStock > 0,
    photographed: variant.imageCount > 0,
  });
}

/**
 * The reason badges a colour row wears: its own. The Model's — Store only, an
 * archived Model — are badged once on the Model's header, not on every colour.
 */
export function colourBadges(model: ModelRow, variant: VariantRow): UnlistedReason[] {
  return rowUnlistedReasons(model, variant).filter((reason) => {
    if (reason === "store-only") return false;
    // "archived" is the colour's own only when the colour itself is archived.
    if (reason === "archived") return variant.archived;
    return true;
  });
}

/**
 * Applies the whole contract in one pass: archived scope first, then the model
 * name search, then price/images/stock ANDed over the surviving variants. A
 * model survives if at least one of its variants does, so filtering to
 * "unpriced" yields exactly the fix-list.
 *
 * Client-side on purpose — the page already loads every row (73 models / ~350
 * variants), so there is nothing to gain from a round trip.
 */
export function filterModels(models: ModelRow[], filters: ProductFilters): ModelRow[] {
  const needle = filters.q.trim().toLowerCase();

  const out: ModelRow[] = [];
  const everyRow = reachesPastActiveScope(filters);

  for (const model of models) {
    // Archived rows are retired on purpose — they should stop nagging, so the
    // scope is applied before anything else.
    if (filters.archived === "active" && model.archived && !everyRow) continue;
    const inScope = everyRow
      ? model.variants
      : filters.archived === "active"
        ? model.variants.filter((v) => !v.archived)
        : // An archived model is shown whole; a live one contributes only the
          // variants that were archived individually.
          model.archived
          ? model.variants
          : model.variants.filter((v) => v.archived);

    if (needle && !model.modelName.toLowerCase().includes(needle)) continue;

    const variants = inScope.filter((v) => {
      if (filters.price === "priced" && !v.hasPrice) return false;
      if (filters.price === "unpriced" && v.hasPrice) return false;
      if (filters.images === "with" && v.imageCount === 0) return false;
      if (filters.images === "without" && v.imageCount > 0) return false;
      if (filters.stock === "in" && v.totalStock <= 0) return false;
      if (filters.stock === "out" && v.totalStock > 0) return false;
      if (filters.website !== "all") {
        const listed = rowUnlistedReasons(model, v).length === 0;
        if (listed !== (filters.website === "on")) return false;
      }
      return true;
    });

    if (variants.length === 0) continue;
    out.push({ ...model, variants });
  }
  return out;
}

/**
 * "Not listed" asks for every reason, Archived included (#25), so from the
 * Active scope it is the one filter that also admits archived rows; the
 * Archived scope still narrows it to archived rows only.
 */
function reachesPastActiveScope(filters: ProductFilters): boolean {
  return filters.archived === "active" && filters.website === "off";
}

/** The row count both the "N of M" label and its denominator are built from. */
export function countVariants(models: ModelRow[]): number {
  return models.reduce((sum, m) => sum + m.variants.length, 0);
}

/**
 * The "M" of "N of M": every row the current scope admits, whatever the other
 * filters say, so the label always compares like with like.
 */
export function countInScope(models: ModelRow[], filters: ProductFilters): number {
  if (reachesPastActiveScope(filters)) return countVariants(models);
  return countVariants(
    filterModels(models, { ...DEFAULT_FILTERS, stock: "all", archived: filters.archived }),
  );
}

/**
 * The Kind tabs (Shoes / Clothes / Accessories — no mixed "All"). A scope
 * applied before everything else, like `archived`, but not one of the
 * filters: "Clear filters" keeps the tab, and a tab alone is not "filtered".
 * The page opens on Shoes; the last tab is remembered by the client.
 */
export function parseKindTab(raw: string | null | undefined): Kind {
  return parseKind(raw) ?? "shoes";
}

export function serializeKindTab(kind: Kind): { kind: string | null } {
  return { kind: kind === "shoes" ? null : kind };
}

export function inKind(models: ModelRow[], kind: Kind): ModelRow[] {
  return models.filter((m) => m.kind === kind);
}

/**
 * What the banners count: live variants of live models with no price, and with
 * no photograph — whatever their stock. Archived rows are retired on purpose
 * and stop nagging.
 */
export function needsAttention(models: ModelRow[]): {
  unpriced: number;
  unphotographed: number;
} {
  let unpriced = 0;
  let unphotographed = 0;
  for (const model of models) {
    if (model.archived) continue;
    for (const v of model.variants) {
      if (v.archived) continue;
      if (!v.hasPrice) unpriced++;
      if (v.imageCount === 0) unphotographed++;
    }
  }
  return { unpriced, unphotographed };
}
