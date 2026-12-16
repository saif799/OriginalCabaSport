import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/guard";
import { txClient } from "@/lib/db";
import { correctArrivalCosts } from "@/lib/arrivals/costs";
import { ArrivalError, ArrivalNotFound } from "@/lib/arrivals/saveArrival";

/**
 * Corrects an arrivage's costs (ADR-0017). On a colour's latest arrivage the
 * catalog Cost follows; an older one changes only itself. Never a sale.
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  try {
    const { id } = await params;
    const body = await request.json();
    await txClient().transaction((tx) =>
      correctArrivalCosts(
        { arrivalId: id, lines: Array.isArray(body?.lines) ? body.lines : [] },
        tx,
      ),
    );
    revalidatePath("/admin/arrivals");
    revalidatePath("/admin/add-shoes");
    revalidatePath("/admin/products");
    return Response.json({ success: true });
  } catch (error) {
    if (error instanceof ArrivalNotFound) {
      return Response.json({ error: error.message }, { status: 404 });
    }
    if (error instanceof ArrivalError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    console.error("Failed to correct arrival costs:", error);
    return Response.json({ error: "Failed to correct the costs" }, { status: 500 });
  }
}
