/**
 * What a Labels page print request turns into (issue #48): a batch of colours,
 * each with a count, becomes the Labels to print, in batch order. It reads and
 * records nothing else — printing leaves no history.
 *
 * What a Label says and how it is drawn stay in `label.ts`.
 */
import { asc, eq, inArray, sql } from "drizzle-orm";

import { db, type Executor } from "@/lib/db";
import { arrivalItems, arrivals, shoeInventory, shoeModels, shoes } from "@/lib/schema";
import { batchProblem } from "./copies";
import { labelFor, renderLabels, type Label } from "./label";

export type BatchLine = { shoeId: string; copies: number };

export type BatchRefusal =
  | { kind: "invalid"; message: string }
  | { kind: "unknown-colour"; shoeIds: string[] }
  | {
      kind: "no-product-code";
      colours: { shoeId: string; modelName: string; color: string }[];
    };

export type BatchResult<T> = ({ ok: true } & T) | { ok: false; refusal: BatchRefusal };

/** The batch's Labels, each repeated its count, in batch order. */
export async function labelsForBatch(
  lines: readonly BatchLine[],
  exec: Executor = db,
): Promise<BatchResult<{ labels: Label[] }>> {
  const problem = batchProblem(lines);
  if (problem) return { ok: false, refusal: { kind: "invalid", message: problem } };

  const ids = [...new Set(lines.map((line) => line.shoeId))];
  const rows = await (exec as typeof db)
    .select({
      id: shoes.id,
      color: shoes.color,
      priceOverride: shoes.priceOverride,
      productCode: shoes.productCode,
      modelName: shoeModels.modelName,
      basePrice: shoeModels.basePrice,
    })
    .from(shoes)
    .innerJoin(shoeModels, eq(shoes.modelId, shoeModels.id))
    .where(inArray(shoes.id, ids));
  const byId = new Map(rows.map((row) => [row.id, row]));

  const unknown = ids.filter((id) => !byId.has(id));
  if (unknown.length > 0) {
    return { ok: false, refusal: { kind: "unknown-colour", shoeIds: unknown } };
  }
  const uncoded = ids
    .map((id) => byId.get(id)!)
    .filter((row) => row.productCode === null)
    .map((row) => ({ shoeId: row.id, modelName: row.modelName, color: row.color }));
  if (uncoded.length > 0) {
    return { ok: false, refusal: { kind: "no-product-code", colours: uncoded } };
  }

  const labels = lines.flatMap(({ shoeId, copies }) => {
    const row = byId.get(shoeId)!;
    const label = labelFor(row, row);
    return Array.from({ length: copies }, () => label);
  });
  return { ok: true, labels };
}

/** The batch as one PDF, a 40 × 35 mm page per Label. */
export async function batchPdf(
  lines: readonly BatchLine[],
  exec: Executor = db,
): Promise<BatchResult<{ pdf: Uint8Array }>> {
  const result = await labelsForBatch(lines, exec);
  if (!result.ok) return result;
  return { ok: true, pdf: await renderLabels(result.labels) };
}

export type ArrivalBatchLine = {
  shoeId: string;
  modelName: string;
  color: string;
  /** Pieces received of this colour, every size added up: the arrivage's snapshot. */
  received: number;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * An arrivage's colours, each at the pieces received, by Model then colour.
 * Null for an arrivage that does not exist.
 *
 * Not in the order received: `saveArrival` writes every line in one insert, so
 * they share one `created_at`, and no other column records an order.
 */
export async function arrivalBatch(
  arrivalId: string,
  exec: Executor = db,
): Promise<ArrivalBatchLine[] | null> {
  if (!UUID.test(arrivalId)) return null;
  const run = exec as typeof db;
  const [arrival] = await run
    .select({ id: arrivals.id })
    .from(arrivals)
    .where(eq(arrivals.id, arrivalId));
  if (!arrival) return null;

  return run
    .select({
      shoeId: shoes.id,
      modelName: shoeModels.modelName,
      color: shoes.color,
      received: sql<number>`sum(${arrivalItems.quantity})`.mapWith(Number),
    })
    .from(arrivalItems)
    .innerJoin(shoeInventory, eq(arrivalItems.shoeInventoryId, shoeInventory.id))
    .innerJoin(shoes, eq(shoeInventory.shoeId, shoes.id))
    .innerJoin(shoeModels, eq(shoes.modelId, shoeModels.id))
    .where(eq(arrivalItems.arrivalId, arrivalId))
    .groupBy(shoes.id, shoeModels.modelName, shoes.color)
    .orderBy(asc(shoeModels.modelName), asc(shoes.color), asc(shoes.id));
}
