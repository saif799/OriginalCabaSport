"use client";

import Ltr from "@/components/storefront/Ltr";
import { useT } from "@/app/i18n/client";
import type { SizeScale } from "@/lib/catalog/kinds";

/**
 * A standard men's sneaker conversion (Nike's published men's chart), keyed
 * by the EU size as `parseSize` spells it ("42.5", never "42,5"). Brands
 * differ by half a size either way, which is why the guide says "approximate".
 */
const SHOE_EU_CHART: Record<string, { us: string; cm: string }> = {
  "38.5": { us: "6", cm: "24" },
  "39": { us: "6.5", cm: "24.5" },
  "40": { us: "7", cm: "25" },
  "40.5": { us: "7.5", cm: "25.5" },
  "41": { us: "8", cm: "26" },
  "42": { us: "8.5", cm: "26.5" },
  "42.5": { us: "9", cm: "27" },
  "43": { us: "9.5", cm: "27.5" },
  "44": { us: "10", cm: "28" },
  "44.5": { us: "10.5", cm: "28.5" },
  "45": { us: "11", cm: "29" },
  "45.5": { us: "11.5", cm: "29.5" },
  "46": { us: "12", cm: "30" },
  "47": { us: "12.5", cm: "30.5" },
  "47.5": { us: "13", cm: "31" },
  "48": { us: "13.5", cm: "31.5" },
  "48.5": { us: "14", cm: "32" },
  "49.5": { us: "15", cm: "33" },
};

export type SizeGuideRow = { eu: string; us: string; cm: string };

/**
 * The rows worth showing for this Product: only the sizes it sells, in the
 * order SizeSelector already shows them. Empty when there is no standard data
 * for the scale (Letters, Clothing Numbers, One Size) or none of its sizes is
 * on the chart — the caller then shows no guide at all rather than an empty
 * one.
 */
export function sizeGuideRows(
  scale: SizeScale,
  sizes: readonly string[],
): SizeGuideRow[] {
  if (scale !== "shoe-eu") return [];
  const seen = new Set<string>();
  const rows: SizeGuideRow[] = [];
  for (const eu of sizes) {
    const row = SHOE_EU_CHART[eu];
    if (!row || seen.has(eu)) continue;
    seen.add(eu);
    rows.push({ eu, ...row });
  }
  return rows;
}

/**
 * The conversion table SizeSelector discloses under its heading. Hairlines
 * only, tabular figures, each number in its own LTR isolate; the picked
 * size's row sits on a stone band in bold so the customer can read their size
 * across. Styles: `.zf-pdp-guide` in components/zone-final/zf-product.css.
 */
export function SizeGuideTable({
  id,
  hidden,
  rows,
  selectedSize,
}: {
  id: string;
  hidden: boolean;
  rows: SizeGuideRow[];
  selectedSize: string | null;
}) {
  const { t } = useT("product");
  return (
    <div id={id} hidden={hidden} className="zf-pdp-guide">
      <table>
        <caption className="sr-only">{t("sizeGuide.caption")}</caption>
        <thead>
          <tr>
            <th scope="col" className="oz-label">
              {t("sizeGuide.eu")}
            </th>
            <th scope="col" className="oz-label">
              {t("sizeGuide.us")}
            </th>
            <th scope="col" className="oz-label">
              {t("sizeGuide.cm")}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.eu}
              aria-current={row.eu === selectedSize ? "true" : undefined}
            >
              <td>
                <Ltr>{row.eu}</Ltr>
              </td>
              <td>
                <Ltr>{row.us}</Ltr>
              </td>
              <td>
                <Ltr>{row.cm}</Ltr>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="zf-pdp-guide-note">{t("sizeGuide.note")}</p>
    </div>
  );
}
