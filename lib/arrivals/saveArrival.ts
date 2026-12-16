import { db, type Executor } from "@/lib/db";
import {
  arrivalItems,
  arrivals,
  shoeInventory,
  shoeModels,
  shoes,
} from "@/lib/schema";
import { generateShortId } from "@/lib/generateId";
import { drawProductCodes } from "@/lib/catalog/productCode";
import { SIZE_SCALE_LABELS, parseSize } from "@/lib/catalog/kinds";
import { applyMovement } from "@/lib/stock/movement";
import type { Actor } from "@/lib/auth/actor";
import { and, eq, inArray, or } from "drizzle-orm";
import { cleanColorName, colorKey } from "./colorKey";
import type { ArrivalLine, CreatedColour } from "./form";
import { findMalformedModelIds, findUnknownModelIds } from "./validate";
import { supersededColours } from "./latest";

/** Straight off the request body: validated here, not by the caller. */
export type ArrivalInput = {
  /**
   * Add the lines to this arrivage instead of recording a new one (ADR-0018):
   * its reference and note stay as they are.
   */
  arrivalId?: unknown;
  reference?: unknown;
  note?: unknown;
  lines: unknown;
};

export type ArrivalResult = { arrivalId: string; created: CreatedColour[] };

/** The payload is wrong in a way the owner can fix; the message says how. */
export class ArrivalError extends Error {}

/** The arrivage named does not exist (any more). */
export class ArrivalNotFound extends ArrivalError {
  constructor() {
    super("This arrivage no longer exists");
  }
}

/** An arrivage id as Postgres will take it: anything else names no arrivage. */
export function isArrivalId(raw: unknown): raw is string {
  return (
    typeof raw === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw)
  );
}

export function optionalText(raw: unknown): string | null {
  return (typeof raw === "string" && raw.trim()) || null;
}

/**
 * One Cost off the payload (ADR-0017): blank is no cost; anything else must be
 * whole DZD above zero. Shared with the correction on /admin/arrivals.
 */
export function parseCost(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 1) {
    throw new ArrivalError("A Cost must be a whole number of DZD above zero");
  }
  return raw;
}

/** A size received on a line: how many, and its Arrivage Cost (the size's own, else the line's). */
type ReceivedSize = { quantity: number; cost: number | null; own: number | null };

/** Two Costs for one size on one arrivage can't both be true. */
function assertSameCost(a: ReceivedSize, b: ReceivedSize, size: string): void {
  if (a.cost !== b.cost) {
    throw new ArrivalError(`Size ${size} was given two different Costs on this arrivage`);
  }
}

function parseSizes(raw: unknown, lineCost: number | null): Map<string, ReceivedSize> {
  const sizes = new Map<string, ReceivedSize>();
  if (!Array.isArray(raw)) return sizes;

  for (const entry of raw) {
    const size = typeof entry?.size === "string" ? entry.size.trim() : "";
    const quantity = entry?.quantity;
    if (!size || !Number.isInteger(quantity) || quantity < 1) {
      throw new ArrivalError("Each size needs a quantity of 1 or more");
    }
    let own = parseCost(entry?.cost);
    if (own !== null && lineCost === null) {
      throw new ArrivalError(
        `Size ${size} has its own Cost on a line with none: give the line a Cost first`,
      );
    }
    // A size "given" the line's own Cost is just the line's.
    if (own === lineCost) own = null;
    const next = { quantity, cost: own ?? lineCost, own };
    const seen = sizes.get(size);
    if (seen) assertSameCost(seen, next, size);
    sizes.set(size, { ...next, quantity: (seen?.quantity ?? 0) + quantity });
  }
  return sizes;
}

