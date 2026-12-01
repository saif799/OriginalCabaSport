import { db, txClient, type Executor } from "@/lib/db";
import { echangeReturns, orderItems, ordersTable, stautsGroupsTable } from "@/lib/schema";
import { applyMovement } from "@/lib/stock/movement";
import type { Actor } from "@/lib/auth/actor";
import {
  CANCELED_STATUS_ID,
  RESOLVED_STATUS_IDS,
  RETURNED_STATUS_ID,
} from "@/lib/orders/status";
import { eq } from "drizzle-orm";

export type OverrideStatusInput = {
  orderId: string;
  targetStatusId: string;
};

export type OverrideStatusResult =
  | { ok: true; orderId: string; newStatusId: string; borrowerId: string | null }
  | { ok: false; status: number; error: string };

export type OverrideStatusDeps = {
  /** Who to name on the Stock Movements; nobody when omitted. */
  actor?: Actor | null;
  exec?: Executor;
};

function reject(status: number, error: string): OverrideStatusResult {
  return { ok: false, status, error };
}

export async function overrideStatus(
  input: OverrideStatusInput,
  deps: OverrideStatusDeps = {},
): Promise<OverrideStatusResult> {
  const { orderId, targetStatusId } = input;
  if (!orderId) return reject(400, "Order ID is required.");
  if (!targetStatusId) return reject(400, "Target status ID is required.");

  const readExec = (deps.exec ?? db) as typeof db;

  const [order] = await readExec
    .select({
      id: ordersTable.id,
      statusId: ordersTable.statusId,
      borrowerId: ordersTable.borrowerId,
      type: ordersTable.type,
    })
    .from(ordersTable)
    .where(eq(ordersTable.id, orderId))
    .limit(1);

  if (!order) {
    return reject(404, "Order not found.");
  }

  if (order.statusId === targetStatusId) {
    return { ok: true, orderId, newStatusId: targetStatusId, borrowerId: order.borrowerId };
  }

  // Guard against backward transitions from terminal states
  if (RESOLVED_STATUS_IDS.includes(order.statusId)) {
    return reject(
      400,
      "Cannot transition an order from a terminal status (Delivered, Returned, or Cancelled).",
    );
  }

  // Échanges cannot be manually marked as Delivered because ADR-0009 requires
  // the Delivery Leg (T-EXCH) to confirm the swap happened before restocking the Returned Pair.
  if (order.type === 2 && targetStatusId === "830826fd-80f5-4a29-829b-6421264c7695") {
    return reject(
      400,
      "Échange delivery must be resolved by courier sync from both exchange legs (ADR-0009).",
    );
  }

  // Validate targetStatusId exists
  const [targetGroup] = await readExec
    .select({ id: stautsGroupsTable.id, name: stautsGroupsTable.name })
    .from(stautsGroupsTable)
    .where(eq(stautsGroupsTable.id, targetStatusId))
    .limit(1);

  if (!targetGroup) {
    return reject(400, "Target status does not exist.");
  }

  const items = await readExec
    .select({
      inventoryId: orderItems.shoeInventoryId,
      quantity: orderItems.quantity,
    })
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId));

  async function persist(exec: Executor) {
    const e = exec as typeof db;

    await e
      .update(ordersTable)
      .set({ statusId: targetStatusId })
      .where(eq(ordersTable.id, orderId));

    if (targetStatusId === CANCELED_STATUS_ID) {
      await e.delete(echangeReturns).where(eq(echangeReturns.echangeId, orderId));
      if (items.length > 0) {
        await applyMovement(
          {
            reason: "cancel",
            actor: deps.actor ?? null,
            items,
            borrowerId: order.borrowerId ?? undefined,
            orderId,
          },
          exec,
        );
      }
    } else if (targetStatusId === RETURNED_STATUS_ID) {
      // If an Échange is refused/returned, Outgoing Pairs return to stock and links are cleared
      if (order.type === 2) {
        await e.delete(echangeReturns).where(eq(echangeReturns.echangeId, orderId));
      }
      if (items.length > 0) {
        await applyMovement(
          {
            reason: "retour",
            actor: deps.actor ?? null,
            items,
            borrowerId: order.borrowerId ?? undefined,
            orderId,
          },
          exec,
        );
      }
    }
  }

  try {
    if (deps.exec) {
      await persist(deps.exec);
    } else {
      await txClient().transaction((tx) => persist(tx));
    }
    return { ok: true, orderId, newStatusId: targetStatusId, borrowerId: order.borrowerId };
  } catch (error) {
    return reject(500, `Failed to override status: ${(error as Error).message}`);
  }
}
