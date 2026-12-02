import { requireAdmin } from "@/lib/auth/guard";
import { isUuid } from "@/lib/till/parse";
import { discardPausedBasket } from "@/lib/till/pausedBaskets";

/** Throws a Paused Basket away. */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  const { id } = await params;
  if (!isUuid(id)) return Response.json({ error: "Invalid Basket" }, { status: 400 });

  try {
    const gone = await discardPausedBasket(id);
    if (!gone) {
      return Response.json(
        { error: "That Basket was already resumed or cancelled on another Till." },
        { status: 404 },
      );
    }
    return Response.json({ success: true });
  } catch (error) {
    console.error("Failed to discard Paused Basket:", error);
    return Response.json({ error: "Failed to cancel the Basket" }, { status: 500 });
  }
}
