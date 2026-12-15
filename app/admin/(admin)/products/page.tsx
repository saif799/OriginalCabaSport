import { requireAdminPage } from "@/lib/auth/guard";
import { db } from "@/lib/db";
import { shoeModels, shoes, shoeInventory, shoeImages } from "@/lib/schema";
import { resolveCost, resolveProductPrice } from "@/lib/helpers";
import { pricedAndInStock } from "@/lib/catalog/listing";
import ProductsAdminClient from "./ProductsAdminClient";
import type { ModelRow, VariantRow } from "./types";

export const dynamic = "force-dynamic";

export default async function ProductsAdminPage() {
  await requireAdminPage("products");
  const [models, shoeRows, inventoryRows, imageRows] = await Promise.all([
    db.select().from(shoeModels),
    db.select().from(shoes),
    db
      .select({
        shoeId: shoeInventory.shoeId,
        quantity: shoeInventory.quantity,
        priceOverride: shoeInventory.priceOverride,
      })
      .from(shoeInventory),
    db.select({ shoeId: shoeImages.shoeId }).from(shoeImages),
  ]);

  const sizesByShoe = new Map<string, { quantity: number; priceOverride: number | null }[]>();
  for (const r of inventoryRows) {
    const sizes = sizesByShoe.get(r.shoeId) ?? [];
    sizes.push(r);
    sizesByShoe.set(r.shoeId, sizes);
  }
  const imagesByShoe = new Map<string, number>();
  for (const r of imageRows) {
    imagesByShoe.set(r.shoeId, (imagesByShoe.get(r.shoeId) ?? 0) + 1);
  }

  const modelsById = new Map<string, ModelRow>(
    models.map((m) => [
      m.id,
      {
        modelId: m.id,
        modelName: m.modelName,
        basePrice: m.basePrice,
        compareAtPrice: m.compareAtPrice,
        cost: m.cost,
        archived: m.archived,
        kind: m.kind,
        sizeScale: m.sizeScale,
        websiteVisibility: m.websiteVisibility,
        variants: [],
      },
    ]),
  );

  for (const s of shoeRows) {
    const model = modelsById.get(s.modelId);
    if (!model) continue;
    const effectivePrice = resolveProductPrice(model.basePrice, s.priceOverride, null);
    const sizes = sizesByShoe.get(s.id) ?? [];
    // Priced exactly as the storefront judges it, size overrides included, so
    // the Unpriced badge and filter never disagree with what the site shows.
    const { priced } = pricedAndInStock(
      sizes.map((size) => ({
        quantity: size.quantity,
        price: resolveProductPrice(model.basePrice, s.priceOverride, size.priceOverride),
      })),
      effectivePrice,
    );
    const variant: VariantRow = {
      shoeId: s.id,
      color: s.color,
      priceOverride: s.priceOverride,
      compareAtPriceOverride: s.compareAtPriceOverride,
      effectivePrice,
      cost: s.cost,
      effectiveCost: resolveCost(model.cost, s.cost, null),
      imageCount: imagesByShoe.get(s.id) ?? 0,
      totalStock: sizes.reduce((sum, size) => sum + size.quantity, 0),
      hasPrice: priced,
      archived: s.archived,
    };
    model.variants.push(variant);
  }

  // db.select() has no order, so without this colours reshuffle between loads.
  for (const model of modelsById.values()) {
    model.variants.sort((a, b) => a.color.localeCompare(b.color));
  }

  const modelList = Array.from(modelsById.values()).sort((a, b) =>
    a.modelName.localeCompare(b.modelName),
  );

  // The banners are counted by the client, per Kind tab (params.ts).
  return <ProductsAdminClient models={modelList} />;
}
