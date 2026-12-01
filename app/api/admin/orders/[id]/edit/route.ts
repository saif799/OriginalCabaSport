import { NextResponse } from "next/server";
import { currentActor, requireAdmin } from "@/lib/auth/guard";
import {
  editOrder,
  getEditOrderStart,
  type EditOrderDraft,
} from "@/lib/orders/editOrder";
import { revalidateStockPaths } from "@/lib/stock/revalidate";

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
    const data = await getEditOrderStart(id);
    return NextResponse.json(data);
  } catch (error) {
    return NextResponse.json(
      { error: `Failed to load order: ${(error as Error).message}` },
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
    const body = (await request.json()) as Omit<EditOrderDraft, "orderId">;
    const result = await editOrder(
      { ...body, orderId: id },
      { actor: await currentActor() },
    );

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    revalidateStockPaths();
    return NextResponse.json({ ok: true, orderId: result.orderId });
  } catch (error) {
    return NextResponse.json(
      { error: `Failed to edit order: ${(error as Error).message}` },
      { status: 500 },
    );
  }
}
