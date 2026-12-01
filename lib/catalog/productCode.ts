/**
 * The Product Code: the number a Label's barcode carries (ADR-0016). It names a
 * Product — the colour, never the size — and is apart from `shoes.id`, which
 * keeps being the Product's link id. Given once, when the colour is created,
 * never changed, and never reused: colours are archived, not deleted, so an
 * archived one goes on holding its code.
 */
import { db, type Executor } from "@/lib/db";
import { shoes } from "@/lib/schema";
import { and, eq, inArray, isNull } from "drizzle-orm";

/** Six digits with no leading zero, so the typed number is the stored one. */
const PRODUCT_CODE_MIN = 100_000;
const PRODUCT_CODE_MAX = 999_999;

/**
 * Random rather than in sequence, so a mistyped digit rarely lands on another
 * real colour.
 */
function randomProductCode(): number {
  const [random] = crypto.getRandomValues(new Uint32Array(1));
  return PRODUCT_CODE_MIN + (random % (PRODUCT_CODE_MAX - PRODUCT_CODE_MIN + 1));
}

/**
 * `count` Product Codes that no Product holds, all different. It only reads:
 * the caller writes them, and the unique index on `shoes.product_code` is what
 * refuses the one-in-900,000 case of two writers drawing the same number.
 */
export async function drawProductCodes(
  count: number,
  exec: Executor = db,
  draw: () => number = randomProductCode,
): Promise<number[]> {
  const free = new Set<number>();
  while (free.size < count) {
    const candidates = new Set<number>();
    while (candidates.size < count - free.size) {
      const code = draw();
      if (!free.has(code)) candidates.add(code);
    }
    const taken = await (exec as typeof db)
      .select({ productCode: shoes.productCode })
      .from(shoes)
      .where(inArray(shoes.productCode, Array.from(candidates)));
    for (const row of taken) candidates.delete(row.productCode!);
    for (const code of candidates) free.add(code);
  }
  return Array.from(free);
}

/**
 * Gives every colour that has no Product Code one, archived colours included —
 * the one-off for the colours older than Product Codes. A code already there is
 * never touched, so a run that stopped half way is simply run again.
 */
export async function assignMissingProductCodes(
  { apply }: { apply: boolean },
  exec: Executor = db,
): Promise<{ missing: number; assigned: number }> {
  const e = exec as typeof db;
  const missing = await e
    .select({ id: shoes.id })
    .from(shoes)
    .where(isNull(shoes.productCode))
    .orderBy(shoes.id);
  if (!apply) return { missing: missing.length, assigned: 0 };

  const codes = await drawProductCodes(missing.length, exec);
  let assigned = 0;
  for (const [i, { id }] of missing.entries()) {
    const written = await e
      .update(shoes)
      .set({ productCode: codes[i] })
      .where(and(eq(shoes.id, id), isNull(shoes.productCode)))
      .returning({ id: shoes.id });
    assigned += written.length;
  }
  return { missing: missing.length, assigned };
}
