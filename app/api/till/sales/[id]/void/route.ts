import { currentActor, requireAdmin } from "@/lib/auth/guard";
import { revalidateCustomerPaths } from "@/lib/customers/http";
import { revalidateStockPaths } from "@/lib/stock/revalidate";
import { voidTillSale } from "@/lib/till/tillSales";

const REFUSALS = {
  "not-found": [404, "That sale does not exist."],
  "not-today": [409, "Only today's sales can be voided."],
  "already-voided": [409, "That sale is already voided."],
} as const;

/** Voids one of today's sales: kept on record, its pieces back in stock. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  const { id } = await params;
  const actor = await currentActor();
  if (!actor) return Response.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const result = await voidTillSale(id, actor);
    if (!result.ok) {
      const [status, error] = REFUSALS[result.reason];
      return Response.json({ error, reason: result.reason }, { status });
    }
    revalidateStockPaths();
    // A voided sale's Credit Part leaves its Customer's Debt.
    revalidateCustomerPaths();
    return Response.json(result);
  } catch (error) {
    console.error("Failed to void Till Sale:", error);
    return Response.json({ error: "Failed to void the sale" }, { status: 500 });
  }
}
