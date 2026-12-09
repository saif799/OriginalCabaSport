import { asc, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { shoeImages } from "@/lib/schema";
import { getStorefrontProducts, type StorefrontProduct } from "@/lib/storefront/products";
import { brandOf, type Brand } from "@/lib/storefront/brands";
import type { Kind } from "@/lib/catalog/kinds";

/**
 * Reads for /zone-alt, the street-publication landing concept. Same Listed rule
 * as the catalog (everything goes through `getStorefrontProducts`), so this page
 * can never show a Product the catalog would hide. Deliberately its own file:
 * other landing experiments read `lib/storefront/zone.ts`.
 */

export type WallItem = {
  product: StorefrontProduct;
  brand: Brand | null;
  /** Listed colours its Model has, this one included. */
  colourCount: number;
  /** The colour's second photograph, shown on hover; null when it has only one. */
  hoverImageUrl: string | null;
  /** In-stock sizes, in the scale's order, as the product carries them. */
  sizes: string[];
};

export type BrandShelf = {
  brand: Brand;
  /** Listed Products carrying this brand. */
  count: number;
  /** A real photograph of one of them. */
  imageUrl: string | null;
  imageAlt: string;
  /** Where the shelf opens in the catalog. */
  searchTerm: string;
  /** Its shoe Models by name, for the catalog's `models` filter (a name search for the brand finds nothing: names do not carry it). */
  models?: string[];
};

export type ZoneAltData = {
  wall: WallItem[];
  shelves: BrandShelf[];
  /** Product photographs for the feed grid, newest first, distinct colours. */
  feed: { url: string; alt: string; shoeId: string }[];
  total: number;
  /** Kinds with at least one Listed Product, so a page links only to catalogs that are not empty. */
  kinds: Kind[];
};

/** The three the brief names lead; anything else follows by stock. */
const LEAD: Brand[] = ["Nike", "Jordan", "Adidas"];
const rank = (b: Brand) => (LEAD.includes(b) ? LEAD.indexOf(b) : LEAD.length);

const EMPTY: ZoneAltData = { wall: [], shelves: [], feed: [], total: 0, kinds: [] };

export async function getZoneAltData(wallSize = 8): Promise<ZoneAltData> {
  let products: StorefrontProduct[];
  try {
    products = await getStorefrontProducts();
  } catch {
    // A dead database must not take the landing page with it.
    return EMPTY;
  }

  const colours = new Map<string, number>();
  for (const p of products) colours.set(p.modelId, (colours.get(p.modelId) ?? 0) + 1);

  // Newest first, one colour per Model so the wall shows range.
  const picked: StorefrontProduct[] = [];
  const seen = new Set<string>();
  for (const p of products) {
    if (seen.has(p.modelId) || !p.primaryImageUrl) continue;
    seen.add(p.modelId);
    picked.push(p);
    if (picked.length === wallSize) break;
  }

  const hover = await secondImages(picked.map((p) => p.shoeId)).catch(
    () => new Map<string, string>(),
  );

  const wall: WallItem[] = picked.map((product) => ({
    product,
    brand: brandOf(product.modelName),
    colourCount: colours.get(product.modelId) ?? 1,
    hoverImageUrl: hover.get(product.shoeId) ?? null,
    sizes: product.sizes.map((s) => s.size),
  }));

  // Brand shelves: only brands the shop actually stocks, with a photograph of
  // one of their Products. Order by how much is stocked.
  const byBrand = new Map<Brand, StorefrontProduct[]>();
  for (const p of products) {
    const b = brandOf(p.modelName);
    if (!b) continue;
    byBrand.set(b, [...(byBrand.get(b) ?? []), p]);
  }
  const shelves: BrandShelf[] = [...byBrand.entries()]
    .sort((a, b) => rank(a[0]) - rank(b[0]) || b[1].length - a[1].length)
    .map(([brand, list]) => {
      const withPhoto = list.find((p) => p.primaryImageUrl);
      return {
        brand,
        count: list.length,
        imageUrl: withPhoto?.primaryImageUrl ?? null,
        imageAlt: withPhoto ? `${brand} ${withPhoto.modelName}` : brand,
        searchTerm: brand === "Jordan" ? "Jordan" : brand,
        models: [...new Set(list.filter((p) => p.kind === "shoes").map((p) => p.modelName))],
      };
    });

  const feed = products
    .filter((p) => p.primaryImageUrl)
    .slice(0, 12)
    .map((p) => ({
      url: p.primaryImageUrl as string,
      alt: p.primaryImageAlt ?? `${p.modelName} ${p.color}`,
      shoeId: p.shoeId,
    }));

  const kinds = [...new Set(products.map((p) => p.kind))];

  return { wall, shelves, feed, total: products.length, kinds };
}

/** Each colour's photograph after the primary, in carousel order. */
async function secondImages(shoeIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (shoeIds.length === 0) return out;

  const rows = await db
    .select({ shoeId: shoeImages.shoeId, url: shoeImages.url })
    .from(shoeImages)
    .where(inArray(shoeImages.shoeId, shoeIds))
    .orderBy(sql`${shoeImages.isPrimary} DESC`, asc(shoeImages.sortOrder), asc(shoeImages.createdAt));

  const count = new Map<string, number>();
  for (const row of rows) {
    const n = (count.get(row.shoeId) ?? 0) + 1;
    count.set(row.shoeId, n);
    if (n === 2) out.set(row.shoeId, row.url);
  }
  return out;
}
