import { currentActor, getSession, requireAdmin } from "@/lib/auth/guard";
import { canOpen } from "@/lib/auth/pages";
import { txClient } from "@/lib/db";
import { listArrivals } from "@/lib/arrivals/costs";
import { revalidateStockPaths } from "@/lib/stock/revalidate";
import { ArrivalError, ArrivalNotFound, saveArrival } from "@/lib/arrivals/saveArrival";

export async function GET(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  try {
    const rows = await listArrivals();

    return Response.json(rows);
  } catch (error) {
    console.error("Failed to fetch arrivals:", error);
    return Response.json(
      { error: "Failed to fetch arrivals" },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  try {
    const body = await request.json();

    // Adding lines to an arrivage already saved corrects it (ADR-0018): that
    // takes the Arrivages page as well as Add Stock.
    if (body?.arrivalId !== undefined) {
      const session = await getSession();
      if (!session || !canOpen(session.access, ["arrivals"])) {
        return Response.json({ error: "Not allowed" }, { status: 403 });
      }
    }

    // Reads included: the duplicate guard has to see the same colours the
    // inserts will sit beside. An arrivage never writes a price — that belongs
    // to the model (ADR-0002).
    const actor = await currentActor();
    const { arrivalId, created } = await txClient().transaction((tx) =>
      saveArrival(
        {
          arrivalId: body?.arrivalId,
          reference: body?.reference,
          note: body?.note,
          lines: body?.lines,
        },
        tx,
        actor,
      ),
    );

    revalidateStockPaths();
    return Response.json({ success: true, arrivalId, created });
  } catch (error) {
    if (error instanceof ArrivalNotFound) {
      return Response.json({ error: error.message }, { status: 404 });
    }
    if (error instanceof ArrivalError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    console.error("Failed to save arrival:", error);
    return Response.json({ error: "Failed to save arrival" }, { status: 500 });
  }
}
