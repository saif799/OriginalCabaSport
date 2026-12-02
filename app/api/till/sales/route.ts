import { currentActor, requireAdmin } from "@/lib/auth/guard";
import { revalidateStockPaths } from "@/lib/stock/revalidate";
import { isUuid, parseTillSaleDraft } from "@/lib/till/parse";
import { confirmTillSale } from "@/lib/till/tillSales";

/**
 * Confirm: records the Till Sale and takes its pieces out of stock. The body
 * never carries a List Price to store, a total or a Seller — the Seller is
 * whoever is signed in, and the rest the server works out. Repeating a Confirm
 * returns the first sale (200) and moves nothing.
 */
export async function POST(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  const draft = parseTillSaleDraft(await request.json().catch(() => null));
  if (
    !draft ||
    !isUuid(draft.id) ||
    (draft.customerId && !isUuid(draft.customerId)) ||
    draft.lines.some((line) => "inventoryId" in line && !isUuid(line.inventoryId))
  ) {
    return Response.json({ error: "Invalid sale" }, { status: 400 });
  }
  const actor = await currentActor();
  if (!actor) return Response.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const result = await confirmTillSale(draft, actor);
    if (!result.ok) {
      // A stale price is a conflict the screen resolves by showing fresh ones.
      const status = result.reason === "stale-price" ? 409 : 400;
      return Response.json(result, { status });
    }
    revalidateStockPaths();
    return Response.json(result);
  } catch (error) {
    console.error("Failed to confirm Till Sale:", error);
    return Response.json({ error: "Failed to confirm the sale" }, { status: 500 });
  }
}
