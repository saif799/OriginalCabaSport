import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getT } from "@/app/i18n/server";
import { isLocale, localePath } from "@/i18n.config";
import { getStorefrontProducts, modelsOf, type StorefrontProduct } from "@/lib/storefront/products";
import { catalogKinds } from "@/lib/storefront/catalogs";
import { KINDS, type Kind } from "@/lib/catalog/kinds";
import ZoneHeader from "@/components/zone/ZoneHeader";
import ZfFooter from "@/components/zone-final/ZfFooter";
import ZfCatalog from "@/components/zone-final/ZfCatalog";
import { DEFAULT_LOOK as look, lookAttributes } from "@/components/zone-final/review";
import { zfFontVariables } from "@/components/zone-final/fonts";
import "@/components/zone-final/zone-final.css";

export const dynamic = "force-dynamic";


const PATH = "/products-final";

type Props = {
  params: Promise<{ lng: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function readKind(v: string | string[] | undefined): Kind {
  const raw = Array.isArray(v) ? v[0] : v;
  return (KINDS as readonly string[]).includes(raw ?? "") ? (raw as Kind) : "shoes";
}

export async function generateMetadata({ params, searchParams }: Props) {
  const { lng } = await params;
  if (!isLocale(lng)) return {};
  const kind = readKind((await searchParams).kind);
  const { t } = await getT(lng, "catalog");
  return {
    title: kind === "shoes" ? t("metaTitle") : t(`byKind.${kind}.metaTitle`),
    // An experiment: the indexable catalogs are /products, /clothes, /accessories.
    robots: { index: false, follow: false },
  };
}

/**
 * The catalog in the /zone-final world: same chrome, card, tokens and review, with the live Catalog's search, sizes, filters and sort. One route
 * for all three Kinds (?kind=clothes|accessories, Shoes by default) so the
 * landing's category links stay inside the experiment.
 */
export default async function ProductsFinalPage({ params, searchParams }: Props) {
  const { lng } = await params;
  if (!isLocale(lng)) notFound();

  const sp = await searchParams;
  const kind = readKind(sp.kind);

  const [{ t }, listed] = await Promise.all([
    getT(lng, ["home", "catalog"]),
    getStorefrontProducts().catch((): StorefrontProduct[] => []),
  ]);
  const products = listed.filter((p) => p.kind === kind);
  const otherKinds = KINDS.filter((k) => k !== kind).map((k) => ({
    kind: k,
    products: listed.filter((p) => p.kind === k).map(({ modelName, color }) => ({ modelName, color })),
  }));
  const kinds = catalogKinds(listed);
  const kindHref = (k: Kind) => (k === "shoes" ? PATH : `${PATH}?kind=${k}`);
  const kindLabel = (k: Kind) => t(`home:zone.nav.${k}`);

  return (
    <div data-oz="" data-zf="" {...lookAttributes(look)} suppressHydrationWarning className={zfFontVariables}>
      <ZoneHeader
        homePath="/zone-final"
        // A GET form drops its action's own query, so search lands on Shoes;
        // the "N results in …" line links on to the other Kinds.
        searchPath={PATH}
        links={[
          { href: "/zone-final#new", label: t("home:zone.nav.newArrivals") },
          ...KINDS.map((k) => ({ href: kindHref(k), label: kindLabel(k) })),
        ]}
      />

      <div className="zf-wrap zf-cat-page">
        <div className="zf-cat-head">
          <h1 className="oz-heading zf-h1">{kindLabel(kind)}</h1>
          {kinds.length > 1 && (
            <nav aria-label={t("home:zone.nav.label")} className="zf-kinds">
              {kinds.map((k) => (
                <Link
                  key={k}
                  href={localePath(lng, kindHref(k))}
                  className="zf-chip"
                  aria-current={k === kind ? "page" : undefined}
                >
                  {kindLabel(k)}
                </Link>
              ))}
            </nav>
          )}
        </div>

        <Suspense>
          <ZfCatalog
            key={kind}
            kind={kind}
            products={products}
            models={modelsOf(products).map((m) => m.modelName)}
            otherKinds={otherKinds}
            basePath={PATH}
          />
        </Suspense>
      </div>

      <ZfFooter lng={lng} />
    </div>
  );
}
