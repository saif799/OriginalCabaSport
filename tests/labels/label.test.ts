import { describe, expect, it } from "vitest";
import {
  PDFArray,
  PDFDocument,
  PDFPage,
  PDFRawStream,
  decodePDFRawStream,
} from "pdf-lib";
import { labelFor, renderLabels, type Label } from "@/lib/labels/label";

const MM = 72 / 25.4;
/** Two printer dots at 203 dpi: the narrowest bar that prints dependably. */
const BAR = (2 * 72) / 203;

const label: Label = {
  modelName: "Air Force 1",
  color: "Triple White",
  price: 8500,
  productCode: 123456,
};

function contentOf(page: PDFPage): string {
  const contents = page.node.Contents()!;
  const streams =
    contents instanceof PDFArray
      ? contents.asArray().map((ref) => page.doc.context.lookup(ref))
      : [contents];
  return streams
    .map((s) => Buffer.from(decodePDFRawStream(s as PDFRawStream).decode()).toString("latin1"))
    .join("\n");
}

/** Every line of text on the page, in the order drawn. */
const textsOf = (page: PDFPage) =>
  [...contentOf(page).matchAll(/<([0-9A-F]*)> Tj/g)].map(([, hex]) =>
    Buffer.from(hex, "hex").toString("latin1"),
  );

/** The barcode's black bars, left to right. */
const barsOf = (page: PDFPage) =>
  [...contentOf(page).matchAll(/([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) re/g)]
    .map(([, x, y, width, height]) => ({ x: +x, y: +y, width: +width, height: +height }))
    .sort((a, b) => a.x - b.x);

async function pagesOf(labels: Label[]) {
  return (await PDFDocument.load(await renderLabels(labels))).getPages();
}

describe("labelFor: what a Product's Label says", () => {
  const model = { modelName: "Air Force 1", basePrice: 9000 };

  it("shows the colour's own price, else the model's", () => {
    const shoe = { color: "White", productCode: 123456, priceOverride: null };

    expect(labelFor(model, shoe).price).toBe(9000);
    expect(labelFor(model, { ...shoe, priceOverride: 8500 }).price).toBe(8500);
  });

  it("shows no price for an unpriced Product", () => {
    const shoe = { color: "White", productCode: 123456, priceOverride: null };

    expect(labelFor({ ...model, basePrice: 0 }, shoe).price).toBeNull();
  });

  it("refuses a colour that has no Product Code yet", () => {
    expect(() =>
      labelFor(model, { color: "White", productCode: null, priceOverride: null }),
    ).toThrow(/backfillProductCodes/);
  });
});

describe("renderLabels", () => {
  it("makes one 40 × 35 mm page per Label", async () => {
    const pages = await pagesOf([label, { ...label, productCode: 654321 }]);

    expect(pages).toHaveLength(2);
    for (const page of pages) {
      expect(page.getWidth()).toBeCloseTo(40 * MM);
      expect(page.getHeight()).toBeCloseTo(35 * MM);
    }
    expect(textsOf(pages[1])).toContain("654321");
  });

  it("writes the store, Model, colour, price and code — and no size", async () => {
    const [page] = await pagesOf([label]);

    expect(textsOf(page)).toEqual([
      "Original zone",
      "Air Force 1",
      "Triple White",
      "8 500 DA",
      "123456",
    ]);
  });

  it("leaves the price off when there is none", async () => {
    const [page] = await pagesOf([{ ...label, price: null }]);

    expect(textsOf(page).join(" ")).not.toContain("DA");
  });

  it("draws the Product Code as CODE128, two dots to the narrowest bar", async () => {
    const [page] = await pagesOf([label]);
    const bars = barsOf(page);

    // Read the bars back into modules: "1" black, "0" white.
    const start = bars[0].x;
    let modules = "";
    for (const bar of bars) {
      modules = modules.padEnd(Math.round((bar.x - start) / BAR), "0");
      modules += "1".repeat(Math.round(bar.width / BAR));
    }
    // From the CODE128 table: start C, 12, 34, 56, check symbol 44, stop.
    expect(modules).toBe(
      "11010011100" +
        "10110011100" +
        "10001011000" +
        "11100010110" +
        "10001101110" +
        "1100011101011",
    );
    for (const bar of bars) {
      expect(bar.width / BAR).toBeCloseTo(Math.round(bar.width / BAR));
    }

    // It starts on a whole dot, centred to within one, with the 10-module
    // quiet zone a scanner needs on both sides.
    const dot = BAR / 2;
    expect(start / dot).toBeCloseTo(Math.round(start / dot));
    const right = page.getWidth() - bars.at(-1)!.x - bars.at(-1)!.width;
    expect(Math.abs(start - right)).toBeLessThan(dot);
    expect(Math.min(start, right)).toBeGreaterThanOrEqual(10 * BAR);
  });

  it("shortens a name too long for the label instead of running off it", async () => {
    const [page] = await pagesOf([
      { ...label, color: "University Red / Black / White / Metallic Silver" },
    ]);

    const [, , color] = textsOf(page);
    expect(color.startsWith("University Red")).toBe(true);
    expect(color.endsWith("\x85")).toBe(true); // "…" in the PDF's own encoding
  });

  it("keeps an accent typed as a letter plus a combining mark", async () => {
    const [page] = await pagesOf([{ ...label, color: "Créme" }]);

    expect(textsOf(page)).toContain("Créme");
  });

  it("still prints when a name has letters the label font lacks", async () => {
    const [page] = await pagesOf([{ ...label, color: "أبيض" }]);

    expect(textsOf(page)).toContain("????");
  });
});
