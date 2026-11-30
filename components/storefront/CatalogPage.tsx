import { Suspense } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getStorefrontProducts, modelsOf } from "@/lib/storefront/products";
import ProductsBrowser from "@/components/storefront/ProductsBrowser";
import JsonLd from "@/components/storefront/JsonLd";
import {
  BRAND,
  breadcrumbJsonLd,
  itemListJsonLd,
  localeAlternates,
  socialMeta,
} from "@/lib/storefront/seo";
import { CATALOG_PATHS } from "@/lib/storefront/catalogs";
import { KINDS, type Kind } from "@/lib/catalog/kinds";
import { getT } from "@/app/i18n/server";
import { isLocale } from "@/i18n.config";

/**
 * The server half of the three Catalog routes (ADR-0013): `/products` (Shoes),
 * `/clothes` and `/accessories` differ only in their Kind and their copy.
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

  const { t } = await getT(lng, ["catalog", "common"]);
  // One read for every Kind: this Catalog's Products, and the names search
  // needs to point at matches in the others.
  const listed = await getStorefrontProducts();
  const products = listed.filter((product) => product.kind === kind);
  const otherCatalogs = KINDS.filter((other) => other !== kind).map((other) => ({
    kind: other,
    products: listed
      .filter((product) => product.kind === other)
      .map(({ modelName, color }) => ({ modelName, color })),
  }));
  // Only Models with a Listed Product — from this read, not a second one.
  const models = modelsOf(products);
  const path = CATALOG_PATHS[kind];

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 md:py-8 lg:px-8">
      {/* Visually hidden: the page opens straight on search + filters, but
          keeps one H1 for crawlers and screen readers. */}
      <h1 className="sr-only">
        {kind === "shoes" ? t("catalog:heading") : t(`catalog:byKind.${kind}.heading`)}
      </h1>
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
        <ProductsBrowser
          // A Catalog's filters are its own: moving to another starts afresh.
          key={kind}
          kind={kind}
          initialProducts={products}
          models={models.map((m) => m.modelName)}
          otherCatalogs={otherCatalogs}
        />
      </Suspense>
    </div>
  );
}
