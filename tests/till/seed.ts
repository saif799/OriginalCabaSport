import {
  customers,
  shoeInventory,
  shoeModels,
  shoes,
} from "@/lib/schema";
import { DEFAULT_SCALE, type Kind } from "@/lib/catalog/kinds";
import type { TestDb } from "../testDb";

/** One size of one colour, priced as asked: the unit of stock a Till Sale names. */
export async function seedPiece(
  db: TestDb,
  opts: {
    quantity?: number;
    basePrice?: number;
    colourPrice?: number | null;
    sizePrice?: number | null;
    size?: string;
    kind?: Kind;
    modelName?: string;
    color?: string;
    archived?: boolean;
    productCode?: number | null;
    shoeId?: string;
    modelId?: string;
  } = {},
) {
  const kind = opts.kind ?? "shoes";
  const modelId =
    opts.modelId ??
    (
      await db
        .insert(shoeModels)
        .values({
          modelName: opts.modelName ?? "Air Force 1",
          kind,
          sizeScale: DEFAULT_SCALE[kind],
          basePrice: opts.basePrice ?? 5000,
        })
        .returning()
    )[0].id;
  const shoeId =
    opts.shoeId ??
    (
      await db
        .insert(shoes)
        .values({
          id: `shoe-${crypto.randomUUID()}`,
          modelId,
          color: opts.color ?? "White",
          priceOverride: opts.colourPrice ?? null,
          productCode: opts.productCode ?? null,
          archived: opts.archived ?? false,
        })
        .returning()
    )[0].id;
  const [inv] = await db
    .insert(shoeInventory)
    .values({
      shoeId,
      size: opts.size ?? "42",
      quantity: opts.quantity ?? 3,
      priceOverride: opts.sizePrice ?? null,
    })
    .returning();
  return { ...inv, modelId };
}

export async function seedCustomer(db: TestDb, phone = "0555605770") {
  const [row] = await db
    .insert(customers)
    .values({ name: "Karim", canonicalPhone: phone })
    .returning();
  return row;
}
