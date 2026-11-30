import type { MetadataRoute } from "next";
import { getStorefrontProducts } from "@/lib/storefront/products";
import { localeUrl } from "@/lib/storefront/seo";
import { CATALOG_PATHS, catalogKinds } from "@/lib/storefront/catalogs";
import type { Kind } from "@/lib/catalog/kinds";
import { DEFAULT_LOCALE, LOCALES, LOCALE_TAGS, type Locale } from "@/i18n.config";

// The catalog changes whenever stock does, so the sitemap is rebuilt hourly
// rather than baked at build time.
export const revalidate = 3600;

/**
 * Every page is listed once per locale, each entry carrying the full hreflang
 * set via `alternates.languages`. Google wants the alternates declared on both
 * sides of the pair, so the /ar and /fr rows are mirror images of each other
 * rather than one canonical row.
 */
function withAlternates(path: string, lng: Locale) {
  return {
    url: localeUrl(lng, path),
    alternates: {
      languages: {
        ...Object.fromEntries(
          LOCALES.map((locale) => [LOCALE_TAGS[locale], localeUrl(locale, path)]),
        ),
        "x-default": localeUrl(DEFAULT_LOCALE, path),
      },
    },
  };
}

/** The homepage and the given Catalogs, once per locale. */
function pageEntries(kinds: Kind[]): MetadataRoute.Sitemap {
  return LOCALES.flatMap((lng) => [
    { ...withAlternates("/", lng), changeFrequency: "daily" as const, priority: 1 },
    ...kinds.map((kind) => ({
      ...withAlternates(CATALOG_PATHS[kind], lng),
      changeFrequency: "daily" as const,
      priority: 0.9,
    })),
  ]);
}

/**
 * The homepage, each Catalog that has a Listed product, and every Listed
 * product (`getStorefrontProducts()` returns nothing else). Leaving the sitemap is the whole of what being unlisted does
 * for search engines: an unlisted Product's page is never `noindex`ed and
 * keeps answering (#25).
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  let products: Awaited<ReturnType<typeof getStorefrontProducts>> = [];
  try {
    products = await getStorefrontProducts();
  } catch {
    // A DB blip should degrade the sitemap to the static pages, not 500 it —
    // a failing sitemap.xml is worse for crawling than a short one.
    return pageEntries(["shoes"]);
  }

  return [
    ...pageEntries(catalogKinds(products)),
    ...products.flatMap((product) =>
      LOCALES.map((lng) => ({
        ...withAlternates(
          `/product/${encodeURIComponent(product.shoeId)}`,
          lng,
        ),
        lastModified: new Date(product.newestAt),
        changeFrequency: "weekly" as const,
        priority: 0.8,
      })),
    ),
  ];
}
