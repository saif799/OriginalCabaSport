import { db, type Executor } from "@/lib/db";
import { arrivalItems, arrivals, shoeInventory, shoeModels, shoes } from "@/lib/schema";
import { compareSizes } from "@/lib/catalog/kinds";
import { and, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { ArrivalError, parseCost, writeLastCostPaid } from "./saveArrival";

/**
 * An Arrivage's costs after it was saved (ADR-0017): its Total Cost, the costs
 * it shows, and correcting them. Read by /admin/arrivals only: Cost never goes
 * to a page that doesn't show it.
 */

export type ArrivalSummary = {
  id: string;
  reference: string | null;
  note: string | null;
  createdAt: Date;
  variantCount: number;
  totalPairs: number;
  /** Σ pieces × Arrivage Cost over the sizes that have one; null when none has. */
  totalCost: number | null;
  /** No size was left blank, so the Total Cost is the whole bill. */
  complete: boolean;
};

/** Every arrivage, newest first, with its Total Cost. */
export async function listArrivals(exec: Executor = db): Promise<ArrivalSummary[]> {
  const rows = await (exec as typeof db)
    .select({
      id: arrivals.id,
      reference: arrivals.reference,
      note: arrivals.note,
      createdAt: arrivals.createdAt,
      variantCount: sql<number>`count(${arrivalItems.id})`.mapWith(Number),
      totalPairs: sql<number>`coalesce(sum(${arrivalItems.quantity}), 0)`.mapWith(Number),
      costed: sql<number>`count(${arrivalItems.cost})`.mapWith(Number),
      totalCost: sql<number | null>`sum(${arrivalItems.quantity} * ${arrivalItems.cost})`.mapWith(
        (v) => (v === null ? null : Number(v)),
      ),
    })
    .from(arrivals)
    .leftJoin(arrivalItems, eq(arrivalItems.arrivalId, arrivals.id))
    .groupBy(arrivals.id)
    .orderBy(desc(arrivals.createdAt));

  return rows.map(({ costed, ...row }) => ({
    ...row,
    complete: row.variantCount > 0 && costed === row.variantCount,
  }));
}

export type ArrivalCostLine = {
  shoeId: string;
  modelName: string;
  color: string;
  /** The line's Cost: the one most of its sizes carry; null when all are blank. */
  cost: number | null;
  sizes: { inventoryId: string; size: string; quantity: number; cost: number | null }[];
};

/** One arrivage's lines with their costs, as the correction form shows them. */
export async function getArrivalCosts(
  arrivalId: string,
  exec: Executor = db,
): Promise<ArrivalCostLine[]> {
  const rows = await (exec as typeof db)
    .select({
      shoeId: shoes.id,
      modelName: shoeModels.modelName,
      color: shoes.color,
      inventoryId: shoeInventory.id,
      size: shoeInventory.size,
      quantity: arrivalItems.quantity,
      cost: arrivalItems.cost,
    })
    .from(arrivalItems)
    .innerJoin(shoeInventory, eq(arrivalItems.shoeInventoryId, shoeInventory.id))
    .innerJoin(shoes, eq(shoeInventory.shoeId, shoes.id))
    .innerJoin(shoeModels, eq(shoes.modelId, shoeModels.id))
    .where(eq(arrivalItems.arrivalId, arrivalId))
    .orderBy(shoeModels.modelName, shoes.color);

  const lines = new Map<string, ArrivalCostLine>();
  for (const { inventoryId, size, quantity, cost, ...colour } of rows) {
    const line = lines.get(colour.shoeId) ?? { ...colour, cost: null, sizes: [] };
    line.sizes.push({ inventoryId, size, quantity, cost });
    lines.set(colour.shoeId, line);
  }
  for (const line of lines.values()) {
    line.sizes.sort((a, b) => compareSizes(a.size, b.size));
    line.cost = modalCost(line.sizes.map((s) => s.cost));
  }
  return Array.from(lines.values());
}

/** The Cost most sizes carry (the first such, on a tie); null when every size is blank. */
function modalCost(costs: (number | null)[]): number | null {
  const counts = new Map<number, number>();
  for (const cost of costs) if (cost !== null) counts.set(cost, (counts.get(cost) ?? 0) + 1);
  let best: number | null = null;
  for (const [cost, count] of counts) if (best === null || count > counts.get(best)!) best = cost;
  return best;
}

export type CostCorrection = {
  arrivalId: string;
  lines: {
    shoeId: string;
    /** The line's Cost; blank (null) leaves its sizes with no cost. */
    cost: unknown;
    /** Sizes given a Cost apart from the line's. Every other size takes the line's. */
    sizes?: { inventoryId: string; cost: unknown }[];
  }[];
};

/**
 * Corrects an arrivage's costs. Each colour named is rewritten the way a save
 * writes it; for a colour whose latest arrivage this is, the catalog is
 * rewritten too, the way a save does (a blank line writes nothing). An older
 * arrivage changes only itself. Quantities and Sold Costs are never touched.
 * Runs on `exec` whole: the route passes a transaction.
 */
export async function correctArrivalCosts(
  { arrivalId, lines }: CostCorrection,
  exec: Executor,
): Promise<void> {
  const e = exec as typeof db;
  const [arrival] = await e
    .select({ id: arrivals.id, createdAt: arrivals.createdAt })
    .from(arrivals)
    .where(eq(arrivals.id, arrivalId));
  if (!arrival) throw new ArrivalError("This arrivage no longer exists");

  const onArrival = await getArrivalCosts(arrivalId, exec);
  const byShoe = new Map(onArrival.map((line) => [line.shoeId, line]));

  const plans = lines.map((line) => {
    const known = byShoe.get(line.shoeId);
    if (!known) throw new ArrivalError("That colour is not on this arrivage");
    const cost = parseCost(line.cost);
    const own = new Map<string, number>();
    for (const size of line.sizes ?? []) {
      const onLine = known.sizes.find((s) => s.inventoryId === size.inventoryId);
      if (!onLine) throw new ArrivalError("That size is not on this arrivage");
      const value = parseCost(size.cost);
      if (value === null || value === cost) continue;
      if (cost === null) {
        throw new ArrivalError(
          `Size ${onLine.size} has its own Cost on a line with none: give the line a Cost first`,
        );
      }
      own.set(size.inventoryId, value);
    }
    return { known, cost, own };
  });

  for (const { known, cost, own } of plans) {
    for (const size of known.sizes) {
      await e
        .update(arrivalItems)
        .set({ cost: own.get(size.inventoryId) ?? cost })
        .where(
          and(
            eq(arrivalItems.arrivalId, arrivalId),
            eq(arrivalItems.shoeInventoryId, size.inventoryId),
          ),
        );
    }
  }

  const costed = plans.filter((p) => p.cost !== null);
  if (costed.length === 0) return;

  // A colour whose latest arrivage this is: no later arrivage received any of its sizes.
  const later = await e
    .selectDistinct({ shoeId: shoeInventory.shoeId })
    .from(arrivalItems)
    .innerJoin(arrivals, eq(arrivalItems.arrivalId, arrivals.id))
    .innerJoin(shoeInventory, eq(arrivalItems.shoeInventoryId, shoeInventory.id))
    .where(
      and(
        gt(arrivals.createdAt, arrival.createdAt),
        inArray(
          shoeInventory.shoeId,
          costed.map((p) => p.known.shoeId),
        ),
      ),
    );
  const superseded = new Set(later.map((row) => row.shoeId));

  await writeLastCostPaid(
    costed
      .filter((p) => !superseded.has(p.known.shoeId))
      .map(({ known, cost, own }) => ({
        shoeId: known.shoeId,
        cost: cost!,
        sizes: known.sizes.map((s) => ({
          inventoryId: s.inventoryId,
          own: own.get(s.inventoryId) ?? null,
        })),
      })),
    exec,
  );
}
