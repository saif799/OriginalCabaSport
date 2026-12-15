import { requireAdmin } from "@/lib/auth/guard";
import { db } from "@/lib/db";
import { shoeInventory, shoeModels, shoes } from "@/lib/schema";
import { resolveCost } from "@/lib/helpers";
import { findMalformedModelIds } from "@/lib/arrivals/validate";
import type { ModelColour } from "@/lib/arrivals/form";
import { asc, eq } from "drizzle-orm";

/**
 * One model's colours for the add-shoes form: `GET /api/shoes?modelId=<uuid>`.
 *
 * Archived colours are included (the form labels them) — withholding them is
 * what let a restock create a second Product of the same name. Quantities are
 * Physical Quantity, not Store-Held Stock: an arrivage adds to what exists,
 * wherever it is kept.
 */
export async function GET(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;

  const modelId = new URL(request.url).searchParams.get("modelId");
  if (!modelId || findMalformedModelIds([modelId]).length) {
    return Response.json({ error: "A valid modelId is required" }, { status: 400 });
  }

  try {
    const rows = await db
      .select({
        id: shoes.id,
        color: shoes.color,
        archived: shoes.archived,
        // Read-only, so the colour picker can be searched by the Label's number.
        productCode: shoes.productCode,
        size: shoeInventory.size,
        quantity: shoeInventory.quantity,
        // Cost pre-fills an Add Stock line (ADR-0017); only add-stock opens this.
        colourCost: shoes.cost,
        modelCost: shoeModels.cost,
        sizeCost: shoeInventory.cost,
      })
      .from(shoes)
      .innerJoin(shoeModels, eq(shoes.modelId, shoeModels.id))
      .leftJoin(shoeInventory, eq(shoeInventory.shoeId, shoes.id))
      .where(eq(shoes.modelId, modelId))
      .orderBy(asc(shoes.archived), asc(shoes.color));

    const colours = new Map<string, ModelColour>();
    for (const row of rows) {
      let colour = colours.get(row.id);
      if (!colour) {
        colour = {
          id: row.id,
          color: row.color,
          archived: row.archived,
          productCode: row.productCode,
          sizes: [],
          cost: resolveCost(row.modelCost, row.colourCost, null),
        };
        colours.set(row.id, colour);
      }
      if (row.size != null) {
        colour.sizes.push({
          size: row.size,
          quantity: row.quantity ?? 0,
          cost: row.sizeCost ?? null,
        });
      }
    }

    return Response.json(Array.from(colours.values()));
  } catch (error) {
    console.error("Failed to fetch colours:", error);
    return Response.json({ error: "Failed to fetch colours" }, { status: 500 });
  }
}
