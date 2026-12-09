import { Suspense } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getStorefrontProducts, modelsOf } from "@/lib/storefront/products";
import Link from "next/link";
import ZfShell from "@/components/zone-final/ZfShell";
import ZfCatalog from "@/components/zone-final/ZfCatalog";
import JsonLd from "@/components/storefront/JsonLd";
import {
  BRAND,
  breadcrumbJsonLd,
  itemListJsonLd,
  localeAlternates,
  socialMeta,
} from "@/lib/storefront/seo";
import { CATALOG_PATHS, catalogKinds } from "@/lib/storefront/catalogs";
import { KINDS, type Kind } from "@/lib/catalog/kinds";
import { getT } from "@/app/i18n/server";
import { isLocale, localePath } from "@/i18n.config";

/**
 * The server half of the three Catalog routes (ADR-0013): `/products` (Shoes),
 * `/clothes` and `/accessories` differ only in their Kind and their copy. The
 * page itself is the Original Zone catalog (ZfCatalog) in its ZfShell frame.
 */
export async function catalogMetadata(lng: string, kind: Kind): Promise<Metadata> {
  if (!isLocale(lng)) return {};
  const { t } = await getT(lng, ["catalog", "home"]);
  const path = CATALOG_PATHS[kind];
  const values = { brand: BRAND.name };

  // The Shoes Catalog keeps the site's shoes-led copy, including a share
  // description borrowed from the homepage.
  const copy =
    kind === "shoes"
      ? {
          title: t("catalog:metaTitle"),
          description: t("catalog:metaDescription", values),
          ogTitle: t("catalog:ogTitle", values),
          ogDescription: t("home:metaDescription", values),
        }
      : {
          title: t(`catalog:byKind.${kind}.metaTitle`),
          description: t(`catalog:byKind.${kind}.metaDescription`, values),
          ogTitle: t(`catalog:byKind.${kind}.ogTitle`, values),
          ogDescription: t(`catalog:byKind.${kind}.metaDescription`, values),
        };

  return {
    title: copy.title,
    description: copy.description,
    alternates: localeAlternates(lng, path),
    ...socialMeta({ lng, title: copy.ogTitle, description: copy.ogDescription, path }),
  };
}

export default async function CatalogPage({ lng, kind }: { lng: string; kind: Kind }) {
  if (!isLocale(lng)) notFound();

  const { t } = await getT(lng, ["common", "home"]);
  // One read for every Kind: this Catalog's Products, and the names search
  // needs to point at matches in the others.
  const listed = await getStorefrontProducts();
  const products = listed.filter((product) => product.kind === kind);
  const otherKinds = KINDS.filter((other) => other !== kind).map((other) => ({
    kind: other,
    products: listed
      .filter((product) => product.kind === other)
      .map(({ modelName, color }) => ({ modelName, color })),
  }));
  // Only Models with a Listed Product — from this read, not a second one.
  const models = modelsOf(products);
  const path = CATALOG_PATHS[kind];
  const kinds = catalogKinds(listed);

  return (
    <ZfShell lng={lng}>
      <div className="zf-wrap zf-cat-page">
        <div className="zf-cat-head">
          <h1 className="oz-heading zf-h1">{t(`home:zone.nav.${kind}`)}</h1>
          {kinds.length > 1 && (
            <nav aria-label={t("home:zone.nav.label")} className="zf-kinds">
              {kinds.map((k) => (
                <Link
                  key={k}
                  href={localePath(lng, CATALOG_PATHS[k])}
                  className="zf-chip"
                  aria-current={k === kind ? "page" : undefined}
                >
                  {t(`home:zone.nav.${k}`)}
                </Link>
              ))}
            </nav>
          )}
        </div>

        <JsonLd
          data={breadcrumbJsonLd(lng, [
            { name: t("common:nav.home"), path: "/" },
            { name: t(`common:nav.kinds.${kind}`), path },
          ])}
        />
        {/* The product grid is client-rendered; this mirrors it for crawlers. */}
        <JsonLd
          data={itemListJsonLd(
            lng,
            products.slice(0, 100).map((product) => ({
              name: `${product.modelName} — ${product.color}`,
              path: `/product/${encodeURIComponent(product.shoeId)}`,
              image: product.primaryImageUrl,
            })),
          )}
        />
        <Suspense>
          <ZfCatalog
            // A Catalog's filters are its own: moving to another starts afresh.
            key={kind}
            kind={kind}
            products={products}
            models={models.map((m) => m.modelName)}
            otherKinds={otherKinds}
          />
        </Suspense>
      </div>
    </ZfShell>
  );
}
