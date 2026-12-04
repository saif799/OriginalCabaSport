"use client";

import { cn } from "@/lib/utils";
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

const HEAD =
  "py-1.5 text-start text-[11px] font-medium tracking-wider text-(--sf-muted) uppercase";

/**
 * The conversion table SizeSelector discloses under its heading. Hairlines
 * only, DM Mono tabular figures, each number in its own LTR isolate; the
 * picked size's row takes the active treatment (Pine) so the customer can
 * read their size across.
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
    <div id={id} hidden={hidden} className="border-y border-(--sf-line) py-2">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">{t("sizeGuide.caption")}</caption>
        <thead>
          <tr className="border-b border-(--sf-line)">
            <th scope="col" className={HEAD}>
              {t("sizeGuide.eu")}
            </th>
            <th scope="col" className={HEAD}>
              {t("sizeGuide.us")}
            </th>
            <th scope="col" className={HEAD}>
              {t("sizeGuide.cm")}
            </th>
          </tr>
        </thead>
        <tbody className="font-mono tabular-nums">
          {rows.map((row) => {
            const active = row.eu === selectedSize;
            return (
              <tr
                key={row.eu}
                aria-current={active ? "true" : undefined}
                className={cn(
                  "border-b border-(--sf-line) last:border-b-0",
                  active
                    ? "font-medium text-(--sf-accent)"
                    : "text-(--sf-text)",
                )}
              >
                <td className="py-1.5">
                  <Ltr>{row.eu}</Ltr>
                </td>
                <td className="py-1.5">
                  <Ltr>{row.us}</Ltr>
                </td>
                <td className="py-1.5">
                  <Ltr>{row.cm}</Ltr>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="pt-2 text-xs text-(--sf-muted)">{t("sizeGuide.note")}</p>
    </div>
  );
}
