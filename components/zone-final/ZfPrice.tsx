"use client";

import { formatDZD } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useT } from "@/app/i18n/client";
import Ltr from "@/components/storefront/Ltr";

/**
 * The product page's price, written the way ZfCard writes it (.zf-card-price's
 * rules at page scale): the price in ink, or on a sale in --oz-sale beside the
 * struck old one, then the saving as a percentage. The spoken form spells the
 * currency out ("Prix : 12 000 DA"); "12 000 DA" alone reads as a bare number.
 */
export default function ZfPrice({
  price,
  compareAtPrice,
  small = false,
  className,
}: {
  price: number;
  compareAtPrice: number | null;
  small?: boolean;
  className?: string;
}) {
  const { t } = useT("product");
  const onSale = compareAtPrice != null && compareAtPrice > price;
  const discountPct = onSale ? Math.round(((compareAtPrice - price) / compareAtPrice) * 100) : 0;

  return (
    <div className={cn("zf-pdp-price", small && "zf-pdp-price-sm", className)}>
      <span className="sr-only">{t("price.current", { price: formatDZD(price) })}</span>
      {/* Prices stay an LTR run, or "DA" can land at the wrong end in Arabic. */}
      <Ltr className={onSale ? "zf-sale" : undefined}>
        <span aria-hidden>{formatDZD(price)}</span>
      </Ltr>
      {onSale && (
        <>
          <span className="zf-was">
            <span className="sr-only">{t("price.compareAt", { price: formatDZD(compareAtPrice) })}</span>
            <Ltr>
              <s aria-hidden>{formatDZD(compareAtPrice)}</s>
            </Ltr>
          </span>
          {discountPct > 0 && (
            <span className="zf-pdp-off" aria-hidden>
              <Ltr>−{discountPct}%</Ltr>
            </span>
          )}
        </>
      )}
    </div>
  );
}
