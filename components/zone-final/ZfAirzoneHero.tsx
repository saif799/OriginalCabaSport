import { getT } from "@/app/i18n/server";
import { localePath, type Locale } from "@/i18n.config";
import ZfAirzone from "./airzone/ZfAirzone";
import type { Look } from "./review";
import { ZF_SLIDES, type ZfSlide } from "./slides";

/**
 * REVIEW ONLY — /hero-airzone's hero (gradient transition, cut-out shoes
 * between the word and its outline, its arrows, dots and copy row) as the
 * second option of the look switch's Hero row, in the page's type and with
 * the transition the "Airzone transition" row picks, and the BASKET slide's
 * photo, size, tilt and background rows. See airzone/.
 */
export default async function ZfAirzoneHero({
  lng,
  motion,
  bphoto,
  bbg,
}: {
  lng: Locale;
  motion: Look["motion"];
  /** The BASKET slide's photo and background rows, for the first paint. */
  bphoto: Look["bphoto"];
  bbg: Look["bbg"];
}) {
  const { t } = await getT(lng, "home");
  const ctas = Object.fromEntries(
    ZF_SLIDES.map((s) => [s.key, { label: t(`zoneFinal.slides.${s.key}.cta`), href: localePath(lng, s.href) }]),
  ) as Record<ZfSlide["key"], { label: string; href: string }>;
  return (
    <ZfAirzone
      title={t("hero.title")}
      eyebrow="Original Zone"
      ctas={ctas}
      dir={lng === "ar" ? "rtl" : "ltr"}
      prevLabel={t("zoneFinal.carousel.prev")}
      nextLabel={t("zoneFinal.carousel.next")}
      pauseLabel={t("zoneFinal.carousel.pause")}
      playLabel={t("zoneFinal.carousel.play")}
      initialMode={motion}
      initialBasket={{ photo: bphoto, bg: bbg }}
    />
  );
}
