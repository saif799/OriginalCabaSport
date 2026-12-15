import { describe, expect, it } from "vitest";

import {
  DEFAULT_FILTERS,
  clearedFilters,
  countInScope,
  countVariants,
  filterModels,
  inKind,
  needsAttention,
  parseKindTab,
  serializeKindTab,
  isFiltered,
  parseArchived,
  parseFilters,
  parseImages,
  parsePrice,
  parseStock,
  parseWebsite,
  colourBadges,
  rowUnlistedReasons,
  serializeFilters,
  type ProductFilters,
} from "@/app/admin/(admin)/products/params";
import type { ModelRow, VariantRow } from "@/app/admin/(admin)/products/types";
import { DEFAULT_SCALE } from "@/lib/catalog/kinds";
import type { WebsiteVisibility } from "@/lib/catalog/listing";

function variant(overrides: Partial<VariantRow> = {}): VariantRow {
  return {
    shoeId: overrides.color ?? "sku",
    color: "black",
    priceOverride: null,
    compareAtPriceOverride: null,
    effectivePrice: 5000,
    cost: null,
    effectiveCost: null,
    imageCount: 2,
    totalStock: 4,
    hasPrice: true,
    archived: false,
    ...overrides,
  };
}

function model(
  name: string,
  variants: VariantRow[],
  archived = false,
  kind: ModelRow["kind"] = "shoes",
  websiteVisibility: WebsiteVisibility = "on-website",
): ModelRow {
  return {
    modelId: name,
    modelName: name,
    basePrice: 5000,
    compareAtPrice: null,
    cost: null,
    archived,
    kind,
    sizeScale: DEFAULT_SCALE[kind],
    websiteVisibility,
    variants,
  };
}

const filters = (patch: Partial<ProductFilters> = {}): ProductFilters => ({
  ...DEFAULT_FILTERS,
  ...patch,
});

describe("parsing the URL contract", () => {
  it("falls back to the default for absent and junk values", () => {
    expect(parsePrice(null)).toBe("all");
    expect(parsePrice("nonsense")).toBe("all");
    expect(parseImages(undefined)).toBe("all");
    expect(parseArchived(null)).toBe("active");
    // stock is the one control whose default is not "all".
    expect(parseStock(null)).toBe("in");
    expect(parseStock("in")).toBe("in");
    expect(parseWebsite(null)).toBe("all");
    expect(parseWebsite("maybe")).toBe("all");
    expect(parseWebsite("on")).toBe("on");
    expect(parseWebsite("off")).toBe("off");
  });

  it("reads the whole state off search params", () => {
    const state = parseFilters(
      new URLSearchParams("q=air&price=unpriced&stock=all&archived=1&website=off"),
    );
    expect(state).toEqual({
      q: "air",
      price: "unpriced",
      images: "all",
      stock: "all",
      archived: "archived",
      website: "off",
    });
  });

  it("treats only the defaults as unfiltered", () => {
    expect(isFiltered(DEFAULT_FILTERS)).toBe(false);
    expect(isFiltered(filters({ q: "   " }))).toBe(false);
    expect(isFiltered(filters({ q: "air" }))).toBe(true);
    expect(isFiltered(filters({ stock: "all" }))).toBe(true);
    expect(isFiltered(filters({ archived: "archived" }))).toBe(true);
    expect(isFiltered(filters({ website: "on" }))).toBe(true);
  });
});

describe("serializing back to the URL", () => {
  it("drops defaults and only touches the keys the patch names", () => {
    expect(serializeFilters({ price: "unpriced", stock: "all" })).toEqual({
      price: "unpriced",
      stock: "all",
    });
    expect(serializeFilters({ price: "all" })).toEqual({ price: null });
    // "in" is stock's default, so it is never written.
    expect(serializeFilters({ stock: "in" })).toEqual({ stock: null });
    expect(serializeFilters({ q: "" })).toEqual({ q: null });
    expect(serializeFilters({ website: "off" })).toEqual({ website: "off" });
    expect(serializeFilters({ website: "all" })).toEqual({ website: null });
  });

  it("encodes the archived scope as ?archived=1, absent when active", () => {
    expect(serializeFilters({ archived: "archived" })).toEqual({ archived: "1" });
    expect(serializeFilters({ archived: "active" })).toEqual({ archived: null });
  });

  it("round-trips through parseFilters", () => {
    const state = filters({
      q: "air",
      price: "unpriced",
      stock: "out",
      archived: "archived",
      website: "on",
    });
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(serializeFilters(state))) {
      if (value !== null) params.set(key, value);
    }
    expect(parseFilters(params)).toEqual(state);
  });

  it("clears every key it owns", () => {
    expect(clearedFilters()).toEqual({
      q: null,
      price: null,
      images: null,
      stock: null,
      archived: null,
      website: null,
    });
  });
});

