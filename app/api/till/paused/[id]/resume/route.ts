import { requireAdmin } from "@/lib/auth/guard";
import { getCustomer } from "@/lib/customers/customers";
import { describeSizes } from "@/lib/till/lookup";
import { isUuid } from "@/lib/till/parse";
import { resumePausedBasket } from "@/lib/till/pausedBaskets";

/**
 * Hands a Paused Basket to this Till, once: a second resume (another Till, a
 * double click) is told it is gone. Lines come back with today's price — none
 * is stored — and a size that no longer exists is dropped and counted.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  const { id } = await params;
  if (!isUuid(id)) return Response.json({ error: "Invalid Basket" }, { status: 400 });

  try {
    const paused = await resumePausedBasket(id);
    if (!paused) {
      return Response.json(
        { error: "That Basket was already resumed or cancelled on another Till." },
        { status: 404 },
      );
    }
    const { basket } = paused;
    const sizes = await describeSizes(
      basket.lines.flatMap((line) =>
        "inventoryId" in line ? [line.inventoryId] : [],
      ),
    );
    const lines = basket.lines.flatMap((line): object[] => {
      if (!("inventoryId" in line)) return [line];
      const size = sizes.find((s) => s.inventoryId === line.inventoryId);
      return size ? [{ ...line, size }] : [];
    });
    const customer = basket.customerId
      ? await getCustomer(basket.customerId)
      : null;
    return Response.json({
      id: paused.id,
      pausedBy: paused.pausedBy,
      basketDiscount: basket.basketDiscount,
      payment: basket.payment,
      cash: basket.cash,
      customer: customer
        ? { id: customer.id, name: customer.name, phone: customer.phone }
        : null,
      lines,
      dropped: basket.lines.length - lines.length,
    });
  } catch (error) {
    console.error("Failed to resume Paused Basket:", error);
    return Response.json({ error: "Failed to resume the Basket" }, { status: 500 });
  }
}
