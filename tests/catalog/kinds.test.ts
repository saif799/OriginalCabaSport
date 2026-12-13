import { describe, expect, it } from "vitest";

import {
  DEFAULT_SCALE,
  ONE_SIZE,
  canBeLent,
  compareSizes,
  fixedSizes,
  parseKind,
  parseSize,
  parseSizeScale,
  raisesGalleryTasks,
  sortSizes,
} from "@/lib/catalog/kinds";
import { gridSizes } from "@/lib/arrivals/form";

describe("Kind", () => {
  it("is one of a fixed list, and anything else is not a Kind", () => {
    expect(parseKind("shoes")).toBe("shoes");
    expect(parseKind("clothes")).toBe("clothes");
    expect(parseKind("accessories")).toBe("accessories");
    expect(parseKind("Shoes")).toBeNull();
    expect(parseKind("hats")).toBeNull();
    expect(parseKind(undefined)).toBeNull();
  });

  it("pre-selects a Size Scale: Shoes → Shoe EU, Clothes → Letters, Accessories → One Size", () => {
    expect(DEFAULT_SCALE).toEqual({
      shoes: "shoe-eu",
      clothes: "letters",
      accessories: "one-size",
    });
  });

  it("lets only Shoes be lent to a Borrower or raise a gallery task", () => {
    expect(canBeLent("shoes")).toBe(true);
    expect(canBeLent("clothes")).toBe(false);
    expect(canBeLent("accessories")).toBe(false);
    expect(raisesGalleryTasks("shoes")).toBe(true);
    expect(raisesGalleryTasks("clothes")).toBe(false);
    expect(raisesGalleryTasks("accessories")).toBe(false);
  });
});

describe("Size Scale", () => {
  it("is one of four, and anything else is not a scale", () => {
    for (const scale of ["shoe-eu", "letters", "clothing-numbers", "one-size"]) {
      expect(parseSizeScale(scale)).toBe(scale);
    }
    expect(parseSizeScale("kids-ages")).toBeNull();
    expect(parseSizeScale(null)).toBeNull();
  });

  it("lists every size of a fixed scale in order, and nothing for the open Shoe EU", () => {
    expect(fixedSizes("letters")).toEqual(["XS", "S", "M", "L", "XL", "XXL", "XXXL"]);
    expect(fixedSizes("clothing-numbers")).toEqual([
      "34", "36", "38", "40", "42", "44", "46", "48", "50", "52", "54", "56",
    ]);
    expect(fixedSizes("one-size")).toEqual([ONE_SIZE]);
    expect(ONE_SIZE).toBe("One Size");
    expect(fixedSizes("shoe-eu")).toBeNull();
  });
});

describe("parseSize: what the owner typed, as the size it names on a scale", () => {
  it("Shoe EU takes any positive number, halves and kids' sizes included", () => {
    expect(parseSize("shoe-eu", "42")).toBe("42");
    expect(parseSize("shoe-eu", " 36.5 ")).toBe("36.5");
    expect(parseSize("shoe-eu", "31,5")).toBe("31.5");
    // 42.0 is 42, so it cannot sit beside it.
    expect(parseSize("shoe-eu", "42.0")).toBe("42");
    expect(parseSize("shoe-eu", "5")).toBe("5");
  });

  it("Shoe EU refuses ranges, letters and zero", () => {
    expect(parseSize("shoe-eu", "41/42")).toBeNull();
    expect(parseSize("shoe-eu", "43/44.5")).toBeNull();
    expect(parseSize("shoe-eu", "XL")).toBeNull();
    expect(parseSize("shoe-eu", "0")).toBeNull();
    expect(parseSize("shoe-eu", "")).toBeNull();
  });

  it("Letters takes only its seven sizes, whatever the case", () => {
    expect(parseSize("letters", "xl")).toBe("XL");
    expect(parseSize("letters", " M ")).toBe("M");
    expect(parseSize("letters", "XXXL")).toBe("XXXL");
    expect(parseSize("letters", "XXXXL")).toBeNull();
    expect(parseSize("letters", "42")).toBeNull();
  });

  it("Clothing Numbers takes only the even numbers 34 to 56", () => {
    expect(parseSize("clothing-numbers", "34")).toBe("34");
    expect(parseSize("clothing-numbers", "56")).toBe("56");
    expect(parseSize("clothing-numbers", "35")).toBeNull();
    expect(parseSize("clothing-numbers", "32")).toBeNull();
    expect(parseSize("clothing-numbers", "58")).toBeNull();
    expect(parseSize("clothing-numbers", "40.5")).toBeNull();
  });

  it("One Size takes only One Size", () => {
    expect(parseSize("one-size", "One Size")).toBe("One Size");
    expect(parseSize("one-size", "one  size")).toBe("One Size");
    expect(parseSize("one-size", "M")).toBeNull();
    expect(parseSize("one-size", "42")).toBeNull();
  });
});

describe("sorting sizes", () => {
  it("orders numbers numerically, letters by garment size, One Size after", () => {
    expect(sortSizes(["40", "36.5", "4", "37"])).toEqual(["4", "36.5", "37", "40"]);
    expect(sortSizes(["XL", "S", "XXXL", "M", "XS", "L", "XXL"])).toEqual([
      "XS", "S", "M", "L", "XL", "XXL", "XXXL",
    ]);
    expect(sortSizes([ONE_SIZE, "M", "42"])).toEqual(["42", "M", ONE_SIZE]);
  });

  it("keeps anything off every scale last, in alphabetical order, and drops duplicates", () => {
    expect(sortSizes(["41/42", "42", "40/46/44", "42"])).toEqual(["42", "40/46/44", "41/42"]);
    expect(compareSizes("M", "M")).toBe(0);
  });
});

describe("gridSizes: the sizes the Add Stock grid offers for a Model", () => {
  it("Shoe EU: the whole run 36–45 widened to the Model's sizes, plus staged and added ones", () => {
    expect(gridSizes("shoe-eu", { known: [], staged: [], extra: [] })).toEqual([
      "36", "37", "38", "39", "40", "41", "42", "43", "44", "45",
    ]);
    expect(gridSizes("shoe-eu", { known: ["44", "42"], staged: ["46"], extra: ["40.5"] })).toEqual([
      "36", "37", "38", "39", "40", "40.5", "41", "42", "43", "44", "45", "46",
    ]);
  });

  it("Shoe EU: never offers a size the Model has that is not on the scale", () => {
    // Range-written legacy rows, or zero rows left behind by a scale change.
    const offered = gridSizes("shoe-eu", { known: ["M", "42", "41/42"], staged: [], extra: [] });
    expect(offered).not.toContain("M");
    expect(offered).not.toContain("41/42");
    expect(gridSizes("shoe-eu", { known: ["M"], staged: [], extra: [] })).toHaveLength(10);
  });

  it("a fixed scale: every size of the scale, whatever the Model already has", () => {
    expect(gridSizes("letters", { known: ["M"], staged: [], extra: [] })).toEqual([
      "XS", "S", "M", "L", "XL", "XXL", "XXXL",
    ]);
    expect(gridSizes("clothing-numbers", { known: [], staged: [], extra: [] })).toHaveLength(12);
  });

  it("One Size: a single box", () => {
    expect(gridSizes("one-size", { known: [], staged: [], extra: [] })).toEqual([ONE_SIZE]);
  });
});