describe("the archived scope", () => {
  const liveVariant = variant({ color: "live" });
  const archivedVariant = variant({ color: "old", archived: true });
  const models = [
    model("Live model", [liveVariant, archivedVariant]),
    model("Dead model", [variant({ color: "dead" })], true),
  ];

  it("hides archived models and archived variants by default", () => {
    const result = filterModels(models, filters());
    expect(result.map((m) => m.modelName)).toEqual(["Live model"]);
    expect(result[0].variants.map((v) => v.color)).toEqual(["live"]);
  });

  it("shows an archived model with all its variants, and live models' archived variants only", () => {
    const result = filterModels(models, filters({ archived: "archived" }));
    expect(result.map((m) => m.modelName)).toEqual(["Live model", "Dead model"]);
    expect(result[0].variants.map((v) => v.color)).toEqual(["old"]);
    expect(result[1].variants.map((v) => v.color)).toEqual(["dead"]);
  });
});

describe("search", () => {
  const models = [
    model("Air Force 1", [variant({ color: "white" })]),
    model("Samba OG", [variant({ color: "black" })]),
  ];

  it("matches the model name case-insensitively and keeps every surviving variant", () => {
    const result = filterModels(models, filters({ q: "force" }));
    expect(result.map((m) => m.modelName)).toEqual(["Air Force 1"]);
    expect(result[0].variants).toHaveLength(1);
  });

  it("does not match colour", () => {
    expect(filterModels(models, filters({ q: "white" }))).toHaveLength(0);
  });
});

describe("price, images and stock", () => {
  const models = [
    model("Model", [
      variant({ color: "priced", hasPrice: true, imageCount: 1, totalStock: 3 }),
      variant({ color: "unpriced", hasPrice: false, imageCount: 0, totalStock: 0 }),
    ]),
  ];

  it("defaults to in-stock only", () => {
    const result = filterModels(models, filters());
    expect(result[0].variants.map((v) => v.color)).toEqual(["priced"]);
  });

  it("composes with AND", () => {
    expect(
      filterModels(models, filters({ price: "unpriced", stock: "all" }))[0].variants.map(
        (v) => v.color,
      ),
    ).toEqual(["unpriced"]);
    // unpriced AND in-stock matches nothing, so the whole model drops out.
    expect(filterModels(models, filters({ price: "unpriced" }))).toHaveLength(0);
  });

  it("filters on images and on out-of-stock", () => {
    expect(
      filterModels(models, filters({ images: "without", stock: "all" }))[0].variants.map(
        (v) => v.color,
      ),
    ).toEqual(["unpriced"]);
    expect(
      filterModels(models, filters({ stock: "out" }))[0].variants.map((v) => v.color),
    ).toEqual(["unpriced"]);
  });

  it("drops a model when no variant survives", () => {
    expect(filterModels(models, filters({ images: "without" }))).toHaveLength(0);
  });
});

describe("the banner contract", () => {
  // The banners count unpriced/unphotographed live variants regardless of
  // stock, so clicking one must land on a filter state whose list length
  // equals the banner's number — hence the stock=all reset.
  const models = [
    model("A", [
      variant({ color: "a1", hasPrice: false, totalStock: 0 }),
      variant({ color: "a2", hasPrice: false, totalStock: 5 }),
    ]),
    model("B", [variant({ color: "b1", hasPrice: false, totalStock: 0, archived: true })]),
    model("C", [variant({ color: "c1", hasPrice: false })], true),
  ];

  const bannerCount = models.reduce(
    (sum, m) =>
      sum + (m.archived ? 0 : m.variants.filter((v) => !v.archived && !v.hasPrice).length),
    0,
  );

  it("shows exactly as many products as the banner claims", () => {
    const result = filterModels(models, filters({ price: "unpriced", stock: "all" }));
    const shown = countVariants(result);
    expect(bannerCount).toBe(2);
    expect(shown).toBe(bannerCount);
  });
});

describe("the Kind tabs", () => {
  it("open on Shoes, and only Clothes and Accessories are written to the URL", () => {
    expect(parseKindTab(null)).toBe("shoes");
    expect(parseKindTab("clothes")).toBe("clothes");
    expect(parseKindTab("accessories")).toBe("accessories");
    expect(parseKindTab("all")).toBe("shoes");
    expect(serializeKindTab("shoes")).toEqual({ kind: null });
    expect(serializeKindTab("clothes")).toEqual({ kind: "clothes" });
  });

  it("are a scope, not a filter: clearing filters keeps the tab", () => {
    expect(clearedFilters()).not.toHaveProperty("kind");
    expect(isFiltered(parseFilters(new URLSearchParams("kind=clothes")))).toBe(false);
  });

  it("show one Kind's Models and never a mix", () => {
    const models = [
      model("Air Force 1", [variant()]),
      model("Hoodie", [variant()], false, "clothes"),
      model("Cap", [variant()], false, "accessories"),
    ];
    expect(inKind(models, "clothes").map((m) => m.modelName)).toEqual(["Hoodie"]);
    expect(inKind(models, "shoes").map((m) => m.modelName)).toEqual(["Air Force 1"]);
  });

  it("count what needs attention per tab, live rows only, whatever their stock", () => {
    const models = [
      model("A", [
        variant({ color: "a1", hasPrice: false, imageCount: 0, totalStock: 0 }),
        variant({ color: "a2", hasPrice: false, archived: true }),
      ]),
      model("B", [variant({ color: "b1", imageCount: 0 })]),
      model("C", [variant({ color: "c1", hasPrice: false })], true),
    ];
    expect(needsAttention(models)).toEqual({ unpriced: 1, unphotographed: 2 });
  });
});


