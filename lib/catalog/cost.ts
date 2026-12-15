import { db, type Executor } from "@/lib/db";
import { resolveCost } from "@/lib/helpers";
import { shoeInventory, shoeModels, shoes } from "@/lib/schema";
import { eq, getTableColumns, inArray } from "drizzle-orm";

/**
 * Every column of a Model, and of a size, but its Cost: for a read that goes to
 * a page which doesn't show Cost (ADR-0017). Never select a whole row of
 * either into a response that leaves Products, Add Stock or Arrivages.
 */
const { cost: _modelCost, ...modelColumns } = getTableColumns(shoeModels);
const { cost: _sizeCost, ...sizeColumns } = getTableColumns(shoeInventory);
export const MODEL_COLUMNS_WITHOUT_COST = modelColumns;
export const SIZE_COLUMNS_WITHOUT_COST = sizeColumns;

/**
 * Each size's Cost as the catalog holds it now (ADR-0017): size, else colour,
 * else Model; null is no cost. What a sale freezes as its Sold Cost, read in
 * the sale's own transaction. Server-only: a Sold Cost is never taken from
 * the client.
 */
export async function costsOf(
  inventoryIds: string[],
  exec: Executor = db,
): Promise<Map<string, number | null>> {
  if (inventoryIds.length === 0) return new Map();
  const rows = await (exec as typeof db)
    .select({
      id: shoeInventory.id,
      sizeCost: shoeInventory.cost,
      colourCost: shoes.cost,
      modelCost: shoeModels.cost,
    })
    .from(shoeInventory)
    .innerJoin(shoes, eq(shoeInventory.shoeId, shoes.id))
    .innerJoin(shoeModels, eq(shoes.modelId, shoeModels.id))
    .where(inArray(shoeInventory.id, inventoryIds));
  return new Map(
    rows.map((row) => [row.id, resolveCost(row.modelCost, row.colourCost, row.sizeCost)]),
  );
}
