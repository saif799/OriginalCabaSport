import type { Kind, SizeScale } from "@/lib/catalog/kinds";
import type { WebsiteVisibility } from "@/lib/catalog/listing";

/**
 * The shape the server component hands the client list. Lives apart from the
 * client component so the pure filter logic in params.ts can name it without
 * pulling a "use client" module into a test.
 */

export type VariantRow = {
  shoeId: string;
  color: string;
  priceOverride: number | null;
  compareAtPriceOverride: number | null;
  effectivePrice: number;
  imageCount: number;
  totalStock: number;
  /**
   * Priced the storefront's way (`pricedAndInStock` in lib/catalog/listing.ts):
   * judged on the stocked sizes' resolved prices, so a size override counts.
   */
  hasPrice: boolean;
  archived: boolean;
};

export type ModelRow = {
  modelId: string;
  modelName: string;
  basePrice: number;
  compareAtPrice: number | null;
  archived: boolean;
  kind: Kind;
  sizeScale: SizeScale;
  websiteVisibility: WebsiteVisibility;
  variants: VariantRow[];
};
