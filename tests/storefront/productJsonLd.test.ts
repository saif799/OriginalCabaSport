import { describe, expect, it } from "vitest";
import { productJsonLd, type ProductJsonLdInput } from "@/lib/storefront/seo";

const product: ProductJsonLdInput = {
  lng: "fr",
  shoeId: "shoe-1",
  modelName: "Air Force 1",
  color: "White",
  kind: "shoes",
  sizeScale: "shoe-eu",
  description: "prose",
  price: 20000,
  compareAtPrice: null,
  images: [],
  inStock: true,
  sizes: ["42"],
};

describe("productJsonLd by Kind and Size Scale", () => {
  it("calls a shoe a basketball shoe sold by pointure", () => {
    expect(productJsonLd(product)).toMatchObject({
      category: "Chaussures de basketball",
      additionalProperty: [{ name: "Pointure", value: "42" }],
    });
  });

  it("calls clothes clothes, sold by taille", () => {
    expect(
      productJsonLd({ ...product, kind: "clothes", sizeScale: "letters", sizes: ["M"] }),
    ).toMatchObject({
      category: "Vêtements",
      size: ["M"],
      additionalProperty: [{ name: "Taille", value: "M" }],
    });
  });

  it("states no size for One Size", () => {
    const jsonLd = productJsonLd({
      ...product,
      kind: "accessories",
      sizeScale: "one-size",
      sizes: ["One Size"],
    });

    expect(jsonLd.category).toBe("Accessoires");
    expect(jsonLd).not.toHaveProperty("size");
    expect(jsonLd).not.toHaveProperty("additionalProperty");
  });
});
