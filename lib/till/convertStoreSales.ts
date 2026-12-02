/**
 * Retires the old one-click store sale: every `store_sales` row becomes a
 * one-line pre-till Till Sale (its size, quantity 1, no prices, no Seller) and
 * is deleted from `store_sales`. The command line is
 * `lib/scripts/convertStoreSales.ts`; the rules are here so a test can run them.
 *
 * A converted sale keeps the old row's id, `created_at` and shop day. Numbers
 * follow `created_at` within each shop day, and on a day that already has live
 * Till Sales (go-live day) they continue after the highest number there.
 *
 * One transaction per day, so a run that stopped half way leaves whole days
 * converted and the rest untouched: re-running picks up what is left. Ledger
 * rows the old route wrote are left as they are (unlinked); the stock backfill
 * still recognises them by time.
 */

import { asc, eq, sql } from "drizzle-orm";

import { db, txClient, type Executor } from "@/lib/db";
import { storeSales, tillSaleLines, tillSales } from "@/lib/schema";
import { shopDayOf } from "@/lib/shopTime";

export type ConversionResult = {
  /** Old store sales still waiting to be converted. */
  found: number;
  /** Shop days they fall on. */
  days: number;
  converted: number;
};

export async function convertStoreSales(
  { apply }: { apply: boolean },
  exec?: Executor,
): Promise<ConversionResult> {
  const e = (exec ?? db) as typeof db;
  const old = await e
    .select()
    .from(storeSales)
    .orderBy(asc(storeSales.createdAt), asc(storeSales.id));

  const byDay = new Map<string, typeof old>();
  for (const sale of old) {
    const day = shopDayOf(sale.createdAt);
    byDay.set(day, [...(byDay.get(day) ?? []), sale]);
  }
  if (!apply) return { found: old.length, days: byDay.size, converted: 0 };

  let converted = 0;
  for (const [day, sales] of byDay) {
    const convertDay = async (tx: typeof db) => {
      // The lock a live Confirm takes for the same day, so a Till confirming
      // during the run cannot take a number this day is about to use.
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${`till-sale-number:${day}`}))`,
      );
      const [{ highest }] = await tx
        .select({
          highest: sql<number>`COALESCE(MAX(${tillSales.saleNumber}), 0)`.mapWith(Number),
        })
        .from(tillSales)
        .where(eq(tillSales.shopDay, day));

      let number = highest;
      for (const sale of sales) {
        number += 1;
        await tx.insert(tillSales).values({
          id: sale.id,
          shopDay: day,
          saleNumber: number,
          preTill: true,
          createdAt: sale.createdAt,
        });
        await tx.insert(tillSaleLines).values({
          tillSaleId: sale.id,
          shoeInventoryId: sale.shoeInventoryId,
          quantity: 1,
        });
        await tx.delete(storeSales).where(eq(storeSales.id, sale.id));
      }
      return sales.length;
    };
    converted += exec
      ? await convertDay(exec as typeof db)
      : await txClient().transaction((tx) => convertDay(tx as unknown as typeof db));
  }
  return { found: old.length, days: byDay.size, converted };
}
