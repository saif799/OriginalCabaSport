import { describe, expect, it } from "vitest";

import { DEFAULT_SIZES, gridSizes } from "@/lib/arrivals/form";

const none = { staged: [], extra: [] };

describe("gridSizes: a Shoe EU Model that already has colours", () => {
  it("offers the usual 36–45 run, not only the sizes it stocks", () => {
    // The AF1 case: stocked 40–44, and a 39 arrives.
    expect(gridSizes("shoe-eu", { known: ["40", "41", "42", "43", "44"], ...none })).toEqual(
      DEFAULT_SIZES,
    );
  });

  it("widens the run to the Model's own extremes, whole sizes filled in", () => {
    expect(gridSizes("shoe-eu", { known: ["34", "47"], ...none })).toEqual([
      "34", "35", "36", "37", "38", "39", "40", "41", "42", "43", "44", "45", "46", "47",
    ]);
  });

  it("keeps the Model's half sizes in order beside the whole ones", () => {
    const offered = gridSizes("shoe-eu", { known: ["42.5", "38", "45.5"], ...none });
    expect(offered).toEqual([
      "36", "37", "38", "39", "40", "41", "42", "42.5", "43", "44", "45", "45.5", "46",
    ]);
  });

  it("does not stretch the run for staged or typed sizes, only adds them", () => {
    expect(gridSizes("shoe-eu", { known: ["40"], staged: ["48"], extra: ["30"] })).toEqual([
      "30", ...DEFAULT_SIZES, "48",
    ]);
  });
});
