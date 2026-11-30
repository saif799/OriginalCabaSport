import { describe, expect, it } from "vitest";
import {
  DEFAULT_WEBSITE_VISIBILITY,
  isListed,
  parseWebsiteVisibility,
  pricedAndInStock,
  unlistedReasons,
  type ListingFacts,
} from "@/lib/catalog/listing";
import { classifyNewModel } from "@/lib/catalog/kinds";

/** Every fact that makes a Product Listed; each test breaks one or more. */
const listed: ListingFacts = {
  websiteVisibility: "on-website",
  modelArchived: false,
  archived: false,
  priced: true,
  inStock: true,
  photographed: true,
};

describe("Website Visibility", () => {
  it("defaults by Kind: Shoes On website, Clothes and Accessories Store only", () => {
    expect(DEFAULT_WEBSITE_VISIBILITY).toEqual({
      shoes: "on-website",
      clothes: "store-only",
      accessories: "store-only",
    });
  });

  it("parses its two values and refuses anything else", () => {
    expect(parseWebsiteVisibility("on-website")).toBe("on-website");
    expect(parseWebsiteVisibility("store-only")).toBe("store-only");
    expect(parseWebsiteVisibility("hidden")).toBeNull();
    expect(parseWebsiteVisibility(true)).toBeNull();
    expect(parseWebsiteVisibility(undefined)).toBeNull();
  });
});

describe("classifyNewModel: Website Visibility", () => {
  it("takes the Kind's default when the form sends none", () => {
    expect(classifyNewModel({ kind: "shoes" })).toMatchObject({ websiteVisibility: "on-website" });
    expect(classifyNewModel({ kind: "clothes" })).toMatchObject({ websiteVisibility: "store-only" });
    expect(classifyNewModel({ kind: "accessories" })).toMatchObject({
      websiteVisibility: "store-only",
    });
    expect(classifyNewModel({})).toMatchObject({ websiteVisibility: "on-website" });
  });

  it("keeps what the owner flipped it to", () => {
    expect(
      classifyNewModel({ kind: "clothes", websiteVisibility: "on-website" }),
    ).toMatchObject({ websiteVisibility: "on-website" });
    expect(
      classifyNewModel({ kind: "shoes", websiteVisibility: "store-only" }),
    ).toMatchObject({ websiteVisibility: "store-only" });
  });

  it("refuses a value that is not one of the two", () => {
    expect(classifyNewModel({ kind: "shoes", websiteVisibility: "offline" })).toEqual({
      error: "Unknown Website Visibility: offline",
    });
  });
});

describe("unlistedReasons", () => {
  it("is empty — Listed — when every fact holds", () => {
    expect(unlistedReasons(listed)).toEqual([]);
    expect(isListed(listed)).toBe(true);
  });

  it("names each reason on its own", () => {
    expect(unlistedReasons({ ...listed, websiteVisibility: "store-only" })).toEqual(["store-only"]);
    expect(unlistedReasons({ ...listed, archived: true })).toEqual(["archived"]);
    expect(unlistedReasons({ ...listed, priced: false })).toEqual(["unpriced"]);
    expect(unlistedReasons({ ...listed, inStock: false })).toEqual(["out-of-stock"]);
    expect(unlistedReasons({ ...listed, photographed: false })).toEqual(["no-photo"]);
  });

  it("counts an archived Model as archived for every colour of it", () => {
    expect(unlistedReasons({ ...listed, modelArchived: true })).toEqual(["archived"]);
    expect(unlistedReasons({ ...listed, modelArchived: true, archived: true })).toEqual([
      "archived",
    ]);
  });

  it("lists every reason that applies, the owner's first", () => {
    expect(
      unlistedReasons({
        websiteVisibility: "store-only",
        modelArchived: false,
        archived: true,
        priced: false,
        inStock: false,
        photographed: false,
      }),
    ).toEqual(["store-only", "archived", "unpriced", "out-of-stock", "no-photo"]);
    expect(isListed({ ...listed, photographed: false })).toBe(false);
  });
});

describe("pricedAndInStock", () => {
  it("is in stock when any size holds a piece", () => {
    expect(pricedAndInStock([{ quantity: 0, price: 5000 }, { quantity: 2, price: 5000 }], 5000))
      .toEqual({ priced: true, inStock: true });
    expect(pricedAndInStock([{ quantity: 0, price: 5000 }], 5000)).toEqual({
      priced: true,
      inStock: false,
    });
  });

  it("judges the price on the sizes a buyer could pick", () => {
    // A sold-out size at 0 DA does not unprice a colour whose stocked sizes are priced.
    expect(pricedAndInStock([{ quantity: 0, price: 0 }, { quantity: 1, price: 5000 }], 0)).toEqual(
      { priced: true, inStock: true },
    );
    // A stocked size at 0 DA does.
    expect(pricedAndInStock([{ quantity: 1, price: 0 }, { quantity: 1, price: 5000 }], 5000))
      .toEqual({ priced: false, inStock: true });
  });

  it("judges an out-of-stock colour on all its sizes, so it says whether a restock would show", () => {
    expect(pricedAndInStock([{ quantity: 0, price: 0 }], 5000)).toEqual({
      priced: false,
      inStock: false,
    });
  });

  it("judges a colour with no sizes yet on its own price", () => {
    expect(pricedAndInStock([], 5000)).toEqual({ priced: true, inStock: false });
    expect(pricedAndInStock([], 0)).toEqual({ priced: false, inStock: false });
  });
});
