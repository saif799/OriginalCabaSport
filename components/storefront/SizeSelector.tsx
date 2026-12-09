"use client";

import { useId, useState } from "react";
import { CheckCircle2, Ruler } from "lucide-react";
import ZfPrice from "@/components/zone-final/ZfPrice";
import Ltr from "@/components/storefront/Ltr";
import StepBadge from "@/components/storefront/StepBadge";
import { SizeGuideTable, sizeGuideRows } from "@/components/storefront/SizeGuide";
import { Trans, useT } from "@/app/i18n/client";
import { sizeWordContext } from "@/lib/storefront/catalogs";
import type { SizeScale } from "@/lib/catalog/kinds";

type SizeOption = {
  inventoryId: string;
  size: string;
  quantity: number;
  resolvedPrice: number;
};

/**
 * The size picker of the product page (Original Zone). Each size is the
 * catalog's `.zf-chip` at a 48px square: hairline, square, ink when pressed;
 * a sold-out size is dashed, muted and struck through. Styles live in
 * components/zone-final/zf-product.css.
 *
 * The block is framed as "step 1" — a numbered heading and a status line
 * beneath the chips — because it gates step 2 (the order form's CTA asks
 * for a size until one is picked). See OrderForm.
 *
 * The status line uses <Trans> rather than a plain t() call because the size
 * has to sit inside an LTR isolate *within* the sentence, and Arabic puts it
 * in a different position than French ("Pointure 42 sélectionnée" vs
 * "تم اختيار المقاس 42"). Concatenating around t() would hardcode French word
 * order into the component.
 */
export default function SizeSelector({
  sizeScale,
  sizes,
  selectedInventoryId,
  onSelect,
  headlinePrice,
  compareAtPrice = null,
}: {
  /** Picks the word for a size: *pointure* or *taille*. */
  sizeScale: SizeScale;
  sizes: SizeOption[];
  selectedInventoryId: string | null;
  onSelect: (size: SizeOption) => void;
  /** The price already shown beside the title, so this block can stay quiet
   *  unless the chosen size actually costs something different. */
  headlinePrice?: number;
  compareAtPrice?: number | null;
}) {
  const { t } = useT("product");
  const context = sizeWordContext(sizeScale);
  const selected = sizes.find((s) => s.inventoryId === selectedInventoryId);
  const guideRows = sizeGuideRows(
    sizeScale,
    sizes.map((s) => s.size),
  );
  const [guideOpen, setGuideOpen] = useState(false);
  const guideId = useId();

  // Per-size price overrides are rare (see the 3-level resolution in
  // lib/helpers). Repeating the headline price here on every selection was a
  // third copy of the same number; show it only when it genuinely differs.
  const sizePriceDiffers =
    selected != null &&
    selected.resolvedPrice > 0 &&
    headlinePrice != null &&
    selected.resolvedPrice !== headlinePrice;

  return (
    <div>
      <div className="zf-pdp-hrow">
        <StepBadge step={1} />
        <h2 className="oz-heading zf-pdp-h">{t("size.heading", { context })}</h2>
        {/* Quiet on purpose: a link-weight disclosure at the heading's end,
            not a second button competing with the chips. Absent when there is
            no standard data for the scale (see sizeGuideRows). */}
        {guideRows.length > 0 && (
          <button
            type="button"
            aria-expanded={guideOpen}
            aria-controls={guideId}
            onClick={() => setGuideOpen((open) => !open)}
            className="zf-pdp-guide-btn"
          >
            <Ruler className="size-3.5" strokeWidth={1.5} aria-hidden />
            <span>{t("sizeGuide.toggle")}</span>
          </button>
        )}
      </div>

      {/* Always in the DOM (hidden when shut) so aria-controls names a real
          element. */}
      {guideRows.length > 0 && (
        <SizeGuideTable
          id={guideId}
          hidden={!guideOpen}
          rows={guideRows}
          selectedSize={selected?.size ?? null}
        />
      )}

      {/* Sizes are catalog data in Latin script: the whole run stays LTR so
          the chips read left-to-right (39, 40, 41… or S, M, L…) in both
          locales. Under an RTL page the run is pushed to the page's start
          (its right edge) so it lines up with the heading above it. The
          chips are the catalog's .zf-chip: hairline square, ink when pressed. */}
      <div className="zf-pdp-sizes" dir="ltr">
        {sizes.map((s) => {
          const outOfStock = s.quantity === 0;
          const isActive = s.inventoryId === selectedInventoryId;
          return (
            <button
              key={s.inventoryId}
              type="button"
              disabled={outOfStock}
              aria-pressed={isActive}
              onClick={() => !outOfStock && onSelect(s)}
              // min-width, not a fixed square: "XXXL" is wider than "42".
              className="zf-chip zf-pdp-size"
            >
              {s.size}
            </button>
          );
        })}
      </div>

      <p className="zf-pdp-status" data-on={selected ? "" : undefined}>
        <CheckCircle2 className="size-4 shrink-0" strokeWidth={1.8} aria-hidden />
        <span>
          {!selected ? (
            t("size.prompt", { context })
          ) : selected.quantity <= 3 ? (
            // `count` drives i18next's plural selection, which delegates to
            // Intl.PluralRules — Arabic gets all six CLDR categories for free.
            <Trans
              t={t}
              i18nKey="size.low"
              context={context}
              count={selected.quantity}
              values={{ size: selected.size, count: selected.quantity }}
              components={[<Ltr key="size" />]}
            />
          ) : (
            <Trans
              t={t}
              i18nKey="size.selected"
              context={context}
              values={{ size: selected.size }}
              components={[<Ltr key="size" />]}
            />
          )}
        </span>
      </p>

      {sizePriceDiffers && (
        <div className="zf-pdp-sizeprice">
          <p>
            <Trans
              t={t}
              i18nKey="size.priceFor"
              context={context}
              values={{ size: selected!.size }}
              components={[<Ltr key="size" />]}
            />
          </p>
          <ZfPrice price={selected!.resolvedPrice} compareAtPrice={compareAtPrice} small />
        </div>
      )}
    </div>
  );
}
