import { currentActor, requireAdmin } from "@/lib/auth/guard";
import { takeRepayment } from "@/lib/customers/credit";
import { refusalResponse, revalidateCustomerPaths } from "@/lib/customers/http";
import { isUuid } from "@/lib/till/parse";

/**
 * Take a repayment, at the Till: `{ id, amount }`, the id minted by the screen
 * so a double press or a retry records one Repayment. Whoever is signed in
 * took it. A refusal answers 400 with the module's message and the Debt now.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  const { id: customerId } = await params;
  const body = (await request.json().catch(() => null)) as {
    id?: unknown;
    amount?: unknown;
  } | null;
  if (
    !body ||
    typeof body.id !== "string" ||
    !isUuid(body.id) ||
    typeof body.amount !== "number"
  ) {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }
  const actor = await currentActor();
  if (!actor) return Response.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const taken = await takeRepayment({
      id: body.id,
      customerId,
      amount: body.amount,
      actor,
    });
    revalidateCustomerPaths(customerId);
    return Response.json({
      id: taken.repayment.id,
      amount: taken.repayment.amount,
      debt: taken.debt,
      replay: taken.replay,
    });
  } catch (error) {
    const refusal = refusalResponse(error);
    if (refusal) return refusal;
    console.error("Failed to take repayment:", error);
    return Response.json({ error: "Failed to take the repayment" }, { status: 500 });
  }
}
