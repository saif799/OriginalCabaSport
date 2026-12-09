import { notFound } from "next/navigation";
import { getT } from "@/app/i18n/server";
import { isLocale } from "@/i18n.config";
import { getZoneAltData } from "@/lib/storefront/zoneAlt";
import ZoneHeader from "@/components/zone/ZoneHeader";
import ZfAirzoneHero from "@/components/zone-final/ZfAirzoneHero";
import ZfCategories from "@/components/zone-final/ZfCategories";
import ZfGrid from "@/components/zone-final/ZfGrid";
import ZfStandards from "@/components/zone-final/ZfStandards";
import ZfFooter from "@/components/zone-final/ZfFooter";
import { DEFAULT_LOOK as look, lookAttributes } from "@/components/zone-final/review";
import { zfFontVariables } from "@/components/zone-final/fonts";
import "@/components/zone-final/zone-final.css";

export const dynamic = "force-dynamic";


type Props = {
  params: Promise<{ lng: string }>;
};

export async function generateMetadata({ params }: Props) {
  const { lng } = await params;
  if (!isLocale(lng)) return {};
  const { t } = await getT(lng, "home");
  return {
    title: { absolute: t("zoneFinal.metaTitle") },
    description: t("zone.metaDescription"),
    // An experiment: the indexable pages are the real storefront routes.
    robots: { index: false, follow: false },
  };
}

/**
 * Original Zone, the combined landing page: /home's chrome and hero (as four
 * category slides), categories, the newest Listed Products with their sizes,
 * a one-row standards strip and /zone-alt-d's footer. Compact like
 * /zone-alt-c. Everything hangs off [data-oz] (so /home's components and
 * tokens apply) and [data-zf] (this page's layout and the review looks).
 */
export default async function ZoneFinalPage({ params }: Props) {
  const { lng } = await params;
  if (!isLocale(lng)) notFound();


  const [{ t }, data] = await Promise.all([getT(lng, "home"), getZoneAltData(8)]);

  return (
    <div data-oz="" data-zf="" {...lookAttributes(look)} suppressHydrationWarning className={zfFontVariables}>
      <ZoneHeader
        homePath="/zone-final"
        searchPath="/products-final"
        links={[
          { href: "#new", label: t("zone.nav.newArrivals") },
          { href: "/products-final", label: t("zone.nav.shoes") },
          { href: "/products-final?kind=clothes", label: t("zone.nav.clothes") },
          { href: "/products-final?kind=accessories", label: t("zone.nav.accessories") },
        ]}
      />
      <div data-oz-hero="" className="zf-hero-slot">
        <ZfAirzoneHero lng={lng} motion={look.motion} bphoto={look.bphoto} bbg={look.bbg} />
      </div>
      <ZfCategories lng={lng} />
      <ZfGrid lng={lng} items={data.wall} />
      <ZfStandards lng={lng} />
      <ZfFooter lng={lng} />
    </div>
  );
}