function parseLines(
  raw: unknown,
): { line: ArrivalLine; cost: number | null; sizes: Map<string, ReceivedSize> }[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new ArrivalError("No lines to save");
  }

  return raw.map((line) => {
    const cost = parseCost(line?.cost);
    const sizes = parseSizes(line?.sizes, cost);
    if (sizes.size === 0) {
      throw new ArrivalError("Each line needs at least one size");
    }

    if (line?.mode === "new") {
      const color = typeof line.color === "string" ? cleanColorName(line.color) : "";
      if (typeof line.modelId !== "string" || !line.modelId || !color) {
        throw new ArrivalError("A new colour needs a model and a colour name");
      }
      return { line: { ...line, color } as ArrivalLine, cost, sizes };
    }

    if (line?.mode === "existing") {
      if (typeof line.shoeId !== "string" || !line.shoeId) {
        throw new ArrivalError("An existing colour line needs its shoeId");
      }
      return { line: line as ArrivalLine, cost, sizes };
    }

    throw new ArrivalError("Each line must be a new or an existing colour");
  });
}

/**
 * Saves one arrivage: resolves every line to the Product it lands on, creates
 * the colours and sizes that do not exist yet, and brings every piece in as an
 * `arrival` Stock Movement. Every size is checked against its Model's Size
 * Scale. With `arrivalId` the lines are added to that arrivage instead
 * (ADR-0018): a size already on it takes the pieces on its own line.
 *
 * Runs entirely on `exec`, reads included, so the caller decides the
 * transaction — `POST /api/arrivals` passes a `txClient()` transaction, and
 * nothing here is safe outside one. All validation happens before the first
 * write.
 */
