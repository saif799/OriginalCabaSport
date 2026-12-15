import { requireAdmin } from "@/lib/auth/guard";
import { db } from "@/lib/db";
import {
  arrivalItems,
  arrivals,
  shoeInventory,
  shoeModels,
  shoes,
} from "@/lib/schema";
import { eq } from "drizzle-orm";
import { getArrivalCosts } from "@/lib/arrivals/costs";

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
