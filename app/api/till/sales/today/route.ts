import { requireAdmin } from "@/lib/auth/guard";
import { repaidBeyondIfVoided } from "@/lib/customers/credit";
import { todaysTillSales } from "@/lib/till/read";

/**
 * Every Till Sale of today's shop day, by everyone, newest first. A credit
 * sale whose void would leave its Customer having repaid more than they owe
 * carries `repaidBeyondIfVoided`, for the void's warning (issue #44).
 */
export async function GET(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  try {
    const sales = await todaysTillSales();
    const beyond = await repaidBeyondIfVoided(
      sales
        .filter((sale) => !sale.voided)
        .map((sale) => ({
          id: sale.id,
          customerId: sale.customer?.id ?? null,
          creditPart: sale.creditPart,
        })),
    );
    return Response.json({
      sales: sales.map((sale) => ({
        ...sale,
        repaidBeyondIfVoided: beyond.get(sale.id) ?? 0,
      })),
    });
  } catch (error) {
    console.error("Failed to read today's sales:", error);
    return Response.json({ error: "Failed to read today's sales" }, { status: 500 });
  }
}
