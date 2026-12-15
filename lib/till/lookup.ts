/**
 * The Till's item lookup: a colour by its Product Code (what the Label's
 * barcode carries), by name, or by id, with every size's count and price. It
 * reads for the counter and nothing else, so it returns no cost and no Borrower
 * holdings, and never a whole `shoes` row (ADR-0016: a Product Code goes to the
 * Label and the Till only).
 *
 * Archived colours are found by code and by name: a piece in the hand is sold
 * whatever its listing. Whether a colour is Listed is not asked here.
 */

import { and, asc, eq, ilike, inArray, or, sql, type SQL } from "drizzle-orm";

import { compareSizes, type Kind, type SizeScale } from "@/lib/catalog/kinds";
import { db, type Executor } from "@/lib/db";
import { resolveCost, resolveProductPrice } from "@/lib/helpers";
import { shoeInventory, shoeModels, shoes } from "@/lib/schema";

export type TillSize = {
  inventoryId: string;
  size: string;
  /** Physical Quantity: what sells, and what the 0-stock warning reads. */
  quantity: number;
  /** The resolved price; null when unpriced. */
  price: number | null;
  /** The size carries a price of its own, apart from the colour's. */
  ownPrice: boolean;
  /** The resolved Cost (null: no cost). Present only for those who may see Cost. */
  cost?: number | null;
};

export type TillColour = {
  id: string;
  modelName: string;
  color: string;
  kind: Kind;
  sizeScale: SizeScale;
  productCode: number | null;
  /** The colour or its Model is archived. */
  archived: boolean;
  /** The colour's price, before any size's own; null when unpriced. */
  price: number | null;
  sizes: TillSize[];
  /** The colour's Cost, before any size's own. Present only for those who may see Cost. */
  cost?: number | null;
  otherColours: { id: string; color: string; productCode: number | null }[];
};

/** A short list: the box searches as the seller types. */
export const SEARCH_LIMIT = 12;

const positive = (price: number) => (price > 0 ? price : null);

/**
 * `withCost` adds Cost (ADR-0017). The route passes `canSeeCost` of the
 * Session: Cost never reaches anyone else, and the Labels page never asks.
 */
export type LookupOptions = { withCost?: boolean };

async function loadColours(
  exec: typeof db,
  where: SQL | undefined,
  limit: number,
  { withCost = false }: LookupOptions = {},
): Promise<TillColour[]> {
  const colours = await exec
    .select({
      id: shoes.id,
      color: shoes.color,
      productCode: shoes.productCode,
      colourArchived: shoes.archived,
      colourPrice: shoes.priceOverride,
      modelId: shoeModels.id,
      modelName: shoeModels.modelName,
      kind: shoeModels.kind,
      sizeScale: shoeModels.sizeScale,
      basePrice: shoeModels.basePrice,
      modelArchived: shoeModels.archived,
      colourCost: shoes.cost,
      modelCost: shoeModels.cost,
    })
    .from(shoes)
    .innerJoin(shoeModels, eq(shoes.modelId, shoeModels.id))
    .where(where)
    // Live colours first; the rest is only to make the list stable.
    .orderBy(
      sql`(${shoes.archived} OR ${shoeModels.archived})`,
      asc(shoeModels.modelName),
      asc(shoes.color),
    )
    .limit(limit);
  if (colours.length === 0) return [];

  const sizes = await exec
    .select({
      shoeId: shoeInventory.shoeId,
      inventoryId: shoeInventory.id,
      size: shoeInventory.size,
      quantity: shoeInventory.quantity,
      sizePrice: shoeInventory.priceOverride,
      sizeCost: shoeInventory.cost,
    })
    .from(shoeInventory)
    .where(
      inArray(
        shoeInventory.shoeId,
        colours.map((c) => c.id),
      ),
    );

  const siblings = await exec
    .select({
      id: shoes.id,
      modelId: shoes.modelId,
      color: shoes.color,
      productCode: shoes.productCode,
    })
    .from(shoes)
    .where(inArray(shoes.modelId, [...new Set(colours.map((c) => c.modelId))]))
    .orderBy(asc(shoes.color));

  return colours.map((c) => ({
    id: c.id,
    modelName: c.modelName,
    color: c.color,
    kind: c.kind,
    sizeScale: c.sizeScale,
    productCode: c.productCode,
    archived: c.colourArchived || c.modelArchived,
    price: positive(resolveProductPrice(c.basePrice, c.colourPrice, null)),
    ...(withCost && { cost: resolveCost(c.modelCost, c.colourCost, null) }),
    sizes: sizes
      .filter((s) => s.shoeId === c.id)
      .map((s) => ({
        inventoryId: s.inventoryId,
        size: s.size,
        quantity: s.quantity,
        price: positive(
          resolveProductPrice(c.basePrice, c.colourPrice, s.sizePrice),
        ),
        ownPrice: s.sizePrice != null,
        ...(withCost && { cost: resolveCost(c.modelCost, c.colourCost, s.sizeCost) }),
      }))
      .sort((a, b) => compareSizes(a.size, b.size)),
    otherColours: siblings
      .filter((s) => s.modelId === c.modelId && s.id !== c.id)
      .map(({ id, color, productCode }) => ({ id, color, productCode })),
  }));
}