/**
 * Issue #25: the row's reasons come from the same rule the storefront reads
 * with (lib/catalog/listing.ts), so a badge can never disagree with the site.
 */
describe("why a row is not Listed", () => {
  it("is nothing for a Listed colour", () => {
    const m = model("Air Force 1", [variant()]);
    expect(rowUnlistedReasons(m, m.variants[0])).toEqual([]);
  });

  it("names the Model's reasons and the colour's own", () => {
    const m = model(
      "Hoodie",
      [variant({ hasPrice: false, totalStock: 0, imageCount: 0, archived: true })],
      false,
      "clothes",
      "store-only",
    );
    expect(rowUnlistedReasons(m, m.variants[0])).toEqual([
      "store-only",
      "archived",
      "unpriced",
      "out-of-stock",
      "no-photo",
    ]);
  });

  it("badges a colour with its own reasons only — the Model's sit on its header", () => {
    const storeOnly = model("Hoodie", [variant({ imageCount: 0 })], false, "clothes", "store-only");
    expect(colourBadges(storeOnly, storeOnly.variants[0])).toEqual(["no-photo"]);

    const archivedModel = model("Retired", [variant()], true);
    expect(colourBadges(archivedModel, archivedModel.variants[0])).toEqual([]);

    const archivedColour = model("Air Force 1", [variant({ archived: true, totalStock: 0 })]);
    expect(colourBadges(archivedColour, archivedColour.variants[0])).toEqual([
      "archived",
      "out-of-stock",
    ]);
  });
});

describe("the Website filter", () => {
  const models = [
    model("Air Force 1", [
      variant({ color: "listed" }),
      variant({ color: "photoless", imageCount: 0 }),
      variant({ color: "sold-out", totalStock: 0 }),
    ]),
    model("Hoodie", [variant({ color: "grey" })], false, "clothes", "store-only"),
  ];
  const colours = (result: ModelRow[]) => result.flatMap((m) => m.variants.map((v) => v.color));

  it("shows every row when unset", () => {
    expect(colours(filterModels(models, filters({ stock: "all" })))).toEqual([
      "listed",
      "photoless",
      "sold-out",
      "grey",
    ]);
  });

  it("on: only Listed rows", () => {
    expect(colours(filterModels(models, filters({ website: "on", stock: "all" })))).toEqual([
      "listed",
    ]);
  });

  it("off: every row not Listed, for any reason", () => {
    expect(colours(filterModels(models, filters({ website: "off", stock: "all" })))).toEqual([
      "photoless",
      "sold-out",
      "grey",
    ]);
  });

  it("composes with the other filters like any filter", () => {
    expect(colours(filterModels(models, filters({ website: "off" })))).toEqual([
      "photoless",
      "grey",
    ]);
  });

  // Archived is a reason too, so "off" lists archived rows even from the
  // Active scope; the Archived scope still narrows to archived rows only.
  describe("and Archived rows", () => {
    const withArchived = [
      model("Air Force 1", [
        variant({ color: "listed" }),
        variant({ color: "retired-colour", archived: true }),
      ]),
      model("Retired", [variant({ color: "retired-model" })], true),
    ];

    it("off lists them from the Active scope too", () => {
      expect(colours(filterModels(withArchived, filters({ website: "off" })))).toEqual([
        "retired-colour",
        "retired-model",
      ]);
    });

    it("off within the Archived scope lists only them", () => {
      expect(
        colours(filterModels(withArchived, filters({ website: "off", archived: "archived" }))),
      ).toEqual(["retired-colour", "retired-model"]);
    });

    it("on never lists them — an archived row is never Listed", () => {
      expect(colours(filterModels(withArchived, filters({ website: "on" })))).toEqual(["listed"]);
    });

    it("stay hidden from the Active scope without the Website filter", () => {
      expect(colours(filterModels(withArchived, filters()))).toEqual(["listed"]);
    });

    it("count in the denominator exactly when off admits them", () => {
      expect(countInScope(withArchived, filters())).toBe(1);
      expect(countInScope(withArchived, filters({ website: "off" }))).toBe(3);
      expect(countInScope(withArchived, filters({ archived: "archived" }))).toBe(2);
      expect(countInScope(withArchived, filters({ website: "off", archived: "archived" }))).toBe(2);
    });
  });
});
