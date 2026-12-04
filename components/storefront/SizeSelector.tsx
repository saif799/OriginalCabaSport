"use client";

import { useId, useState } from "react";
import { CheckCircle2, Ruler } from "lucide-react";
import ProductPrice from "@/components/storefront/ProductPrice";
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
 * Design system §8.1 — the size chip. A 56px square, 4px radius, white with a
 * 1px token border and explicitly NO shadow; selected drops the border and
 * fills with ink. Out of stock uses the uniform 50% disabled treatment.
 * All of that lives in the shared `.sf-chip` recipe in globals.css.
 *
 * The whole block is framed as "step 1" — a hairline card with a numbered
 * badge and a status line beneath the chips — because it gates step 2
 * (the order form dims until a size is picked). See OrderForm.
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

  const statusColor = selected ? "var(--sf-accent)" : "var(--sf-text)";

  return (
    <div
      className="sf-body space-y-4 border border-(--sf-line) bg-(--sf-surface) p-5"
      style={{ borderRadius: "var(--sf-radius)" }}
    >
      <div className="flex flex-wrap items-baseline gap-x-3">
        <StepBadge step={1} />
        <h2 className="text-lg font-medium text-(--sf-text) md:text-xl">
          {t("size.heading", { context })}
        </h2>
        {/* Quiet on purpose: a link-weight disclosure at the heading's end,
            not a second button competing with the chips. Absent when there is
            no standard data for the scale (see sizeGuideRows). */}
        {guideRows.length > 0 && (
          <button
            type="button"
            aria-expanded={guideOpen}
            aria-controls={guideId}
            onClick={() => setGuideOpen((open) => !open)}
            className="ms-auto flex min-h-11 shrink-0 items-center gap-1.5 self-center text-xs text-(--sf-text) underline decoration-(--sf-muted) underline-offset-4 transition-colors duration-[120ms] hover:decoration-(--sf-text) focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-(--sf-text)"
          >
            <Ruler className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden />
            {t("sizeGuide.toggle")}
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
          locales. Under an RTL page the run is pushed to the card's start
          (its right edge) so it lines up with the heading above it; Tailwind's
          rtl: variant still matches here through the <html dir="rtl"> ancestor. */}
      <div className="flex flex-wrap gap-2 py-1 rtl:justify-end" dir="ltr">
        {sizes.map((s) => {
          const outOfStock = s.quantity === 0;
          const isActive = s.inventoryId === selectedInventoryId;
          return (
            <button
              key={s.inventoryId}
              type="button"
              disabled={outOfStock}
              aria-pressed={isActive}
              data-active={isActive}
              onClick={() => !outOfStock && onSelect(s)}
              // min-w, not a fixed square: "XXXL" is wider than "42".
              className="sf-chip h-[3.2rem] min-w-[3.2rem] px-1.5 text-base font-medium md:h-14 md:min-w-14 md:text-xl"
            >
              {s.size}
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-2 border-t border-(--sf-line) pt-3">
        <CheckCircle2
          className="h-4 w-4 shrink-0"
          strokeWidth={1.8}
          style={{ color: statusColor }}
          aria-hidden
        />
        <span className="text-sm font-medium" style={{ color: statusColor }}>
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
      </div>

      {sizePriceDiffers && (
        <div className="space-y-1">
          <p className="text-xs text-(--sf-muted)">
            <Trans
              t={t}
              i18nKey="size.priceFor"
              context={context}
              values={{ size: selected!.size }}
              components={[<Ltr key="size" />]}
            />
          </p>
          <ProductPrice
            price={selected!.resolvedPrice}
            compareAtPrice={compareAtPrice}
            size="md"
          />
        </div>
      )}
    </div>
  );
}
