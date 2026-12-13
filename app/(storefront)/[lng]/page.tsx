import { notFound } from "next/navigation";
import { getT } from "@/app/i18n/server";
import { isLocale } from "@/i18n.config";
import { BRAND, localeAlternates, socialMeta } from "@/lib/storefront/seo";
import { getZoneAltData } from "@/lib/storefront/zoneAlt";
import ZfShell from "@/components/zone-final/ZfShell";
import ZfAirzoneHero from "@/components/zone-final/ZfAirzoneHero";
import ZfCategories from "@/components/zone-final/ZfCategories";
import ZfGrid from "@/components/zone-final/ZfGrid";
import ZfStandards from "@/components/zone-final/ZfStandards";
import ZfSlideIn from "@/components/zone-final/ZfSlideIn";
import { DEFAULT_LOOK as look } from "@/components/zone-final/review";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ lng: string }> };

export async function generateMetadata({ params }: Props) {
  const { lng } = await params;
  if (!isLocale(lng)) return {};
  const { t } = await getT(lng, "home");

  return {
    // Absolute: the homepage title should not be suffixed with the brand twice.
    title: { absolute: t("metaTitle", { brand: BRAND.name }) },
    description: t("metaDescription", { brand: BRAND.name }),
    alternates: localeAlternates(lng, "/"),
    ...socialMeta({
      lng,
      title: t("ogTitle", { brand: BRAND.name }),
      description: t("metaDescription", { brand: BRAND.name }),
      path: "/",
    }),
  };
}

/**
 * Original Zone, the landing page: the Airzone hero, the categories, the
 * newest Listed Products with their sizes, a one-row standards strip and the
 * footer. The look (colour, shape, type) is fixed in zone-final/review.ts.
 *
 * It replaced the Collections-grid homepage (ADR-0006) and its FAQ section:
 * the Collections CMS and /collection/<slug> pages still exist but are no
 * longer linked from here, and the FAQ JSON-LD went with the visible FAQ.
 */
export default async function StorefrontPage({ params }: Props) {
  const { lng } = await params;
  if (!isLocale(lng)) notFound();

  const data = await getZoneAltData(8);

  return (
    <ZfShell lng={lng}>
      <div data-oz-hero="" className="zf-hero-slot">
        <ZfAirzoneHero lng={lng} motion={look.motion} bphoto={look.bphoto} bbg={look.bbg} />
      </div>
      <ZfCategories lng={lng} />
      <ZfGrid lng={lng} items={data.wall} />
      <ZfStandards lng={lng} />
      <ZfSlideIn />
    </ZfShell>
  );
}
