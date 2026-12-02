import { currentActor, requireAdmin } from "@/lib/auth/guard";
import { isUuid, parsePausedBasket } from "@/lib/till/parse";
import { listPausedBaskets, pauseBasket } from "@/lib/till/pausedBaskets";

/** Every Paused Basket in the shop today, newest first. */
export async function GET(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  try {
    const baskets = await listPausedBaskets();
    return Response.json({
      baskets: baskets.map((b) => ({
        id: b.id,
        pausedAt: b.pausedAt,
        pausedBy: b.pausedBy,
        pieces: b.basket.lines.reduce((n, line) => n + line.quantity, 0),
      })),
    });
  } catch (error) {
    console.error("Failed to list Paused Baskets:", error);
    return Response.json({ error: "Failed to list Paused Baskets" }, { status: 500 });
  }
}

/** Sets a Basket aside under its own id; moves no stock, takes no Sale Number. */
export async function POST(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  const input = parsePausedBasket(await request.json().catch(() => null));
  if (!input || !isUuid(input.id)) {
    return Response.json({ error: "Invalid Basket" }, { status: 400 });
  }
  const actor = await currentActor();
  if (!actor) return Response.json({ error: "Unauthorized" }, { status: 401 });

  try {
    await pauseBasket(input, actor);
    return Response.json({ success: true });
  } catch (error) {
    console.error("Failed to pause Basket:", error);
    return Response.json({ error: "Failed to pause the Basket" }, { status: 500 });
  }
}
