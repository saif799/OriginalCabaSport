import { requireAdmin } from "@/lib/auth/guard";
import {
  coloursOfModel,
  findByProductCode,
  findColourById,
  searchTill,
} from "@/lib/till/lookup";

/**
 * The Till's item lookup: `?code=123456` a Label's Product Code, `?q=…` a name
 * search, `?id=…` one colour (a Model's other colour, opened from the panel),
 * `?model=…` every colour of a Model, archived too (the Labels page's picker).
 * Always `{ colours: [...] }`: one for a code or an id, none when nothing fits.
 */
export async function GET(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  const params = new URL(request.url).searchParams;
  try {
    const code = params.get("code");
    if (code !== null) {
      const colour = await findByProductCode(code);
      return Response.json({ colours: colour ? [colour] : [] });
    }
    const model = params.get("model");
    if (model !== null) {
      return Response.json({ colours: await coloursOfModel(model) });
    }
    const id = params.get("id");
    if (id !== null) {
      const colour = await findColourById(id);
      return Response.json({ colours: colour ? [colour] : [] });
    }
    return Response.json({ colours: await searchTill(params.get("q") ?? "") });
  } catch (error) {
    console.error("Till lookup failed:", error);
    return Response.json({ error: "Lookup failed" }, { status: 500 });
  }
}
