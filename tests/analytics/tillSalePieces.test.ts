import { describe, expect, it, vi } from "vitest";

// The real queries, run against the in-memory Postgres the rest of the suite
// uses: what counts as a store unit is the SQL's decision, not a mock's.
vi.mock("@/lib/db", async () => {
  const { createTestDb } = await import("../testDb");
  return { db: await createTestDb() };
});

import { db } from "@/lib/db";
import { getMonthComparison } from "@/lib/analytics";
import { confirmTillSale, voidTillSale } from "@/lib/till/tillSales";
import type { Executor } from "@/lib/db";
import { seedPiece } from "../till/seed";

const OWNER = { kind: "owner" } as const;
const exec = () => db as unknown as Executor;
const NOV = new Date("2026-11-15T11:00:00Z");
const DEC = new Date("2026-12-02T11:00:00Z");

async function sell(
  at: Date,
  lines: { quantity: number; free?: string; id?: string },
) {
  const result = await confirmTillSale(
    {
      id: crypto.randomUUID(),
      lines: [
        lines.free
          ? { freeName: lines.free, quantity: lines.quantity, chargedPrice: 100 }
          : {
              inventoryId: lines.id!,
              quantity: lines.quantity,
              chargedPrice: 1000,
              shownListPrice: 5000,
            },
      ],
      basketDiscount: 0,
      cash: lines.quantity * (lines.free ? 100 : 1000),
      creditPart: 0,
    },
    OWNER,
    at,
    exec(),
  );
  if (!result.ok) throw new Error(JSON.stringify(result));
  return result.sale;
}

describe("store units read from Till Sales", () => {
  it("counts the pieces of standing sales, never voided ones or Free Lines", async () => {
    const piece = await seedPiece(db as never, { quantity: 20 });
    await sell(NOV, { id: piece.id, quantity: 3 });
    await sell(NOV, { id: piece.id, quantity: 2 });
    const voided = await sell(NOV, { id: piece.id, quantity: 4 });
    await voidTillSale(voided.id, OWNER, NOV, exec());
    await sell(NOV, { free: "Laces", quantity: 6 });
    await sell(DEC, { id: piece.id, quantity: 1 });

    const comparison = await getMonthComparison(["2026-11", "2026-12"]);
    const units = Object.fromEntries(
      comparison.totals.map((t) => [t.key, t.unitsSold]),
    );
    expect(units).toEqual({ "2026-11": 5, "2026-12": 1 });
  });
});