/** The colour a Label's six digits name, archived or not; null when none does. */
export async function findByProductCode(
  code: string,
  exec: Executor = db,
  options: LookupOptions = {},
): Promise<TillColour | null> {
  const typed = code.trim();
  if (!/^\d{6}$/.test(typed)) return null;
  const [colour] = await loadColours(
    exec as typeof db,
    eq(shoes.productCode, Number(typed)),
    1,
    options,
  );
  return colour ?? null;
}

/** One colour by id: the Model's other colours are opened this way. */
export async function findColourById(
  id: string,
  exec: Executor = db,
  options: LookupOptions = {},
): Promise<TillColour | null> {
  const [colour] = await loadColours(exec as typeof db, eq(shoes.id, id), 1, options);
  return colour ?? null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** More colours than any one Model has; only there because the read takes a cap. */
const MODEL_COLOURS_LIMIT = 500;

/**
 * Every colour of one Model, archived ones included, live ones first: the
 * Labels page ticks a Model's colours from this.
 */
export async function coloursOfModel(
  modelId: string,
  exec: Executor = db,
): Promise<TillColour[]> {
  if (!UUID.test(modelId)) return [];
  return loadColours(
    exec as typeof db,
    eq(shoes.modelId, modelId),
    MODEL_COLOURS_LIMIT,
  );
}

/** The colours among `ids` that exist, in the order asked. */
export async function findColoursByIds(
  ids: readonly string[],
  exec: Executor = db,
): Promise<TillColour[]> {
  if (ids.length === 0) return [];
  const found = await loadColours(
    exec as typeof db,
    inArray(shoes.id, [...ids]),
    ids.length,
  );
  const byId = new Map(found.map((colour) => [colour.id, colour]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

/**
 * Colours whose Model name and colour name contain every word typed, live
 * ones before archived ones, capped at a short list.
 */
export async function searchTill(
  query: string,
  exec: Executor = db,
  options: LookupOptions = {},
): Promise<TillColour[]> {
  const words = query.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const where = and(
    ...words.map((word) => {
      const like = `%${word.replace(/[\\%_]/g, "\\$&")}%`;
      return or(ilike(shoeModels.modelName, like), ilike(shoes.color, like));
    }),
  );
  return loadColours(exec as typeof db, where, SEARCH_LIMIT, options);
}

/** What a Basket line needs to show about one size: its name, count and price. */
export type TillSizeLine = {
  inventoryId: string;
  modelName: string;
  color: string;
  kind: Kind;
  size: string;
  quantity: number;
  /** Today's resolved price; null when unpriced. */
  price: number | null;
};

/**
 * The sizes that still exist among `inventoryIds`, with today's prices — what
 * a resumed Paused Basket is rebuilt from. A size not returned is gone.
 */
export async function describeSizes(
  inventoryIds: string[],
  exec: Executor = db,
): Promise<TillSizeLine[]> {
  if (inventoryIds.length === 0) return [];
  const rows = await (exec as typeof db)
    .select({
      inventoryId: shoeInventory.id,
      modelName: shoeModels.modelName,
      color: shoes.color,
      kind: shoeModels.kind,
      size: shoeInventory.size,
      quantity: shoeInventory.quantity,
      sizePrice: shoeInventory.priceOverride,
      colourPrice: shoes.priceOverride,
      basePrice: shoeModels.basePrice,
    })
    .from(shoeInventory)
    .innerJoin(shoes, eq(shoeInventory.shoeId, shoes.id))
    .innerJoin(shoeModels, eq(shoes.modelId, shoeModels.id))
    .where(inArray(shoeInventory.id, inventoryIds));
  return rows.map(({ sizePrice, colourPrice, basePrice, ...row }) => ({
    ...row,
    price: positive(resolveProductPrice(basePrice, colourPrice, sizePrice)),
  }));
}
