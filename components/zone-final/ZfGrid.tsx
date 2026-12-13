import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { getT } from "@/app/i18n/server";
import { localePath, type Locale } from "@/i18n.config";
import type { WallItem } from "@/lib/storefront/zoneAlt";
import ZfCard from "./ZfCard";

const SIZES = "(min-width: 900px) 25vw, 50vw";

/** "New in": the newest Listed Products, one colour per Model, as ZfCards. */
export default async function ZfGrid({ lng, items }: { lng: Locale; items: WallItem[] }) {
  const { t } = await getT(lng, "home");
  if (items.length === 0) return null;

  const labels = {
    was: t("zone.featured.was"),
    sizes: t("zoneFinal.card.sizes"),
    oneSize: t("zoneFinal.card.oneSize"),
    more: (count: number) => t("zoneFinal.card.more", { count }),
  };

  return (
    <section id="new" aria-labelledby="zf-new" className="zf-sec scroll-mt-20">
      <div className="zf-wrap">
        <div className="zf-head">
          <h2 id="zf-new" className="oz-heading zf-h2">
            <span className="zf-mask">
              <span>{t("zone.featured.heading")}</span>
            </span>
          </h2>
          <Link href={localePath(lng, "/products")} className="group oz-label zf-more">
            <span className="oz-link">{t("zone.featured.viewAll")}</span>
            <ArrowRight className="zf-arrow size-4" strokeWidth={1.75} aria-hidden />
          </Link>
        </div>

        <ul className="zf-grid zf-reveal">
          {items.map((it, i) => {
            const p = it.product;
            return (
              <li key={p.shoeId}>
                <ZfCard
                  href={localePath(lng, `/product/${encodeURIComponent(p.shoeId)}`)}
                  imageUrl={p.primaryImageUrl}
                  imageAlt={p.primaryImageAlt ?? p.modelName}
                  hoverImageUrl={it.hoverImageUrl}
                  name={p.modelName}
                  colour={p.color}
                  price={p.minPrice || p.price}
                  compareAtPrice={p.compareAtPrice}
                  sizes={it.sizes}
                  oneSize={p.sizeScale === "one-size"}
                  priority={i < 2}
                  imageSizes={SIZES}
                  labels={labels}
                />
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
