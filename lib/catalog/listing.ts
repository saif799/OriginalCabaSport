// Website Visibility and the Listed rule (CONTEXT.md; issue #25). No db
// imports: the Add Stock form, the Products page and the Collection editor
// bundle this file, and the storefront reads in lib/storefront/products.ts
// decide with it too — one rule, so the admin's badges can never disagree
// with what the storefront shows.

import type { Kind } from "./kinds";

/** Whether the storefront offers a Model. Set on the Model alone. */
export const WEBSITE_VISIBILITIES = ["on-website", "store-only"] as const;
export type WebsiteVisibility = (typeof WEBSITE_VISIBILITIES)[number];

export const WEBSITE_VISIBILITY_LABELS: Record<WebsiteVisibility, string> = {
  "on-website": "On website",
  "store-only": "Store only",
};

export function parseWebsiteVisibility(raw: unknown): WebsiteVisibility | null {
  return WEBSITE_VISIBILITIES.includes(raw as WebsiteVisibility)
    ? (raw as WebsiteVisibility)
    : null;
}

/**
 * The Kind only pre-selects it — in the new-Model form, and again when the
 * owner picks another Kind in the Model editor; the owner can set it back
 * before saving.
 */
export const DEFAULT_WEBSITE_VISIBILITY: Record<Kind, WebsiteVisibility> = {
  shoes: "on-website",
  clothes: "store-only",
  accessories: "store-only",
};

/**
 * Why a Product is not Listed, the owner's switches first, then the reasons
 * that lift themselves once the thing is fixed. The order is the badge order.
 */
export const UNLISTED_REASONS = [
  "store-only",
  "archived",
  "unpriced",
  "out-of-stock",
  "no-photo",
] as const;
export type UnlistedReason = (typeof UNLISTED_REASONS)[number];

export const UNLISTED_REASON_LABELS: Record<UnlistedReason, string> = {
  "store-only": "Store only",
  archived: "Archived",
  unpriced: "Unpriced",
  "out-of-stock": "Out of stock",
  "no-photo": "No photo",
};

/** What decides whether a Product (one colour of a Model) is Listed. */
export type ListingFacts = {
  websiteVisibility: WebsiteVisibility;
  modelArchived: boolean;
  /** The colour's own Archived flag. */
  archived: boolean;
  priced: boolean;
  inStock: boolean;
  /** At least one photograph in its gallery. */
  photographed: boolean;
};

/**
 * Every reason the storefront does not offer this Product to browsing — empty
 * when it is Listed. Being unlisted removes discovery only: the Product's own
 * page keeps opening and taking orders, and nothing asks search engines to
 * forget it.
 */
export function unlistedReasons(facts: ListingFacts): UnlistedReason[] {
  const reasons: UnlistedReason[] = [];
  if (facts.websiteVisibility === "store-only") reasons.push("store-only");
  if (facts.archived || facts.modelArchived) reasons.push("archived");
  if (!facts.priced) reasons.push("unpriced");
  if (!facts.inStock) reasons.push("out-of-stock");
  if (!facts.photographed) reasons.push("no-photo");
  return reasons;
}

export function isListed(facts: ListingFacts): boolean {
  return unlistedReasons(facts).length === 0;
}

/**
 * A colour's `priced` and `inStock` facts from its sizes, each carrying its
 * resolved price (size → colour → model, ADR-0002).
 *
 * Priced is judged on the sizes a buyer could pick — the stocked ones — so a
 * sold-out size at 0 DA does not unprice the colour, while a stocked one does.
 * With none in stock it is judged on all of them, so an out-of-stock colour
 * still says whether a restock would show it; with no sizes at all, on the
 * colour's own price.
 */
export function pricedAndInStock(
  sizes: readonly { quantity: number; price: number }[],
  colourPrice: number,
): { priced: boolean; inStock: boolean } {
  const stocked = sizes.filter((size) => size.quantity > 0);
  const judged = stocked.length > 0 ? stocked : sizes;
  return {
    priced: judged.length > 0 ? judged.every((size) => size.price > 0) : colourPrice > 0,
    inStock: stocked.length > 0,
  };
}
