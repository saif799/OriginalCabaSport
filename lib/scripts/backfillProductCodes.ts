/**
 * One-shot: give a Product Code (ADR-0016) to every colour created before
 * Product Codes existed. The rules live in `lib/catalog/productCode.ts`; this
 * is only the command line around them.
 *
 * It writes `shoes.product_code` where it is empty and nothing else.
 *
 * Run it after `pnpm push` has added the column and the code that gives new
 * colours their code is deployed.
 *
 * Run from repo root:
 *   npx tsx lib/scripts/backfillProductCodes.ts          # dry run, prints the count
 *   npx tsx lib/scripts/backfillProductCodes.ts --apply  # writes the codes
 *
 * Safe to re-run: a colour that has a code keeps it.
 */

// First, so DATABASE_URL is set before anything reads it.
import "dotenv/config";

import { assignMissingProductCodes } from "@/lib/catalog/productCode";

async function main() {
  const apply = process.argv.includes("--apply");
  const { missing, assigned } = await assignMissingProductCodes({ apply });

  console.log(`${missing} colour(s) without a Product Code.`);
  console.log(
    apply
      ? `Gave a code to ${assigned}.`
      : `Dry run. Re-run with --apply to give each one a code.`,
  );
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
