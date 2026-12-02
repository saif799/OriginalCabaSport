import { currentActor, requireAdmin } from "@/lib/auth/guard";
import { voidRepayment } from "@/lib/customers/credit";
import { refusalResponse, revalidateCustomerPaths } from "@/lib/customers/http";

/**
 * Voids a Repayment, on any day: kept on record, marked, and the Debt goes back
 * up. This path has no entry in the page map on purpose, so only the Owner's
 * password Session reaches it (the Owner's PIN opens the Till alone).
 * `voidRepayment` refuses anyone but the Owner as a second layer: keep both.
 */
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
    const { repayment, debt } = await voidRepayment({ repaymentId: id, actor });
    revalidateCustomerPaths(repayment.customerId);
    return Response.json({ id: repayment.id, debt });
  } catch (error) {
    const refusal = refusalResponse(error);
    if (refusal) return refusal;
    console.error("Failed to void repayment:", error);
    return Response.json({ error: "Failed to void the repayment" }, { status: 500 });
  }
}
