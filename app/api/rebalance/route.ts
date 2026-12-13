import { requireAdmin } from "@/lib/auth/guard";
import { db } from "@/lib/db";
import { primaryImageByShoeId } from "@/lib/images";
import {
  LendedShoes,
  borrower,
  shoeInventory,
  shoes,
  shoeModels,
} from "@/lib/schema";
import { storeHeldStockSql, totalLentSql } from "@/lib/stock/availability";
import { and, eq, sql } from "drizzle-orm";

/**
 * Live owner<->borrower rebalancing view — computed on demand from
 * shoe_inventory + lended_shoes (no stored table, never stale). Bring-back
 * needs no Kind filter: only Shoes can be held, and a Model cannot leave
 * Shoes while it is.
 *   ownerStore(variant) = shoeInventory.quantity - SUM(lended_shoes.quantity)
 */
export async function GET(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  try {
    // BRING BACK: your sellable store for the variant is <= 0 while a specific
    // borrower still holds some -> go get it from them. Grouped by borrower+variant.
    const bringBack = await db
      .select({
        borrowerId: LendedShoes.borrowerId,
        borrowerName: borrower.name,
        shoeInventoryId: shoeInventory.id,
        size: shoeInventory.size,
        quantity: shoeInventory.quantity,
        shoeId: shoes.id,
        color: shoes.color,
        modelName: shoeModels.modelName,
        held: sql<number>`SUM(${LendedShoes.quantity})`,
      })
      .from(LendedShoes)
      .innerJoin(shoeInventory, eq(LendedShoes.shoeInventoryId, shoeInventory.id))
      .innerJoin(shoes, eq(shoeInventory.shoeId, shoes.id))
      .innerJoin(shoeModels, eq(shoes.modelId, shoeModels.id))
      .innerJoin(borrower, eq(LendedShoes.borrowerId, borrower.id))
      .groupBy(
        LendedShoes.borrowerId,
        borrower.name,
        shoeInventory.id,
        shoeInventory.size,
        shoeInventory.quantity,
        shoes.id,
        shoes.color,
        shoeModels.modelName,
      )
      .having(
        and(
          sql`SUM(${LendedShoes.quantity}) > 0`,
          sql`${storeHeldStockSql(shoeInventory.id)} <= 0`,
        ),
      );

    // GIVE SOME: any variant you have >1 of that isn't currently lent to anyone
    // — Shoes only, the one Kind a Borrower can hold (ADR-0012).
    const give = await db
      .select({
        shoeInventoryId: shoeInventory.id,
        size: shoeInventory.size,
        quantity: shoeInventory.quantity,
        shoeId: shoes.id,
        color: shoes.color,
        modelName: shoeModels.modelName,
      })
      .from(shoeInventory)
      .innerJoin(shoes, eq(shoeInventory.shoeId, shoes.id))
      .innerJoin(shoeModels, eq(shoes.modelId, shoeModels.id))
      .where(
        and(
          eq(shoeModels.kind, "shoes"),
          sql`${shoeInventory.quantity} > 1`,
          sql`${totalLentSql(shoeInventory.id)} = 0`,
        ),
      )
      .orderBy(shoeModels.modelName, shoes.color, shoeInventory.size);

    const images = await primaryImageByShoeId();
    const withImage = <T extends { shoeId: string }>(row: T) => ({
      ...row,
      primaryImageUrl: images.get(row.shoeId) ?? null,
    });

    return Response.json({
      bringBack: bringBack.map(withImage),
      give: give.map(withImage),
    });
  } catch (error) {
    console.error("Error computing rebalance view:", error);
    return Response.json(
      { error: "Failed to compute rebalance view" },
      { status: 500 },
    );
  }
}
