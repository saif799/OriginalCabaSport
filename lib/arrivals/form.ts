// What the Add Stock form and its routes agree on. No db imports: the form
// bundles this file.

import { fixedSizes, parseSize, sortSizes, type SizeScale } from "@/lib/catalog/kinds";

export type ArrivalSize = {
  size: string;
  quantity: number;
  /**
   * In a payload: the size's own Arrivage Cost, apart from its line's. From
   * `GET /api/shoes`: the size's own catalog Cost (null: none of its own).
   */
  cost?: number | null;
};

/** One line of the `POST /api/arrivals` payload. */
export type ArrivalLine =
  | { mode: "new"; modelId: string; color: string; sizes: ArrivalSize[] }
  | { mode: "existing"; shoeId: string; sizes: ArrivalSize[] };

/** A colour the arrivage created, as the response lists it. */
export type CreatedColour = { shoeId: string; modelName: string; color: string };

/** One colour of a model as `GET /api/shoes?modelId=` returns it. */
export type ModelColour = {
  id: string;
  color: string;
  archived: boolean;
  /** Its six-digit Product Code (ADR-0016); null on a colour the backfill has not reached. */
  productCode: number | null;
  /** Every size the colour has, with its Physical Quantity and own Cost. */
  sizes: ArrivalSize[];
  /** The colour's Cost (its own, else its Model's): what a line pre-fills with. */
  cost: number | null;
};

/**
 * One staged line of the arrivage. The cart holds at most one per colour:
 * `key` is `shoe:<shoeId>` for a colour that exists, `new:<modelId>:<colorKey>`
 * for one this arrivage will create.
 */
export type CartLine = {
  key: string;
  mode: "new" | "existing";
  modelId: string;
  modelName: string;
  color: string;
  shoeId?: string;
  /** The existing colour was archived when staged: saving brings it back. */
  archived?: boolean;
  sizes: ArrivalSize[];
  /** The line's Cost per piece as typed, digits only; blank leaves it with no cost (ADR-0017). */
  cost?: string;
  /** Sizes given a Cost of their own, by size, as typed. */
  sizeCosts?: Record<string, string>;
};

export type ArrivageDraft = {
  cart: CartLine[];
  reference: string;
  note: string;
  /** When the draft was last written (ms epoch); null on a draft from before it was kept. */
  savedAt: number | null;
};

/** A Shoe EU model with no sizes yet starts from the EU run the shop stocks. */
export const DEFAULT_SIZES = [
  "36", "37", "38", "39", "40", "41", "42", "43", "44", "45",
];

/**
 * The sizes the Add Stock grid offers for a Model, driven by its Size Scale.
 * Shoe EU is open: every whole size from the lower of 36 and the Model's
 * smallest to the higher of 45 and its largest — so a Model stocked only in
 * 40–44 still offers the 39 that just arrived — plus its half sizes and any
 * staged in this arrivage or added with "+ size". A fixed scale offers all of
 * its sizes and nothing else — One Size is a single box.
 */
export function gridSizes(
  scale: SizeScale,
  sizes: { known: string[]; staged: string[]; extra: string[] },
): string[] {
  const fixed = fixedSizes(scale);
  if (fixed) return [...fixed];
  // A size the Model has but the scale does not (a legacy range, or a zero row
  // left behind by a scale change) would only be refused on save.
  const known = sizes.known.filter((size) => parseSize(scale, size) === size);
  const values = [...DEFAULT_SIZES, ...known].map(Number);
  const run: string[] = [];
  for (let n = Math.floor(Math.min(...values)); n <= Math.ceil(Math.max(...values)); n++) {
    run.push(String(n));
  }
  return sortSizes([...run, ...known, ...sizes.staged, ...sizes.extra]);
}

/** Pieces on one staged line. */
export function linePieces(line: Pick<CartLine, "sizes">): number {
  return line.sizes.reduce((sum, s) => sum + s.quantity, 0);
}

/**
 * Reads a draft back out of localStorage. Anything that is not the shape this
 * version writes is dropped rather than repaired — a draft is a convenience,
 * and the route validates whatever survives.
 */
export function parseDraft(raw: string | null): ArrivageDraft | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    if (!Array.isArray(data?.cart)) return null;

    const cart: CartLine[] = [];
    for (const line of data.cart) {
      const sizes = Array.isArray(line?.sizes)
        ? line.sizes.filter(
            (s: unknown): s is ArrivalSize =>
              typeof (s as { size?: unknown })?.size === "string" &&
              Number.isInteger((s as { quantity?: unknown })?.quantity) &&
              (s as { quantity: number }).quantity >= 1,
          )
        : [];
      const wellFormed =
        typeof line?.key === "string" &&
        (line.mode === "new" || line.mode === "existing") &&
        typeof line.modelId === "string" &&
        typeof line.modelName === "string" &&
        typeof line.color === "string" &&
        (line.mode === "new" || typeof line.shoeId === "string") &&
        sizes.length > 0;
      if (!wellFormed || cart.some((l) => l.key === line.key)) continue;
      cart.push({
        key: line.key,
        mode: line.mode,
        modelId: line.modelId,
        modelName: line.modelName,
        color: line.color,
        ...(line.mode === "existing" ? { shoeId: line.shoeId } : {}),
        ...(line.archived === true ? { archived: true } : {}),
        sizes: sizes.map((s: ArrivalSize) => ({
          size: s.size,
          quantity: s.quantity,
        })),
        ...(typeof line.cost === "string" ? { cost: line.cost } : {}),
        ...(line.sizeCosts && typeof line.sizeCosts === "object"
          ? {
              sizeCosts: Object.fromEntries(
                Object.entries(line.sizeCosts).filter(
                  (e): e is [string, string] => typeof e[1] === "string",
                ),
              ),
            }
          : {}),
      });
    }

    return {
      cart,
      reference: typeof data.reference === "string" ? data.reference : "",
      note: typeof data.note === "string" ? data.note : "",
      savedAt:
        typeof data.savedAt === "number" && Number.isFinite(data.savedAt)
          ? data.savedAt
          : null,
    };
  } catch {
    return null;
  }
}

/**
 * What a staged line sends of its Cost: the line's, and each received size
 * given a different one. A size's own is sent only on a line with a Cost, as
 * `saveArrival` requires. Typed text that isn't a number goes as-is, for the
 * server to refuse.
 */
export function lineCostPayload(line: CartLine): {
  cost: number | null;
  sizes: ArrivalSize[];
} {
  const read = (text: string | undefined) =>
    text && text.trim() !== "" ? Number(text.trim()) : null;
  const cost = read(line.cost);
  // A one-size line has no "other" size: its Cost is the line's, so a size's
  // old own Cost is cleared, never sent unseen.
  const ownAllowed = cost !== null && line.sizes.length > 1;
  return {
    cost,
    sizes: line.sizes.map((s) => {
      const own = ownAllowed ? read(line.sizeCosts?.[s.size]) : null;
      return own === null || own === cost
        ? { size: s.size, quantity: s.quantity }
        : { size: s.size, quantity: s.quantity, cost: own };
    }),
  };
}
