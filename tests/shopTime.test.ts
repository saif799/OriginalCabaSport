import { describe, expect, it } from "vitest";
import { formatShopDay, shopDayOf } from "@/lib/shopTime";

describe("shopDayOf", () => {
  it("is the Algiers date, not the UTC one", () => {
    // 23:30 UTC is already half past midnight in Algiers (UTC+1).
    expect(shopDayOf(new Date("2026-11-30T23:30:00Z"))).toBe("2026-12-01");
    expect(shopDayOf(new Date("2026-11-30T22:59:59Z"))).toBe("2026-11-30");
    expect(shopDayOf(new Date("2026-11-30T23:00:00Z"))).toBe("2026-12-01");
  });
});

describe("formatShopDay", () => {
  it("reads day/month/year", () => {
    expect(formatShopDay("2026-11-30")).toBe("30/11/2026");
  });
});