export async function saveArrival(
  input: ArrivalInput,
  exec: Executor,
  /** Who to name on the Stock Movements; nobody when omitted. */
  actor: Actor | null = null,
): Promise<ArrivalResult> {
  const e = exec as typeof db;
  const parsed = parseLines(input.lines);

  // Appending to an arrivage that already exists: held until the end, so it
  // cannot be deleted under this save.
  let appendTo: { id: string; createdAt: Date } | null = null;
  if (input.arrivalId !== undefined && input.arrivalId !== null) {
    const [found] =
      isArrivalId(input.arrivalId)
        ? await e
            .select({ id: arrivals.id, createdAt: arrivals.createdAt })
            .from(arrivals)
            .where(eq(arrivals.id, input.arrivalId))
            .for("update")
        : [];
    if (!found) throw new ArrivalNotFound();
    appendTo = found;
  }

  // Guard before writing: a bad modelId is otherwise only caught by Postgres
  // mid-insert, which rolls the whole arrivage back behind a generic 500. Both
  // checks name the offending value so the cause is visible.
  const modelIds = parsed.flatMap(({ line }) =>
    line.mode === "new" ? [line.modelId] : [],
  );
  const malformed = findMalformedModelIds(modelIds);
  if (malformed.length) {
    throw new ArrivalError(
      `Not a valid model id: ${malformed.join(", ")}. Pick the model again — this looks like a colour id.`,
    );
  }
  const unknown = await findUnknownModelIds(modelIds, exec);
  if (unknown.length) {
    throw new ArrivalError(`Unknown model: ${unknown.join(", ")}`);
  }

  const lineShoeIds = parsed.flatMap(({ line }) =>
    line.mode === "existing" ? [line.shoeId] : [],
  );

  // Every colour a line could land on: the ones named outright, and all the
  // colours of each model a "new" line names — archived included, since an
  // archived colour is still the same Product.
  const knownShoes =
    modelIds.length || lineShoeIds.length
      ? await e
          .select({ id: shoes.id, modelId: shoes.modelId, color: shoes.color })
          .from(shoes)
          .where(
            or(
              modelIds.length ? inArray(shoes.modelId, modelIds) : undefined,
              lineShoeIds.length ? inArray(shoes.id, lineShoeIds) : undefined,
            ),
          )
          .orderBy(shoes.id)
      : [];
  const shoeById = new Map(knownShoes.map((s) => [s.id, s]));

  const missing = lineShoeIds.filter((id) => !shoeById.has(id));
  if (missing.length) {
    throw new ArrivalError(
      `Unknown colour: ${Array.from(new Set(missing)).join(", ")}. It may have been deleted — remove the line and add it again.`,
    );
  }

  // Every model a line lands on — named outright or through its colour — for
  // its name and its Size Scale.
  const lineModelIds = Array.from(
    new Set([...modelIds, ...lineShoeIds.map((id) => shoeById.get(id)!.modelId)]),
  );
  const models = lineModelIds.length
    ? await e
        .select({
          id: shoeModels.id,
          modelName: shoeModels.modelName,
          sizeScale: shoeModels.sizeScale,
        })
        .from(shoeModels)
        .where(inArray(shoeModels.id, lineModelIds))
    : [];
  const modelById = new Map(models.map((m) => [m.id, m]));

  // Every size must be on its model's Size Scale (ADR-0012), and is filed under
  // the scale's own spelling: "xl" is XL, "42.0" is 42. A fixed scale admits
  // nothing outside its list; Shoe EU admits any number, never a range.
  for (const entry of parsed) {
    const modelId =
      entry.line.mode === "new"
        ? entry.line.modelId
        : shoeById.get(entry.line.shoeId)!.modelId;
    const model = modelById.get(modelId)!;
    const sizes = new Map<string, ReceivedSize>();
    for (const [raw, received] of entry.sizes) {
      const size = parseSize(model.sizeScale, raw);
      if (!size) {
        throw new ArrivalError(
          `${raw} is not a size on ${model.modelName}'s scale (${SIZE_SCALE_LABELS[model.sizeScale]})`,
        );
      }
      const seen = sizes.get(size);
      if (seen) assertSameCost(seen, received, size);
      sizes.set(size, { ...received, quantity: (seen?.quantity ?? 0) + received.quantity });
    }
    entry.sizes = sizes;
  }

  // The duplicate guard. There is no unique index on (model_id, color), so a
  // colour's identity within its model is its colorKey and nothing else. Where
  // the table already holds two colours with one key (merging them is out of
  // scope here), the first by id takes the pairs — arbitrary, but stable.
  const identity = (modelId: string, color: string) =>
    `${modelId}|${colorKey(color)}`;
  const shoeIdByIdentity = new Map<string, string>();
  for (const shoe of knownShoes) {
    const key = identity(shoe.modelId, shoe.color);
    if (!shoeIdByIdentity.has(key)) shoeIdByIdentity.set(key, shoe.id);
  }

  // One entry per Product the arrivage lands on, however many lines named it:
  // a colour staged twice is one Product receiving the sum.
  const received = new Map<string, Map<string, ReceivedSize>>();
  // The colour's Cost from its line(s): the last Cost paid, written to the
  // catalog. A colour only on blank lines has none here and keeps its own.
  const lineCostByShoe = new Map<string, number>();
  const shoeInserts: { id: string; modelId: string; color: string }[] = [];
  const created: CreatedColour[] = [];

  for (const { line, cost, sizes } of parsed) {
    let shoeId: string;
    if (line.mode === "existing") {
      shoeId = line.shoeId;
    } else {
      const key = identity(line.modelId, line.color);
      const known = shoeIdByIdentity.get(key);
      if (known) {
        shoeId = known;
      } else {
        shoeId = generateShortId();
        shoeIdByIdentity.set(key, shoeId);
        shoeInserts.push({ id: shoeId, modelId: line.modelId, color: line.color });
        created.push({
          shoeId,
          modelName: modelById.get(line.modelId)!.modelName,
          color: line.color,
        });
      }
    }

    if (cost !== null) {
      const known = lineCostByShoe.get(shoeId);
      if (known !== undefined && known !== cost) {
        throw new ArrivalError(
          `${line.mode === "new" ? line.color : "One colour"} was given two different Costs on this arrivage`,
        );
      }
      lineCostByShoe.set(shoeId, cost);
    }

    const total = received.get(shoeId) ?? new Map<string, ReceivedSize>();
    for (const [size, piece] of sizes) {
      const seen = total.get(size);
      if (seen) assertSameCost(seen, piece, size);
      total.set(size, { ...piece, quantity: (seen?.quantity ?? 0) + piece.quantity });
    }
    received.set(shoeId, total);
  }

  const restockedShoeIds = Array.from(received.keys()).filter((id) =>
    shoeById.has(id),
  );
  const existingSizes = restockedShoeIds.length
    ? await e
        .select({
          id: shoeInventory.id,
          shoeId: shoeInventory.shoeId,
          size: shoeInventory.size,
        })
        .from(shoeInventory)
        .where(inArray(shoeInventory.shoeId, restockedShoeIds))
    : [];
  const inventoryIdBySize = new Map(
    existingSizes.map((row) => [`${row.shoeId}|${row.size}`, row.id]),
  );

  // New sizes are inserted empty and then filled by the same arrival movement
  // as everything else, so the Movement Ledger records them.
  const inventoryInserts: { id: string; shoeId: string; size: string; quantity: 0 }[] = [];
  const movementItems: { inventoryId: string; quantity: number; created?: true }[] = [];
  const costByInventoryId = new Map<string, ReceivedSize>();

  for (const [shoeId, sizes] of received) {
    for (const [size, piece] of sizes) {
      const { quantity } = piece;
      let inventoryId = inventoryIdBySize.get(`${shoeId}|${size}`);
      if (inventoryId) {
        movementItems.push({ inventoryId, quantity });
      } else {
        inventoryId = crypto.randomUUID();
        inventoryInserts.push({ id: inventoryId, shoeId, size, quantity: 0 });
        inventoryIdBySize.set(`${shoeId}|${size}`, inventoryId);
        movementItems.push({ inventoryId, quantity, created: true });
      }
      costByInventoryId.set(inventoryId, piece);
    }
  }

  const arrivalId = appendTo?.id ?? crypto.randomUUID();

  // A size already on the arrivage being appended to takes the new pieces on
  // its own line, at the Cost that line carries: one size, one Arrivage Cost.
  const linesOnArrival = new Map<string, { id: string; quantity: number; cost: number | null }>();
  if (appendTo) {
    const knownIds = movementItems.filter((i) => !i.created).map((i) => i.inventoryId);
    const rows = knownIds.length
      ? await e
          .select({
            id: arrivalItems.id,
            inventoryId: arrivalItems.shoeInventoryId,
            quantity: arrivalItems.quantity,
            cost: arrivalItems.cost,
            size: shoeInventory.size,
          })
          .from(arrivalItems)
          .innerJoin(shoeInventory, eq(arrivalItems.shoeInventoryId, shoeInventory.id))
          .where(
            and(
              eq(arrivalItems.arrivalId, appendTo.id),
              inArray(arrivalItems.shoeInventoryId, knownIds),
            ),
          )
      : [];
    for (const row of rows) {
      if (linesOnArrival.has(row.inventoryId)) continue;
      const piece = costByInventoryId.get(row.inventoryId)!;
      assertSameCost({ ...piece, cost: row.cost }, piece, row.size);
      linesOnArrival.set(row.inventoryId, row);
    }
  }

  // Order matters: parents (arrival, shoes, inventory) before children
  // (arrival_items). All ids are pre-generated so children can reference
  // freshly-inserted rows. Every pair goes in through applyMovement, so the
  // ledger row and the restock notifier flag land with the stock change. A
  // size this arrivage created is marked `created`: recorded, but never
  // flagged as a restock.
  if (!appendTo) {
    await e.insert(arrivals).values({
      id: arrivalId,
      reference: optionalText(input.reference),
      note: optionalText(input.note),
    });
  }
  if (shoeInserts.length) {
    // A new colour gets its Product Code here, with its row, and keeps it.
    const codes = await drawProductCodes(shoeInserts.length, exec);
    await e
      .insert(shoes)
      .values(shoeInserts.map((shoe, i) => ({ ...shoe, productCode: codes[i] })));
  }

  // Receiving stock for something archived brings it back: an archived colour
  // would otherwise take the pairs and stay invisible, and so would any colour
  // of an archived model.
  if (restockedShoeIds.length) {
    await e
      .update(shoes)
      .set({ archived: false })
      .where(and(inArray(shoes.id, restockedShoeIds), eq(shoes.archived, true)));
  }
  const receivingModelIds = Array.from(
    new Set([
      ...modelIds,
      ...restockedShoeIds.map((id) => shoeById.get(id)!.modelId),
    ]),
  );
  await e
    .update(shoeModels)
    .set({ archived: false })
    .where(
      and(inArray(shoeModels.id, receivingModelIds), eq(shoeModels.archived, true)),
    );

  if (inventoryInserts.length) await e.insert(shoeInventory).values(inventoryInserts);

  await applyMovement(
    { reason: "arrival", actor, arrivalId, items: movementItems },
    exec,
  );

  for (const item of movementItems) {
    const line = linesOnArrival.get(item.inventoryId);
    if (line) {
      await e
        .update(arrivalItems)
        .set({ quantity: line.quantity + item.quantity })
        .where(eq(arrivalItems.id, line.id));
    }
  }
  const newItems = movementItems.filter((item) => !linesOnArrival.has(item.inventoryId));
  if (newItems.length) {
    await e.insert(arrivalItems).values(
      newItems.map((item) => ({
        arrivalId,
        shoeInventoryId: item.inventoryId,
        quantity: item.quantity,
        cost: costByInventoryId.get(item.inventoryId)!.cost,
      })),
    );
  }

  // Appended to an older arrivage, a colour a later one has since received
  // keeps that later Cost: only the last Cost paid is the catalog's.
  const superseded = appendTo
    ? await supersededColours(appendTo.createdAt, Array.from(lineCostByShoe.keys()), exec)
    : new Set<string>();

  await writeLastCostPaid(
    Array.from(lineCostByShoe)
      .filter(([shoeId]) => !superseded.has(shoeId))
      .map(([shoeId, cost]) => ({
      shoeId,
      cost,
      // Only sizes that came on a costed line: a blank line writes nothing.
      sizes: Array.from(received.get(shoeId)!)
        .filter(([, piece]) => piece.cost !== null)
        .map(([size, piece]) => ({
          inventoryId: inventoryIdBySize.get(`${shoeId}|${size}`)!,
          own: piece.own,
        })),
    })),
    exec,
  );

  return { arrivalId, created };
}

/** One colour's costed Arrivage line, as the catalog takes it. */
export type CostedLine = {
  shoeId: string;
  /** The line's Cost: the colour's last Cost paid. */
  cost: number;
  /** Every size the line received, with the Cost it was given apart from the line's. */
  sizes: { inventoryId: string; own: number | null }[];
};

/**
 * Makes a costed line the catalog's last Cost paid (ADR-0017): the line's Cost
 * becomes the colour's, and each size it received takes its own Cost, or loses
 * the one it had so the colour's applies. Sizes the line didn't receive keep
 * theirs. A blank line never gets here: it writes nothing.
 */
export async function writeLastCostPaid(lines: CostedLine[], exec: Executor): Promise<void> {
  const e = exec as typeof db;
  for (const line of lines) {
    await e.update(shoes).set({ cost: line.cost }).where(eq(shoes.id, line.shoeId));
    const byOwn = new Map<number | null, string[]>();
    for (const size of line.sizes) {
      byOwn.set(size.own, [...(byOwn.get(size.own) ?? []), size.inventoryId]);
    }
    for (const [own, ids] of byOwn) {
      await e.update(shoeInventory).set({ cost: own }).where(inArray(shoeInventory.id, ids));
    }
  }
}
