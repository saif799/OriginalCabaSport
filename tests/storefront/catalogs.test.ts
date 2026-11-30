import { describe, expect, it } from "vitest";
import {
  bareSize,
  matchesSearch,
  matchesSizes,
  parseSizeTokens,
  selectedSizesOn,
  sizeSections,
  sizeToken,
} from "@/lib/storefront/catalogs";
import type { SizeScale } from "@/lib/catalog/kinds";

function product(sizeScale: SizeScale, sizes: (string | [string, number])[]) {
  return {
    sizeScale,
    sizes: sizes.map((entry) => {
      const [size, quantity] = typeof entry === "string" ? [entry, 1] : entry;
      return { size, quantity };
    }),
  };
}

describe("sizeToken", () => {
  it("keeps a Shoe EU size bare, so a shared ?sizes=42 link still means shoe 42", () => {
    expect(sizeToken("shoe-eu", "42")).toBe("42");
  });

  it("carries the scale on every other size", () => {
    expect(sizeToken("clothing-numbers", "42")).toBe("clothing-numbers:42");
    expect(sizeToken("letters", "XL")).toBe("letters:XL");
  });

  it("has none for One Size, which is never a filter choice", () => {
    expect(sizeToken("one-size", "One Size")).toBeNull();
  });

  it("has none for a size its scale does not hold", () => {
    expect(sizeToken("letters", "42")).toBeNull();
  });
});

describe("sizeSections", () => {
  it("gives one section per Size Scale in use, each in its scale's order", () => {
    const sections = sizeSections([
      product("clothing-numbers", ["44", "36"]),
      product("letters", ["XL", "S"]),
      product("letters", ["XS", "S"]),
    ]);

    expect(sections).toEqual([
      {
        scale: "letters",
        options: [
          { token: "letters:XS", size: "XS" },
          { token: "letters:S", size: "S" },
          { token: "letters:XL", size: "XL" },
        ],
      },
      {
        scale: "clothing-numbers",
        options: [
          { token: "clothing-numbers:36", size: "36" },
          { token: "clothing-numbers:44", size: "44" },
        ],
      },
    ]);
  });

  it("offers only sizes some product has in stock", () => {
    expect(
      sizeSections([product("shoe-eu", [["41", 0], ["42", 2]])]),
    ).toEqual([{ scale: "shoe-eu", options: [{ token: "42", size: "42" }] }]);
  });

  it("has no section at all when every product is One Size", () => {
    expect(sizeSections([product("one-size", ["One Size"])])).toEqual([]);
  });
});

describe("parseSizeTokens", () => {
  it("reads an old link's bare numbers as shoe sizes", () => {
    expect(parseSizeTokens("42,43.0")).toEqual(["42", "43"]);
  });

  it("reads sizes that carry their scale", () => {
    expect(parseSizeTokens("letters:xl,clothing-numbers:42")).toEqual([
      "letters:XL",
      "clothing-numbers:42",
    ]);
  });

  it("drops anything that names no filterable size", () => {
    expect(
      parseSizeTokens("abc,one-size:One Size,letters:42,nope:1,,"),
    ).toEqual([]);
    expect(parseSizeTokens(null)).toEqual([]);
  });
});

describe("matching a size selection", () => {
  const shoe = product("shoe-eu", ["42"]);
  const trousers = product("clothing-numbers", ["42", ["44", 0]]);

  it("never matches a size across scales", () => {
    expect(matchesSizes(shoe, ["42"])).toBe(true);
    expect(matchesSizes(trousers, ["42"])).toBe(false);
    expect(matchesSizes(trousers, ["clothing-numbers:42"])).toBe(true);
    expect(matchesSizes(shoe, ["clothing-numbers:42"])).toBe(false);
  });

  it("matches any one of several sizes, in stock only", () => {
    expect(matchesSizes(trousers, ["letters:M", "clothing-numbers:42"])).toBe(true);
    expect(matchesSizes(trousers, ["clothing-numbers:44"])).toBe(false);
  });

  it("matches everything when nothing is selected", () => {
    expect(matchesSizes(trousers, [])).toBe(true);
  });

  it("reduces a selection to the sizes of one product's own scale", () => {
    const selected = ["42", "clothing-numbers:44", "letters:M"];
    expect(selectedSizesOn("shoe-eu", selected)).toEqual(["42"]);
    expect(selectedSizesOn("clothing-numbers", selected)).toEqual(["44"]);
    expect(selectedSizesOn("one-size", selected)).toEqual([]);
  });

  it("names a selected size without its scale", () => {
    expect(bareSize("clothing-numbers:44")).toBe("44");
    expect(bareSize("42")).toBe("42");
  });
});

describe("matchesSearch", () => {
  const hoodie = { modelName: "Tech Fleece Hoodie", color: "Black" };

  it("searches the model and colour names, whatever the case", () => {
    expect(matchesSearch(hoodie, "fleece")).toBe(true);
    expect(matchesSearch(hoodie, "HOODIE black")).toBe(true);
    expect(matchesSearch(hoodie, "jordan")).toBe(false);
  });
});
