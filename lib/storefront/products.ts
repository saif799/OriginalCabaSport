import { cache } from "react";
import { db, type Executor } from "@/lib/db";
import { shoes, shoeInventory, shoeModels, shoeImages } from "@/lib/schema";
import { eq, gt, inArray, asc, sql, and, or, gte, lte, ilike, type SQL } from "drizzle-orm";
import { resolveProductPrice, resolveCompareAtPrice, getEffectiveProductPrice, type ProductWithPriceAndSizes } from "@/lib/helpers";
import {
  pricedAndInStock,
  unlistedReasons,
  type ListingFacts,
  type UnlistedReason,
  type WebsiteVisibility,
} from "@/lib/catalog/listing";
import { compareSizes, type Kind, type SizeScale } from "@/lib/catalog/kinds";
import { catalogKinds, oneSizeOf } from "@/lib/storefront/catalogs";

export { getEffectiveProductPrice, type ProductWithPriceAndSizes };

/** Search text, model/size membership and a price range — all resolved in SQL. */
export type StorefrontProductFilters = {
  search?: string;
  modelIds?: string[];
  sizes?: string[];
  minPrice?: number;
  maxPrice?: number;
};

export type StorefrontProductSize = {
  inventoryId: string;
  size: string;
  quantity: number;
  resolvedPrice: number;
};

export type StorefrontProduct = {
  shoeId: string;
  modelId: string;
  modelName: string;
  color: string;
  /** Which Catalog it is listed in (ADR-0013). */
  kind: Kind;
  sizeScale: SizeScale;
  /** The colour's price — for a One Size Product, its one size's. */
  price: number;
  compareAtPrice: number | null;
  /** Minimum resolved price across all in-stock sizes (used on catalog cards) */
  minPrice: number;
  primaryImageUrl: string | null;
  primaryImageAlt: string | null;
  sizes: StorefrontProductSize[];
  /** MAX(shoeInventory.createdAt) as a YYYY-MM-DD string; drives the "Nouveautés" sort */
  newestAt: string;
};

export type StorefrontProductDetail = {
  shoeId: string;
  modelId: string;
  modelName: string;
  color: string;
  kind: Kind;
  sizeScale: SizeScale;
  price: number;
  compareAtPrice: number | null;
  images: { url: string; altText: string | null }[];
  sizes: StorefrontProductSize[];
};

/**
 * A Product as the admin sees it beside the storefront: every colour, Listed
 * or not, with the reasons it is not (empty when it is).
 */
export type AdminCatalogProduct = StorefrontProduct & { unlistedReasons: UnlistedReason[] };

type Row = {
  inventoryId: string;
  shoeId: string;
  modelId: string;
  color: string;
  kind: Kind;
  sizeScale: SizeScale;
  websiteVisibility: WebsiteVisibility;
  modelArchived: boolean;
  shoeArchived: boolean;
  modelBasePrice: number;
  modelCompareAtPrice: number | null;
  shoePriceOverride: number | null;
  shoeCompareAtPriceOverride: number | null;
  sizePriceOverride: number | null;
  quantity: number;
  size: string;
  modelName: string;
  createdAt: string;
};

/** The resolved unit price, `size override -> color override -> model base`, computed in SQL. */
const resolvedPriceSql = sql<number>`COALESCE(${shoeInventory.priceOverride}, ${shoes.priceOverride}, ${shoeModels.basePrice})`;

/**
 * The half of Listed (lib/catalog/listing.ts) the database can answer row by
 * row: the Model is On website, neither it nor the colour is Archived, and the
 * size is in stock. `baseSelect()` already inner-joins `shoeModels`, so one
 * predicate covers both archive levels.
 *
 * Priced and photographed need the grouped rows and the gallery, so every
 * Listed read finishes in `keepListed` — through the same `unlistedReasons`
 * the admin badges with. This predicate only narrows what is fetched; it never
 * decides on its own.
 *
 * Unlisted is a discoverability state, never a stock or URL one: an unlisted
 * Product leaves every surface a buyer *browses* (catalog, search, the Model
 * filter, Collections, sitemap, llms.txt) and keeps its stock, its history and
 * a working, orderable `/product/[shoeId]` page.
 */
