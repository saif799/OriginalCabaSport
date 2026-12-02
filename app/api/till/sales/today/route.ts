import { requireAdmin } from "@/lib/auth/guard";
import { todaysTillSales } from "@/lib/till/read";

/** Every Till Sale of today's shop day, by everyone, newest first. */
export async function GET(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  try {
    return Response.json({ sales: await todaysTillSales() });
  } catch (error) {
    console.error("Failed to read today's sales:", error);
    return Response.json({ error: "Failed to read today's sales" }, { status: 500 });
  }
}
