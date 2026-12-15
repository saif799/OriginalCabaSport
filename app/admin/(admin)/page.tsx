import { requireAdminPage } from "@/lib/auth/guard";
import { MODEL_COLUMNS_WITHOUT_COST } from "@/lib/catalog/cost";
import Listings from "@/components/Listings";
import AdminPage from "@/components/admin/AdminPage";
import { db } from "@/lib/db";
import { primaryImageByShoeId } from "@/lib/images";
import { shoeInventory, shoes, shoeModels } from "@/lib/schema";
import type { Kind } from "@/lib/catalog/kinds";
import { eq, gt } from "drizzle-orm";
import { connection } from "next/server";

export type GroupedProduct = {
  shoeId: string;
  modelId: string;
  modelName: string;
  color: string;
  /**
   * The Model's Kind. Only Shoes can be lent (ADR-0012), so the card offers
   * Lend for nothing else. Optional: surfaces built from a Borrower's holdings
   * hold Shoes by construction and need not carry it.
   */
  kind?: Kind;
  /**
   * Archived variants stay on this page on purpose: archive is a
   * discoverability flag, and you still physically own these pieces.
   * Optional: surfaces that reuse this shape (e.g. a borrower's holdings) do
   * not carry the flag and render the card unbadged.
   */
  archived?: boolean;
  /**
   * Primary Image (shoe_images.is_primary) of this colour variant, or null
   * when nobody has photographed it yet. Roughly half of the in-stock variants
   * are null: the card renders a placeholder that links to the catalogue
   * editor. Optional so a surface that does not care can keep passing the old
   * shape.
   */
  primaryImageUrl?: string | null;
  sizes: {
    inventoryId: string;
    size: string;
    quantity: number;
  }[];
};

export default async function InventoryPage() {
  await requireAdminPage("home");
  await connection();

  const products = await db
    .select({
      id: shoeInventory.id,
      shoeId: shoes.id,
      modelId: shoes.modelId,
      color: shoes.color,
      archived: shoes.archived,
      modelArchived: shoeModels.archived,
      quantity: shoeInventory.quantity,
      size: shoeInventory.size,
      modelName: shoeModels.modelName,
      kind: shoeModels.kind,
    })
    .from(shoes)
    .innerJoin(shoeInventory, eq(shoes.id, shoeInventory.shoeId))
    .innerJoin(shoeModels, eq(shoes.modelId, shoeModels.id))
    .where(gt(shoeInventory.quantity, 0));

  const imageByShoe = await primaryImageByShoeId();

  const models = await db.select(MODEL_COLUMNS_WITHOUT_COST).from(shoeModels);

  const groupedMap = new Map<string, GroupedProduct>();

  products.forEach((product) => {
    const key = product.shoeId;

    let group = groupedMap.get(key);
    if (!group) {
      group = {
        shoeId: product.shoeId,
        modelId: product.modelId,
        modelName: product.modelName,
        color: product.color,
        kind: product.kind,
        archived: product.archived || product.modelArchived,
        primaryImageUrl: imageByShoe.get(product.shoeId) ?? null,
        sizes: [],
      };
      groupedMap.set(key, group);
    }

    group.sizes.push({
      inventoryId: product.id,
      size: product.size,
      quantity: product.quantity,
    });
  });

  const groupedProducts = Array.from(groupedMap.values());

  return (
    <AdminPage
      title="Inventory"
      description="Every colour variant with pieces on the shelf."
      width="wide"
    >
      <div className="flex flex-col items-center justify-center gap-8">
        <Listings models={models} products={groupedProducts} />
      </div>
    </AdminPage>
  );
}
