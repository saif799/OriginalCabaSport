import { Wallet, Truck } from "lucide-react";
import { getT } from "@/app/i18n/server";
import type { Locale } from "@/i18n.config";

/**
 * Two facts under the order form, as a hairline-ruled pair (the landing's
 * standards strip, at the order column's width). Styles: `.zf-pdp-trust` in
 * components/zone-final/zf-product.css.
 */
export default async function TrustBand({ lng }: { lng: Locale }) {
  const { t } = await getT(lng, "common");

  // No authenticity line here: the product page already says it on the image
  // stamp, in the FAQ and in the closing prose. A fourth assertion is shouting
  // (PRODUCT.md: authenticity is shown, not shouted), and it named shoes on
  // clothes and accessories pages too.
  const items = [
    { icon: Wallet, label: t("trust.cod") },
    { icon: Truck, label: t("trust.delivery") },
  ];

  return (
    <ul className="zf-pdp-trust">
      {items.map(({ icon: Icon, label }) => (
        <li key={label}>
          <Icon className="size-5" strokeWidth={1.5} aria-hidden />
          <span>{label}</span>
        </li>
      ))}
    </ul>
  );
}