function listedCandidate(): SQL {
  return and(
    eq(shoeModels.websiteVisibility, "on-website"),
    eq(shoes.archived, false),
    eq(shoeModels.archived, false),
    gt(shoeInventory.quantity, 0),
  )!;
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/** shoeIds with an in-stock row matching one of `sizes` — existence, not aggregation. */
function sizeQualifyingShoeIds(e: typeof db, sizes: string[]) {
  return e
    .select({ shoeId: shoes.id })
    .from(shoes)
    .innerJoin(shoeInventory, eq(shoes.id, shoeInventory.shoeId))
    .where(and(gt(shoeInventory.quantity, 0), inArray(shoeInventory.size, sizes)));
}

/**
 * shoeIds whose minimum resolved price across ALL in-stock sizes falls in
 * range. Must aggregate over every size, not just ones matching other
 * filters, so this stays a separate qualifying set rather than folding into
 * a single row-level WHERE.
 */
function priceQualifyingShoeIds(
  e: typeof db,
  minPrice: number | undefined,
  maxPrice: number | undefined,
) {
  return e
    .select({ shoeId: shoes.id })
    .from(shoes)
    .innerJoin(shoeInventory, eq(shoes.id, shoeInventory.shoeId))
    .innerJoin(shoeModels, eq(shoes.modelId, shoeModels.id))
    .where(gt(shoeInventory.quantity, 0))
    .groupBy(shoes.id)
    .having(
      and(
        minPrice != null ? gte(sql`MIN(${resolvedPriceSql})`, minPrice) : undefined,
        maxPrice != null ? lte(sql`MIN(${resolvedPriceSql})`, maxPrice) : undefined,
      ),
    );
}

/**
 * Row-level conditions (search, model) apply directly since modelName/color
 * are constant per shoe; size/price need the qualifying-set subqueries above
 * since they aggregate across a shoe's sizes. Both count in-stock sizes only,
 * matching the Listed read's own quantity condition.
 *
 * NOTE: nothing in production passes `filters` any more — every caller below
 * reaches this with an empty set. The one caller that populated it was
 * `GET /api/products`, deliberately deleted in issue #19 because it published
 * the whole catalog unauthenticated and no page ever called it. The machinery
 * is kept on purpose: it is correct and covered by tests, and moving the
 * Storefront Filtering Tool's semantics server-side will give it a real caller
 * again. Do not delete it as dead code.
 */
function buildFilterConditions(e: typeof db, filters: StorefrontProductFilters) {
  const conditions: (SQL | undefined)[] = [];

  if (filters.search) {
    const pattern = `%${escapeLikePattern(filters.search)}%`;
    conditions.push(or(ilike(shoeModels.modelName, pattern), ilike(shoes.color, pattern)));
  }
  if (filters.modelIds && filters.modelIds.length > 0) {
    conditions.push(inArray(shoes.modelId, filters.modelIds));
  }
  if (filters.sizes && filters.sizes.length > 0) {
    conditions.push(inArray(shoes.id, sizeQualifyingShoeIds(e, filters.sizes)));
  }
  if (filters.minPrice != null || filters.maxPrice != null) {
    conditions.push(
      inArray(
        shoes.id,
        priceQualifyingShoeIds(e, filters.minPrice, filters.maxPrice),
      ),
    );
  }

  return conditions;
}

function baseSelect(e: typeof db = db, extra: Record<string, SQL> = {}) {
  return e
    .select({
      inventoryId: shoeInventory.id,
      shoeId: shoes.id,
      modelId: shoes.modelId,
      color: shoes.color,
      kind: shoeModels.kind,
      sizeScale: shoeModels.sizeScale,
      websiteVisibility: shoeModels.websiteVisibility,
      modelArchived: shoeModels.archived,
      shoeArchived: shoes.archived,
      modelBasePrice: shoeModels.basePrice,
      modelCompareAtPrice: shoeModels.compareAtPrice,
      shoePriceOverride: shoes.priceOverride,
      shoeCompareAtPriceOverride: shoes.compareAtPriceOverride,
      sizePriceOverride: shoeInventory.priceOverride,
      quantity: shoeInventory.quantity,
      size: shoeInventory.size,
      modelName: shoeModels.modelName,
      createdAt: shoeInventory.createdAt,
      ...extra,
    })
    .from(shoes)
    .innerJoin(shoeInventory, eq(shoes.id, shoeInventory.shoeId))
    .innerJoin(shoeModels, eq(shoes.modelId, shoeModels.id));
}

/** A shoeId's images, already in display order: primary, then sortOrder, then createdAt. */
type ImageMap = Map<string, { url: string; altText: string | null }[]>;

async function fetchImagesByShoeId(shoeIds: string[], e: typeof db = db): Promise<ImageMap> {
  const map: ImageMap = new Map();
  if (shoeIds.length === 0) return map;

  const images = await e
    .select({
      shoeId: shoeImages.shoeId,
      url: shoeImages.url,
      altText: shoeImages.altText,
    })
    .from(shoeImages)
    .where(inArray(shoeImages.shoeId, shoeIds))
    .orderBy(sql`${shoeImages.isPrimary} DESC`, asc(shoeImages.sortOrder), asc(shoeImages.createdAt));

  for (const img of images) {
    const list = map.get(img.shoeId) ?? [];
    list.push({ url: img.url, altText: img.altText });
    map.set(img.shoeId, list);
  }
  return map;
}

/** The owner's switches, per shoeId — the facts of Listed the rows carry as-is. */
type OwnerFlags = Pick<ListingFacts, "websiteVisibility" | "modelArchived" | "archived">;

function ownerFlags(rows: Row[]): Map<string, OwnerFlags> {
  return new Map(
    rows.map((row) => [
      row.shoeId,
      {
        websiteVisibility: row.websiteVisibility,
        modelArchived: row.modelArchived,
        archived: row.shoeArchived,
      },
    ]),
  );
}

function groupRows(rows: Row[]): Map<string, StorefrontProduct> {
  const grouped = new Map<string, StorefrontProduct>();

  for (const row of rows) {
    const resolvedPrice = resolveProductPrice(
      row.modelBasePrice,
      row.shoePriceOverride,
      row.sizePriceOverride,
    );

    let product = grouped.get(row.shoeId);
    if (!product) {
      product = {
        shoeId: row.shoeId,
        modelId: row.modelId,
        modelName: row.modelName,
        color: row.color,
        kind: row.kind,
        sizeScale: row.sizeScale,
        price: resolveProductPrice(row.modelBasePrice, row.shoePriceOverride, null),
        compareAtPrice: resolveCompareAtPrice(row.modelCompareAtPrice, row.shoeCompareAtPriceOverride),
        minPrice: resolvedPrice,
        primaryImageUrl: null,
        primaryImageAlt: null,
        sizes: [],
        newestAt: row.createdAt,
      };
      grouped.set(row.shoeId, product);
    }

    product.sizes.push({
      inventoryId: row.inventoryId,
      size: row.size,
      quantity: row.quantity,
      resolvedPrice,
    });
    if (resolvedPrice < product.minPrice) product.minPrice = resolvedPrice;
    if (row.createdAt.localeCompare(product.newestAt) > 0) product.newestAt = row.createdAt;
  }

  for (const product of grouped.values()) {
    product.sizes.sort((a, b) => compareSizes(a.size, b.size));
    product.price = headlinePrice(product.sizeScale, product.price, product.sizes);
  }

  return grouped;
}

/**
 * The price a Product shows before a size is picked. A One Size customer never
 * picks one, so theirs is the one size's own.
 */
function headlinePrice(
  sizeScale: SizeScale,
  colourPrice: number,
  sizes: StorefrontProductSize[],
): number {
  if (sizeScale !== "one-size") return colourPrice;
  return oneSizeOf(sizes)?.resolvedPrice ?? colourPrice;
}

/**
 * Split out from the fetch so a caller that already knows which shoeIds it
 * wants can issue the image read *alongside* the row read instead of after it
 * (issue #20). The map may carry entries for shoeIds that aren't in `grouped`;
 * they are simply never looked up.
 */
function applyPrimaryImages(grouped: Map<string, StorefrontProduct>, imageMap: ImageMap) {
  for (const [shoeId, product] of grouped) {
    const imgs = imageMap.get(shoeId);
    if (imgs && imgs.length > 0) {
      product.primaryImageUrl = imgs[0].url;
      product.primaryImageAlt = imgs[0].altText;
    }
  }
}

/**
 * Why a grouped Product is not Listed. Its facts come from the rows it was
 * grouped from and, unless the caller says otherwise, from the gallery already
 * attached to it — so this must then run after `applyPrimaryImages`.
 */
function reasonsFor(
  product: StorefrontProduct,
  flags: OwnerFlags,
  photographed = product.primaryImageUrl !== null,
): UnlistedReason[] {
  return unlistedReasons({
    ...flags,
    ...pricedAndInStock(
      product.sizes.map((s) => ({ quantity: s.quantity, price: s.resolvedPrice })),
      product.price,
    ),
    photographed,
  });
}

/** The end of every Listed read: drops what `listedCandidate()` could not judge. */
function keepListed(
  grouped: Map<string, StorefrontProduct>,
  flags: Map<string, OwnerFlags>,
  photographed?: Set<string>,
): void {
  for (const [shoeId, product] of grouped) {
    const reasons = reasonsFor(product, flags.get(shoeId)!, photographed?.has(shoeId));
    if (reasons.length > 0) grouped.delete(shoeId);
  }
}

/** Newest arrival first ("Nouveautés"), shoeId breaking ties so the order is stable. */
function byNewest(a: StorefrontProduct, b: StorefrontProduct): number {
  const cmp = b.newestAt.localeCompare(a.newestAt);
  return cmp !== 0 ? cmp : a.shoeId.localeCompare(b.shoeId);
}

/**
 * The catalog read path: Listed Products only, with their in-stock sizes only.
 * The catalog, its search, the Model filter and the sitemap all read this.
 */
export async function getStorefrontProducts(opts?: {
  filters?: StorefrontProductFilters;
  exec?: Executor;
}): Promise<StorefrontProduct[]> {
  const e = (opts?.exec ?? db) as typeof db;

  const rows = (await baseSelect(e)
    .where(and(listedCandidate(), ...buildFilterConditions(e, opts?.filters ?? {})))
    .orderBy(asc(shoes.id), asc(shoeInventory.size))) as Row[];

  const grouped = groupRows(rows);
  // The one image read still left behind an `await`, and correctly so: unlike
  // the two reads below it is keyed by the shoeIds the row query *returned*,
  // which nothing knew beforehand. A real dependency, not a construction
  // artefact (issue #20).
  applyPrimaryImages(grouped, await fetchImagesByShoeId([...grouped.keys()], e));
  keepListed(grouped, ownerFlags(rows));

  return Array.from(grouped.values()).sort(byNewest);
}

/** Whether there is a photograph at all, for a read that needs no more. */
const photographedSql = sql<boolean>`EXISTS (SELECT 1 FROM ${shoeImages} WHERE ${shoeImages.shoeId} = ${shoes.id})`;

async function readListedKinds(e: typeof db): Promise<Kind[]> {
  const rows = (await baseSelect(e, { photographed: photographedSql }).where(
    listedCandidate(),
  )) as (Row & { photographed: boolean })[];

  const grouped = groupRows(rows);
  const photographed = new Set(rows.filter((r) => r.photographed).map((r) => r.shoeId));
  keepListed(grouped, ownerFlags(rows), photographed);

  return catalogKinds([...grouped.values()]);
}

const cachedListedKinds = cache(() => readListedKinds(db));

/**
 * The Kinds whose Catalog has a Listed Product — which links the header and
 * footer show. One query, memoised per request because both ask.
 */
export function getListedKinds(exec: Executor = db): Promise<Kind[]> {
  return exec === db ? cachedListedKinds() : readListedKinds(exec as typeof db);
}

/**
 * Every Product, Listed or not — archived, Store only, unpriced, sold out and
 * photoless included, every size included — each with the reasons it is not
 * Listed. Admin only: the Collection editor badges picks with it. It lives
 * beside the storefront reads because it is their row read and grouping
 * without the Listed filter — moving it would mean exporting those, or a copy.
 */
export async function getAdminCatalog(exec: Executor = db): Promise<AdminCatalogProduct[]> {
  const e = exec as typeof db;

  const rows = (await baseSelect(e).orderBy(asc(shoes.id), asc(shoeInventory.size))) as Row[];
  const grouped = groupRows(rows);
  applyPrimaryImages(grouped, await fetchImagesByShoeId([...grouped.keys()], e));
  const flags = ownerFlags(rows);

  return Array.from(grouped.values())
    .sort(byNewest)
    .map((product) => ({
      ...product,
      unlistedReasons: reasonsFor(product, flags.get(product.shoeId)!),
    }));
}

/**
 * The Models a list of Listed Products belongs to, once each, by name — what
 * the catalog's Model filter and llms.txt name. A Model whose every colour is
 * unlisted (Store only, sold out, photoless) would only filter to nothing.
 */
export function modelsOf(products: StorefrontProduct[]): { id: string; modelName: string }[] {
  const byId = new Map<string, string>();
  for (const product of products) byId.set(product.modelId, product.modelName);
  return Array.from(byId, ([id, modelName]) => ({ id, modelName })).sort((a, b) =>
    a.modelName.localeCompare(b.modelName),
  );
}

/**
 * The Listed ones among a specific set of products, in the order of `shoeIds`
 * — a Collection's picks. A pick that is not Listed is simply absent, and
 * comes back by itself once its Product is Listed again.
 *
 * The image read is keyed by the `shoeIds` *argument*, not by what the row
 * query returns, so the two are issued together rather than chained — one
 * fewer round-trip on every Collection page and on the homepage grid
 * (issue #20). The cost is a deliberate, bounded overread: images are fetched
 * for ids the row query drops (an unlisted Product) or that don't exist at
 * all, and those entries are discarded when the map is applied. Do not "fix"
 * that by keying the fetch off `grouped` — that is exactly the chain this
 * removes.
 */
export async function getStorefrontProductsByIds(
  shoeIds: string[],
  exec: Executor = db,
): Promise<StorefrontProduct[]> {
  if (shoeIds.length === 0) return [];
  const e = exec as typeof db;

  const [selected, imageMap] = await Promise.all([
    baseSelect(e)
      .where(and(listedCandidate(), inArray(shoes.id, shoeIds)))
      .orderBy(asc(shoes.id), asc(shoeInventory.size)),
    fetchImagesByShoeId(shoeIds, e),
  ]);
  const rows = selected as Row[];

  const grouped = groupRows(rows);
  applyPrimaryImages(grouped, imageMap);
  keepListed(grouped, ownerFlags(rows));

  return shoeIds
    .map((id) => grouped.get(id))
    .filter((p): p is StorefrontProduct => p !== undefined);
}

/**
 * The query itself — the one implementation both paths below share.
 *
 * Both reads are keyed by the `shoeId` argument, so they go out together: same
 * trade as `getStorefrontProductsByIds` above, one round-trip instead of two.
 * Here the wasted read is the 404 path, which fetches images for a shoeId that
 * matched no rows.
 */
async function readProductDetail(
  shoeId: string,
  e: typeof db,
): Promise<StorefrontProductDetail | null> {
  const [selected, imageMap] = await Promise.all([
    baseSelect(e).where(eq(shoes.id, shoeId)).orderBy(asc(shoeInventory.size)),
    fetchImagesByShoeId([shoeId], e),
  ]);
  const rows = selected as Row[];

  if (rows.length === 0) return null;

  const first = rows[0];
  const images = imageMap.get(shoeId) ?? [];

  const sizes = rows
    .map((row) => ({
      inventoryId: row.inventoryId,
      size: row.size,
      quantity: row.quantity,
      resolvedPrice: resolveProductPrice(row.modelBasePrice, row.shoePriceOverride, row.sizePriceOverride),
    }))
    .sort((a, b) => compareSizes(a.size, b.size));

  return {
    shoeId: first.shoeId,
    modelId: first.modelId,
    modelName: first.modelName,
    color: first.color,
    kind: first.kind,
    sizeScale: first.sizeScale,
    price: headlinePrice(
      first.sizeScale,
      resolveProductPrice(first.modelBasePrice, first.shoePriceOverride, null),
      sizes,
    ),
    compareAtPrice: resolveCompareAtPrice(first.modelCompareAtPrice, first.shoeCompareAtPriceOverride),
    images,
    sizes,
  };
}

/**
 * Request-scoped memoisation of the default path only. `exec` is deliberately
 * NOT a cache key: keying on it would let the PGlite test database and the
 * request database share entries. React's `cache` is per server request by
 * construction, so a Stock Movement is still visible to the very next request.
 * It memoises rejections too: a read that throws in `generateMetadata` is
 * replayed to the body rather than retried.
 */
const cachedProductDetail = cache((shoeId: string) => readProductDetail(shoeId, db));

/**
 * Deliberately does NOT apply the Listed rule: an unlisted Product — Store
 * only, archived, photoless, sold out, unpriced — leaves discovery, but anyone
 * holding the link keeps a working, orderable page (#25).
 *
 * A product page calls this twice — once for `generateMetadata`, once for the
 * body — and the second call is free.
 */
export function getStorefrontProductDetail(
  shoeId: string,
  exec: Executor = db,
): Promise<StorefrontProductDetail | null> {
  return exec === db
    ? cachedProductDetail(shoeId)
    : readProductDetail(shoeId, exec as typeof db);
}

/**
 * `modelsOf` the Listed catalog, for a caller that has not read it already
 * (llms.txt). The catalog page has, so it derives its Model filter from its
 * own read instead of reading twice.
 */
export async function getStorefrontModels(
  exec: Executor = db,
): Promise<{ id: string; modelName: string }[]> {
  return modelsOf(await getStorefrontProducts({ exec }));
}
