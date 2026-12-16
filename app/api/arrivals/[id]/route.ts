import { revalidatePath } from "next/cache";
import { currentActor, requireAdmin } from "@/lib/auth/guard";
import { db, txClient } from "@/lib/db";
import {
  arrivalItems,
  arrivals,
  shoeInventory,
  shoeModels,
  shoes,
} from "@/lib/schema";
import { eq } from "drizzle-orm";
import { getArrivalCosts } from "@/lib/arrivals/costs";
import {
  deleteArrival,
  removeLine,
  setLineQuantity,
  updateArrivalDetails,
  type EditResult,
} from "@/lib/arrivals/edit";
import { ArrivalError, ArrivalNotFound } from "@/lib/arrivals/saveArrival";
import { revalidateStockPaths } from "@/lib/stock/revalidate";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  try {
    const { id } = await params;

    const [arrival] = await db
      .select()
      .from(arrivals)
      .where(eq(arrivals.id, id))
      .limit(1);

    if (!arrival) {
      return Response.json({ error: "Arrival not found" }, { status: 404 });
    }

    const items = await db
      .select({
        id: arrivalItems.id,
        received: arrivalItems.quantity,
        cost: arrivalItems.cost,
        inventoryId: shoeInventory.id,
        size: shoeInventory.size,
        currentStock: shoeInventory.quantity,
        shoeId: shoes.id,
        color: shoes.color,
        modelName: shoeModels.modelName,
      })
      .from(arrivalItems)
      .innerJoin(
        shoeInventory,
        eq(arrivalItems.shoeInventoryId, shoeInventory.id),
      )
      .innerJoin(shoes, eq(shoeInventory.shoeId, shoes.id))
      .innerJoin(shoeModels, eq(shoes.modelId, shoeModels.id))
      .where(eq(arrivalItems.arrivalId, id));

    // Cost rides here because only the Arrivages page opens this route.
    return Response.json({ ...arrival, items, costLines: await getArrivalCosts(id) });
  } catch (error) {
    console.error("Failed to fetch arrival:", error);
    return Response.json(
      { error: "Failed to fetch arrival" },
      { status: 500 },
    );
  }
}

function editFailed(error: unknown, what: string): Response {
  if (error instanceof ArrivalNotFound) {
    return Response.json({ error: error.message }, { status: 404 });
  }
  if (error instanceof ArrivalError) {
    return Response.json({ error: error.message }, { status: 400 });
  }
  console.error(`Failed to ${what}:`, error);
  return Response.json({ error: `Failed to ${what}` }, { status: 500 });
}

/**
 * Corrects an arrivage that was recorded wrongly (ADR-0018), one change a
 * call: `details` (reference and note), `set-quantity` of a line, or
 * `remove-line`. Stock moves by the difference.
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  try {
    const { id } = await params;
    const body = await request.json().catch(() => null);
    const actor = await currentActor();

    let result: EditResult = { floored: 0 };
    switch (body?.op) {
      case "details":
        await txClient().transaction((tx) =>
          updateArrivalDetails(id, { reference: body.reference, note: body.note }, tx),
        );
        revalidatePath("/admin/arrivals");
        return Response.json({ success: true, floored: 0 });
      case "set-quantity":
        result = await txClient().transaction((tx) =>
          setLineQuantity(id, String(body.itemId ?? ""), body.quantity, tx, actor),
        );
        break;
      case "remove-line":
        result = await txClient().transaction((tx) =>
          removeLine(id, String(body.itemId ?? ""), tx, actor),
        );
        break;
      default:
        return Response.json({ error: "Unknown change" }, { status: 400 });
    }

    revalidateStockPaths();
    return Response.json({ success: true, ...result });
  } catch (error) {
    return editFailed(error, "correct the arrivage");
  }
}

/**
 * Deletes the arrivage and takes every piece it recorded back out of stock.
 * Owner only: left out of the page map on purpose.
 */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  try {
    const { id } = await params;
    const actor = await currentActor();
    const result = await txClient().transaction((tx) => deleteArrival(id, tx, actor));
    revalidateStockPaths();
    return Response.json({ success: true, ...result });
  } catch (error) {
    return editFailed(error, "delete the arrivage");
  }
}
