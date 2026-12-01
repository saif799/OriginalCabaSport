/**
 * The Label: the 40 × 35 mm sticker on every piece in the shop (ADR-0016). It
 * names the colour, not the size, so one Label fits every size of a Product.
 *
 * Pure — no database and no DOM — and drawn as vectors, with the bars sized and
 * placed in whole dots of a 203 dpi printer: they stay sharp when printed at
 * 100% scale. When Labels print, and from which screen, is not decided yet:
 * nothing calls this so far.
 */
import JsBarcode from "jsbarcode";
import {
  PDFDocument,
  PDFFont,
  PDFPage,
  StandardFonts,
  fill,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  rgb,
  setFillingRgbColor,
} from "pdf-lib";
import { formatDZD } from "@/lib/format";
import { resolveProductPrice } from "@/lib/helpers";

const STORE_NAME = "Original zone";

export type Label = {
  modelName: string;
  color: string;
  /** DZD; null prints no price. */
  price: number | null;
  productCode: number;
};

/**
 * What a Product's Label says. The price is the colour's: a size with a price
 * of its own is charged at the Till, never printed.
 */
export function labelFor(
  model: { modelName: string; basePrice: number },
  shoe: { color: string; priceOverride: number | null; productCode: number | null },
): Label {
  if (shoe.productCode === null) {
    throw new Error(
      `${model.modelName} ${shoe.color} has no Product Code: run lib/scripts/backfillProductCodes.ts --apply`,
    );
  }
  const price = resolveProductPrice(model.basePrice, shoe.priceOverride, null);
  return {
    modelName: model.modelName,
    color: shoe.color,
    price: price > 0 ? price : null,
    productCode: shoe.productCode,
  };
}

const PT_PER_MM = 72 / 25.4;
const WIDTH = 40 * PT_PER_MM;
const HEIGHT = 35 * PT_PER_MM;
const MARGIN = 4;
const SMALLEST_TEXT = 7;
/** One dot of a 203 dpi printer, in points. */
const DOT = 72 / 203;
const BAR_WIDTH = 2 * DOT;
const BARS_BOTTOM = 13;
const BARS_HEIGHT = 27;

/** The CODE128 modules of a value, "1" black and "0" white. */
function code128(value: string): string {
  const target: { encodings?: { data: string }[] } = {};
  JsBarcode(target, value, { format: "CODE128" });
  return target.encodings!.map((encoding) => encoding.data).join("");
}

function drawBars(page: PDFPage, modules: string) {
  // Centred, then moved onto the dot grid so no bar edge falls inside a dot.
  const left = Math.round((WIDTH - modules.length * BAR_WIDTH) / 2 / DOT) * DOT;
  page.pushOperators(pushGraphicsState(), setFillingRgbColor(0, 0, 0));
  for (const bar of modules.matchAll(/1+/g)) {
    page.pushOperators(
      rectangle(
        left + bar.index * BAR_WIDTH,
        BARS_BOTTOM,
        bar[0].length * BAR_WIDTH,
        BARS_HEIGHT,
      ),
      fill(),
    );
  }
  page.pushOperators(popGraphicsState());
}

/**
 * One line, centred: letters the font lacks become "?". A line wider than the
 * label is set smaller, and past `SMALLEST_TEXT` cut short with "…".
 */
function drawLine(page: PDFPage, text: string, y: number, ideal: number, font: PDFFont) {
  const known = new Set(font.getCharacterSet());
  // NFC first: the font has "é" but no combining accent.
  const letters = Array.from(text.normalize("NFC"), (c) =>
    known.has(c.codePointAt(0)!) ? c : "?",
  );
  let line = letters.join("");
  let size = ideal;
  const tooWide = () => font.widthOfTextAtSize(line, size) > WIDTH - 2 * MARGIN;
  while (tooWide() && size > SMALLEST_TEXT) size -= 0.5;
  while (tooWide()) {
    letters.pop();
    line = `${letters.join("").trimEnd()}…`;
  }
  page.drawText(line, {
    x: (WIDTH - font.widthOfTextAtSize(line, size)) / 2,
    y,
    size,
    font,
    color: rgb(0, 0, 0),
  });
}

/** A PDF with one page per Label, in order; repeat a Label for more copies. */
export async function renderLabels(labels: Label[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);

  for (const label of labels) {
    const page = pdf.addPage([WIDTH, HEIGHT]);
    const code = String(label.productCode);

    drawLine(page, STORE_NAME, HEIGHT - 10, 7, regular);
    drawLine(page, label.modelName, HEIGHT - 23, 10, bold);
    drawLine(page, label.color, HEIGHT - 34, 8, regular);
    if (label.price !== null) {
      // fr-DZ may group with a narrow no-break space, which the font lacks.
      const price = formatDZD(label.price).replace(/\s/g, " ");
      drawLine(page, price, HEIGHT - 51, 13, bold);
    }
    drawBars(page, code128(code));
    drawLine(page, code, 3, 9, regular);
  }

  return pdf.save();
}
