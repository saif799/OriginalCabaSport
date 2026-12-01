import { requireAdminPage } from "@/lib/auth/guard";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { storefrontCollections, storefrontCollectionItems } from "@/lib/schema";
import { getAdminCatalog } from "@/lib/storefront/products";
import CollectionEditorClient from "./CollectionEditorClient";
import type { CatalogEntry, CollectionWithItems } from "../types";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function CollectionEditPage({
  params,
}: {
  params: Promise<{ collectionId: string }>;
}) {
  await requireAdminPage("collections");
  const { collectionId } = await params;
  // Postgres raises on a malformed uuid, which would surface as a 500 rather
  // than the 404 a bad URL deserves.
  if (!UUID.test(collectionId)) notFound();

  const [row] = await db
    .select()
    .from(storefrontCollections)
    .where(eq(storefrontCollections.id, collectionId));
  if (!row) notFound();

  const [items, catalog] = await Promise.all([
    db
      .select()
      .from(storefrontCollectionItems)
      .where(eq(storefrontCollectionItems.collectionId, collectionId))
      .orderBy(asc(storefrontCollectionItems.sortOrder)),
    // The whole catalog, every unlisted Product included: the editor has to be
    // able to show a variant in order to badge why it would not render.
    getAdminCatalog(),
  ]);

  const catalogById = new Map(catalog.map((p) => [p.shoeId, p]));

  const collection: CollectionWithItems = {
    id: row.id,
    title: row.title,
    subtitle: row.subtitle,
    slug: row.slug,
    imageKey: row.imageKey,
    imageUrl: row.imageUrl,
    imageAlt: row.imageAlt,
    sortOrder: row.sortOrder,
    isVisible: row.isVisible,
    items: items.map((item) => {
      const product = catalogById.get(item.shoeId);
      return {
        shoeId: item.shoeId,
        modelId: product?.modelId ?? null,
        modelName: product?.modelName ?? "Product not found",
        color: product?.color ?? "",
        primaryImageUrl: product?.primaryImageUrl ?? null,
        // The listing reads every colour that has a size row, so a pick it does
        // not return has no sizes at all — out of stock, truthfully.
        unlistedReasons: product?.unlistedReasons ?? ["out-of-stock"],
      };
    }),
  };

  // Archived Products drop out of the admin pickers; one already picked still
  // shows in the selection above, badged Archived.
  const catalogForPicker: CatalogEntry[] = catalog
    .filter((product) => !product.unlistedReasons.includes("archived"))
    .map((product) => ({
      shoeId: product.shoeId,
      modelId: product.modelId,
      modelName: product.modelName,
      color: product.color,
      primaryImageUrl: product.primaryImageUrl,
      unlistedReasons: product.unlistedReasons,
    }));

  return <CollectionEditorClient collection={collection} catalog={catalogForPicker} />;
}
