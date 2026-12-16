import { db, type Executor } from "@/lib/db";
import { arrivalItems, arrivals, shoeInventory } from "@/lib/schema";
import { and, gt, inArray, eq } from "drizzle-orm";

/**
 * The colours, among `shoeIds`, that a later arrivage than the one created at
 * `createdAt` received: for them that arrivage is no longer the last Cost paid
 * (ADR-0017), so writing to it never reaches the catalog.
 */
export async function supersededColours(
  createdAt: Date,
  shoeIds: string[],
  exec: Executor = db,
): Promise<Set<string>> {
  if (shoeIds.length === 0) return new Set();
  const later = await (exec as typeof db)
    .selectDistinct({ shoeId: shoeInventory.shoeId })
    .from(arrivalItems)
    .innerJoin(arrivals, eq(arrivalItems.arrivalId, arrivals.id))
    .innerJoin(shoeInventory, eq(arrivalItems.shoeInventoryId, shoeInventory.id))
    .where(and(gt(arrivals.createdAt, createdAt), inArray(shoeInventory.shoeId, shoeIds)));
  return new Set(later.map((row) => row.shoeId));
}
