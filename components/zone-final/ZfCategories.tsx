import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { getT } from "@/app/i18n/server";
import { localePath, type Locale } from "@/i18n.config";
import { ZF_SLIDES, photoSrc, photoSrcSet } from "./slides";

/**
 * The four categories the hero slides through, as doors into the catalogs.
 * Both tile styles are drawn and CSS shows the one [data-zf-tiles] picks
 * (review switch); a hidden tile's lazy photo is never fetched. Once a style
 * is chosen, delete the other list.
 */
export default async function ZfCategories({ lng }: { lng: Locale }) {
  const { t } = await getT(lng, "home");
  const tiles = ZF_SLIDES.map((s) => ({
    key: s.key,
    name: t(`zoneFinal.slides.${s.key}.name`),
    href: localePath(lng, s.href),
    photo: s.tall,
  }));

  return (
    <section aria-labelledby="zf-cats" className="zf-sec">
      <div className="zf-wrap">
        <h2 id="zf-cats" className="oz-heading zf-h2">
          <span className="zf-mask">
            <span>{t("zoneFinal.categories.heading")}</span>
          </span>
        </h2>

        <ul className="zf-cats zf-cats-photo zf-reveal">
          {tiles.map((c) => (
            <li key={c.key}>
              <Link href={c.href} className="zf-cat group">
                <span className="zf-cat-img">
                  <img
                    src={photoSrc(c.photo, 720)}
                    srcSet={photoSrcSet(c.photo, [400, 640, 900])}
                    sizes="(min-width: 900px) 24vw, 50vw"
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="oz-zoom"
                    style={{ objectPosition: c.photo.focus ?? "50% 50%" }}
                  />
                </span>
                <span className="zf-cat-name oz-heading">
                  {c.name}
                  <ArrowRight className="zf-arrow size-4" strokeWidth={1.75} aria-hidden />
                </span>
              </Link>
            </li>
          ))}
        </ul>

        <ul className="zf-cats zf-cats-text">
          {tiles.map((c) => (
            <li key={c.key}>
              <Link href={c.href} className="zf-tile group">
                <span className="oz-heading">{c.name}</span>
                <ArrowRight className="zf-arrow size-5" strokeWidth={1.75} aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
