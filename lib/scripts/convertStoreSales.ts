/**
 * One-shot: turn every old store sale into a one-line pre-till Till Sale and
 * delete it from `store_sales`. The rules live in `lib/till/convertStoreSales.ts`;
 * this is only the command line around them.
 *
 * Deploy order: `pnpm push` (the Till tables), deploy, run this with `--apply`,
 * then a follow-up commit drops the `store_sales` table. Dropping it before this
 * has run would lose the rows.
 *
 * Run from repo root:
 *   npx tsx lib/scripts/convertStoreSales.ts          # dry run, prints the counts
 *   npx tsx lib/scripts/convertStoreSales.ts --apply  # converts them
 *
 * Safe to re-run: a converted sale is gone from `store_sales`.
 */

// First, so DATABASE_URL is set before anything reads it.
import "dotenv/config";

import { convertStoreSales } from "@/lib/till/convertStoreSales";

async function main() {
  const apply = process.argv.includes("--apply");
  const { found, days, converted } = await convertStoreSales({ apply });

  console.log(`${found} old store sale(s), on ${days} shop day(s).`);
  console.log(
    apply
      ? `Converted ${converted}.`
      : `Dry run. Re-run with --apply to convert them.`,
  );
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
