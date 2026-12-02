import { db, type Executor } from "@/lib/db";
import {
  ImageNotifierTable,
  LendedShoes,
  arrivalItems,
  orderItems,
  shoeInventory,
  shoeModels,
  shoes,
  stockMovements,
  tillSaleLines,
} from "@/lib/schema";
import { count, eq, inArray } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import { parseSize, type SizeScale } from "./kinds";

/** A size row whose size is not on its Model's Size Scale (ADR-0012). */
export type OffScaleSize = {
  inventoryId: string;
  modelName: string;
  color: string;
  size: string;
  sizeScale: SizeScale;
  quantity: number;
  /**
   * What deleting the row would lose, in the owner's words: stock, or a row of
   * history that points at it. Empty means nothing — the row can go.
   */
  blockers: string[];
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

// Every table that points at shoe_inventory, and how a reference reads.
const REFERENCES: {
  table: PgTable;
  column: AnyPgColumn;
  describe: (n: number) => string;
}[] = [
  { table: orderItems, column: orderItems.shoeInventoryId, describe: (n) => `on ${plural(n, "order line")}` },
  { table: tillSaleLines, column: tillSaleLines.shoeInventoryId, describe: (n) => plural(n, "Till Sale line") },
  { table: arrivalItems, column: arrivalItems.shoeInventoryId, describe: (n) => `in ${plural(n, "arrivage line")}` },
  { table: stockMovements, column: stockMovements.shoeInventoryId, describe: (n) => plural(n, "Movement Ledger row") },
  { table: LendedShoes, column: LendedShoes.shoeInventoryId, describe: (n) => plural(n, "Borrower ledger row") },
  { table: ImageNotifierTable, column: ImageNotifierTable.shoeInventoryId, describe: (n) => plural(n, "gallery task") },
];

/**
 * Every size row whose size its Model's Size Scale does not have — written as
 * a range ("41/42") on Shoe EU, or anything off a fixed scale's list — with
 * what, if anything, stands in the way of deleting it.
 */
export async function findOffScaleSizes(exec: Executor = db): Promise<OffScaleSize[]> {
  const e = exec as typeof db;
  const rows = await e
    .select({
      inventoryId: shoeInventory.id,
      size: shoeInventory.size,
      quantity: shoeInventory.quantity,
      color: shoes.color,
      modelName: shoeModels.modelName,
      sizeScale: shoeModels.sizeScale,
    })
    .from(shoeInventory)
    .innerJoin(shoes, eq(shoeInventory.shoeId, shoes.id))
    .innerJoin(shoeModels, eq(shoes.modelId, shoeModels.id))
    .orderBy(shoeModels.modelName, shoes.color, shoeInventory.size);

  const offScale = rows.filter((row) => parseSize(row.sizeScale, row.size) !== row.size);
  if (offScale.length === 0) return [];
  const ids = offScale.map((row) => row.inventoryId);

  const blockers = new Map<string, string[]>(
    offScale.map((row) => [
      row.inventoryId,
      row.quantity !== 0 ? [`${plural(row.quantity, "piece")} in stock`] : [],
    ]),
  );
  for (const ref of REFERENCES) {
    const counts = await e
      .select({ inventoryId: ref.column, n: count() })
      .from(ref.table)
      .where(inArray(ref.column, ids))
      .groupBy(ref.column);
    for (const { inventoryId, n } of counts) {
      blockers.get(inventoryId as string)!.push(ref.describe(Number(n)));
    }
  }

  return offScale.map((row) => ({ ...row, blockers: blockers.get(row.inventoryId)! }));
}

/**
 * Deletes the off-scale size rows that hold no stock and that nothing points
 * at, and keeps the others for the owner to look at. A row with history is
 * never deleted: the history would go with it. Run it in a transaction so the
 * check and the delete see the same rows.
 */
export async function deleteOffScaleSizes(
  exec: Executor = db,
): Promise<{ deleted: OffScaleSize[]; kept: OffScaleSize[] }> {
  const found = await findOffScaleSizes(exec);
  const deleted = found.filter((row) => row.blockers.length === 0);
  const kept = found.filter((row) => row.blockers.length > 0);
  if (deleted.length) {
    await (exec as typeof db).delete(shoeInventory).where(
      inArray(
        shoeInventory.id,
        deleted.map((row) => row.inventoryId),
      ),
    );
  }
  return { deleted, kept };
}
