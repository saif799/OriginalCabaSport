/**
 * One-shot data step of ADR-0012: deletes the size rows that are not on their
 * Model's Size Scale. Today that is the four Shoe EU sizes written as ranges —
 * "41/42" and "40/46/44" (luka 77), "43/44.5" (Freak 7), "45/45.5" (Adidas
 * ownthegame 3) — none holding stock or history. The rules live in
 * `lib/catalog/offScaleSizes.ts`; this is only the command line around them.
 *
 * Run it after `pnpm push` has added `shoe_models.kind` / `size_scale` (every
 * existing Model then reads as Shoes / Shoe EU).
 *
 * Run from repo root:
 *   npx tsx lib/scripts/deleteOffScaleSizes.ts          # dry run, lists them
 *   npx tsx lib/scripts/deleteOffScaleSizes.ts --apply  # deletes the safe ones
 *
 * A row holding stock, or one any order, sale, arrivage, ledger, Borrower row
 * or gallery task points at, is never deleted — it is listed with the reason.
 * Safe to re-run.
 */

// First, so DATABASE_URL is set before anything reads it.
import "dotenv/config";

import { txClient } from "@/lib/db";
import {
  deleteOffScaleSizes,
  findOffScaleSizes,
  type OffScaleSize,
} from "@/lib/catalog/offScaleSizes";

const line = (row: OffScaleSize) =>
  `  ${row.modelName} — ${row.color} — size "${row.size}" (${row.sizeScale})` +
  (row.blockers.length ? `  KEPT: ${row.blockers.join(", ")}` : "");

async function main() {
  const apply = process.argv.includes("--apply");

  if (!apply) {
    const found = await findOffScaleSizes();
    console.log(`${found.length} size row(s) off their Model's Size Scale:\n`);
    for (const row of found) console.log(line(row));
    const safe = found.filter((row) => row.blockers.length === 0).length;
    console.log(`\nDry run. --apply would delete ${safe} and keep ${found.length - safe}.`);
    return;
  }

  const { deleted, kept } = await txClient().transaction((tx) => deleteOffScaleSizes(tx));
  console.log(`Deleted ${deleted.length} size row(s):`);
  for (const row of deleted) console.log(line(row));
  if (kept.length) {
    console.log(`\nKept ${kept.length}, with stock or history behind them:`);
    for (const row of kept) console.log(line(row));
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
