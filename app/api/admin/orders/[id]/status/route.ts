import { NextResponse } from "next/server";
import { currentActor, requireAdmin } from "@/lib/auth/guard";
import { overrideStatus } from "@/lib/orders/overrideStatus";
import { getAllStatusGroups } from "@/lib/orders/status";
import { revalidateStockPaths } from "@/lib/stock/revalidate";
import { db } from "@/lib/db";
import { ordersTable } from "@/lib/schema";
import { eq } from "drizzle-orm";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  const { id } = await params;
  if (!id) {
    return NextResponse.json({ error: "Order ID is required" }, { status: 400 });
  }

  try {
    const [order] = await db
      .select({
        id: ordersTable.id,
        statusId: ordersTable.statusId,
      })
      .from(ordersTable)
      .where(eq(ordersTable.id, id))
      .limit(1);

    if (!order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    const statuses = await getAllStatusGroups();

    return NextResponse.json({
      currentStatusId: order.statusId,
      statuses,
    });
  } catch (error) {
    return NextResponse.json(
      { error: `Failed to load order status: ${(error as Error).message}` },
      { status: 500 },
    );
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  const { id } = await params;
  if (!id) {
    return NextResponse.json({ error: "Order ID is required" }, { status: 400 });
  }

  try {
    const body = await request.json();
    const { targetStatusId } = body;

    const result = await overrideStatus(
      { orderId: id, targetStatusId },
      { actor: await currentActor() },
    );

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    revalidateStockPaths(result.borrowerId ?? undefined);
    return NextResponse.json({
      ok: true,
      orderId: result.orderId,
      newStatusId: result.newStatusId,
    });
  } catch (error) {
    return NextResponse.json(
      { error: `Failed to override status: ${(error as Error).message}` },
      { status: 500 },
    );
  }
}
