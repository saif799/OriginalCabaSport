/**
 * Unified storefront tracking layer.
 * Dispatches standard ecommerce events to both Meta Pixel and Google Analytics 4.
 */

import {
  CURRENCY,
  initWithPhone,
  track as trackMeta,
  type PixelContent,
} from "@/lib/storefront/pixel";
import { compareSizes } from "@/lib/catalog/kinds";
import { bareSize } from "@/lib/storefront/catalogs";
import { trackGtag } from "@/lib/storefront/gtag";

export { CURRENCY, initWithPhone, type PixelContent };

/**
 * Route change pageview tracking.
 */
export function trackPageView(pathname: string): void {
  trackMeta("PageView");
  trackGtag("page_view", {
    page_path: pathname,
  });
}

/**
 * Product detail view: Meta ViewContent + GA4 view_item.
 */
export function trackViewItem({
  shoeId,
  contentName,
  value,
}: {
  shoeId: string;
  contentName: string;
  value: number;
}): void {
  trackMeta("ViewContent", {
    content_ids: [shoeId],
    content_type: "product",
    content_name: contentName,
    value,
    currency: CURRENCY,
  });

  trackGtag("view_item", {
    currency: CURRENCY,
    value,
    items: [
      {
        item_id: shoeId,
        item_name: contentName,
        price: value,
        quantity: 1,
      },
    ],
  });
}

/**
 * Order form submit intent: Meta InitiateCheckout + GA4 begin_checkout.
 */
export function trackBeginCheckout({
  shoeId,
  contentName,
  size,
  value,
}: {
  shoeId: string;
  contentName?: string;
  size?: string;
  value: number;
}): void {
  trackMeta("InitiateCheckout", {
    content_ids: [shoeId],
    content_type: "product",
    contents: [{ id: shoeId, quantity: 1, item_price: value }],
    value,
    currency: CURRENCY,
    num_items: 1,
  });

  const item: Record<string, unknown> = {
    item_id: shoeId,
    price: value,
    quantity: 1,
  };
  if (contentName) item.item_name = contentName;
  if (size) item.item_variant = size;

  trackGtag("begin_checkout", {
    currency: CURRENCY,
    value,
    items: [item],
  });
}

/**
 * Completed order confirmation: Meta Purchase + GA4 purchase.
 */
export function trackPurchase({
  eventId,
  value,
  contentIds,
  contents,
}: {
  eventId: string;
  value: number;
  contentIds: string[];
  contents: PixelContent[];
}): void {
  trackMeta(
    "Purchase",
    {
      value,
      currency: CURRENCY,
      content_type: "product",
      content_ids: contentIds,
      contents,
      num_items: contents.reduce((sum, c) => sum + c.quantity, 0),
    },
    eventId,
  );

  trackGtag("purchase", {
    transaction_id: eventId,
    value,
    currency: CURRENCY,
    items: contents.map((c) => ({
      item_id: c.id,
      price: c.item_price,
      quantity: c.quantity,
    })),
  });
}

/**
 * Mobile "Filtres" drawer opened. The desktop rail is always on screen, so it
 * has no open to count.
 */
export function trackFilterButtonClick(): void {
  trackGtag("filter_button_click", {
    page_path: typeof window !== "undefined" ? window.location.pathname : "",
  });
}

export type FilterType = "size" | "model" | "price";
/** Which control changed the filters: the catalog's quick size bar, or the
 *  full filter panel (desktop rail and mobile drawer share one). */
export type FilterSource = "quick_bar" | "filters";

type FilterState = {
  models: string[];
  /** Size Filter tokens (see `sizeToken`). */
  sizes: string[];
  minPrice?: string | null;
  maxPrice?: string | null;
};

/**
 * The filter types that changed between two states and are still set after,
 * each with its whole current selection as one string — so `filter_value`
 * has the same shape whichever control produced it. Clearing a filter is not
 * an apply and yields nothing.
 */
export function changedFilters(
  prev: FilterState,
  next: FilterState,
): { filterType: FilterType; value: string }[] {
  // Reported without their Size Scale: the events carry no Kind (ADR-0013).
  const sizes = (f: FilterState) => f.sizes.map(bareSize).sort(compareSizes).join(",");
  const models = (f: FilterState) => [...f.models].sort().join(",");
  const price = (f: FilterState) =>
    f.minPrice || f.maxPrice ? `${f.minPrice || 0}-${f.maxPrice || "max"}` : "";

  const out: { filterType: FilterType; value: string }[] = [];
  for (const [filterType, read] of [
    ["size", sizes],
    ["model", models],
    ["price", price],
  ] as const) {
    const value = read(next);
    if (value && value !== read(prev)) out.push({ filterType, value });
  }
  return out;
}

/**
 * Filter applied: one event per filter type that changed.
 */
export function trackFilterApply(params: {
  filterType: FilterType;
  value: string;
  resultCount: number;
  source: FilterSource;
}): void {
  trackGtag("filter_apply", {
    filter_type: params.filterType,
    filter_value: params.value,
    result_count: params.resultCount,
    filter_source: params.source,
  });
}
