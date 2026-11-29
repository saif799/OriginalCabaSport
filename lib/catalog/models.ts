import { db, type Executor } from "@/lib/db";
import {
  LendedShoes,
  orderItems,
  ordersTable,
  shoeInventory,
  shoeModels,
  shoes,
} from "@/lib/schema";
import { RESOLVED_STATUS_IDS } from "@/lib/orders/status";
import { and, eq, gt, isNotNull, notInArray, sql } from "drizzle-orm";
import type { Kind, SizeScale } from "./kinds";

export type Reclassification = { kind?: Kind; sizeScale?: SizeScale };

/**
 * Why a Model's Kind or Size Scale cannot change as asked — or null when it
 * can (ADR-0012). Asking for the value it already has is never refused.
 *
 * - **Kind** changes at any time, except away from Shoes while a Borrower holds
 *   any piece of the Model, or while a Borrower's order of it is still on its
 *   way — its cancel or retour would put the piece back at the Borrower. Only
 *   Shoes can sit at a Borrower.
 * - **Size Scale** changes only while no size of the Model holds a piece. The
 *   owner's rule is "while it has no sizes yet; after that, correct the stock
 *   to zero first" — so sizes already at zero do not block it. They keep their
 *   old spelling, and the Add Stock grid stops offering them.
 */
export async function reclassificationBlocker(
  modelId: string,
  patch: Reclassification,
  exec: Executor = db,
): Promise<{ status: 404 | 409; error: string } | null> {
  const e = exec as typeof db;
  const [model] = await e
    .select({
      modelName: shoeModels.modelName,
      kind: shoeModels.kind,
      sizeScale: shoeModels.sizeScale,
    })
    .from(shoeModels)
    .where(eq(shoeModels.id, modelId))
    .limit(1);
  if (!model) return { status: 404, error: "Model not found" };

  if (patch.kind !== undefined && patch.kind !== model.kind && model.kind === "shoes") {
    // Holdings are per Borrower and size, so one Borrower's positive balance
    // is never hidden by another's.
    const [held] = await e
      .select({ borrowerId: LendedShoes.borrowerId })
      .from(LendedShoes)
      .innerJoin(shoeInventory, eq(LendedShoes.shoeInventoryId, shoeInventory.id))
      .innerJoin(shoes, eq(shoeInventory.shoeId, shoes.id))
      .where(eq(shoes.modelId, modelId))
      .groupBy(LendedShoes.borrowerId, LendedShoes.shoeInventoryId)
      .having(sql`SUM(${LendedShoes.quantity}) > 0`)
      .limit(1);
    if (held) {
      return {
        status: 409,
        error: `A Borrower still holds pieces of ${model.modelName} — bring them back before changing its Kind.`,
      };
    }

    const [inFlight] = await e
      .select({ orderId: ordersTable.id })
      .from(ordersTable)
      .innerJoin(orderItems, eq(orderItems.orderId, ordersTable.id))
      .innerJoin(shoeInventory, eq(orderItems.shoeInventoryId, shoeInventory.id))
      .innerJoin(shoes, eq(shoeInventory.shoeId, shoes.id))
      .where(
        and(
          eq(shoes.modelId, modelId),
          isNotNull(ordersTable.borrowerId),
          notInArray(ordersTable.statusId, [...RESOLVED_STATUS_IDS]),
        ),
      )
      .limit(1);
    if (inFlight) {
      return {
        status: 409,
        error: `A Borrower's order of ${model.modelName} is still on its way (${inFlight.orderId}) — wait until it is delivered, returned or cancelled before changing its Kind.`,
      };
    }
  }

  if (patch.sizeScale !== undefined && patch.sizeScale !== model.sizeScale) {
    const [stocked] = await e
      .select({ id: shoeInventory.id })
      .from(shoeInventory)
      .innerJoin(shoes, eq(shoeInventory.shoeId, shoes.id))
      .where(and(eq(shoes.modelId, modelId), gt(shoeInventory.quantity, 0)))
      .limit(1);
    if (stocked) {
      return {
        status: 409,
        error: `${model.modelName} still has pieces in stock — its Size Scale can only change while it has none, so correct its stock to zero first.`,
      };
    }
  }

  return null;
}
