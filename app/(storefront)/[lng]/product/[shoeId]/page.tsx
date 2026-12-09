import { notFound } from "next/navigation";
import Link from "next/link";
import ImageCarousel from "@/components/storefront/ImageCarousel";
import ProductOrderPanel from "@/components/storefront/ProductOrderPanel";
import ViewContentTracker from "@/components/storefront/ViewContentTracker";
import TrustBand from "@/components/storefront/TrustBand";
import ProductFaq from "@/components/storefront/ProductFaq";
import Ltr from "@/components/storefront/Ltr";
import ZfShell from "@/components/zone-final/ZfShell";
import ZfPrice from "@/components/zone-final/ZfPrice";
import { ZfPortalFonts } from "@/components/zone-final/portal";
import { zfFontVariables } from "@/components/zone-final/fonts";
import "@/components/zone-final/zf-product.css";
import { formatDZD } from "@/lib/format";
import { getStorefrontProductDetail } from "@/lib/storefront/products";
import JsonLd from "@/components/storefront/JsonLd";
import { getStorefrontFaqs } from "@/lib/storefront/faq";
import {
  BRAND,
  breadcrumbJsonLd,
  faqJsonLd,
  localeAlternates,
  productJsonLd,
  socialMeta,
} from "@/lib/storefront/seo";
import { CATALOG_PATHS } from "@/lib/storefront/catalogs";
import { getT } from "@/app/i18n/server";
import { isLocale, localePath, type Locale } from "@/i18n.config";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ lng: string; shoeId: string }> };

export async function generateMetadata({ params }: Props) {
  const { lng, shoeId } = await params;
  if (!isLocale(lng)) return {};
  const { t } = await getT(lng, "product");

  const product = await getStorefrontProductDetail(shoeId);
  if (!product) {
    return {
      title: t("notFound"),
      robots: { index: false, follow: true },
    };
  }

  const name = `${product.modelName} — ${product.color}`;
  const path = `/product/${encodeURIComponent(shoeId)}`;
  // Product-level text names the item's own Kind (ADR-0013).
  const description = t("metaDescription", {
    context: product.kind,
    name,
    price: formatDZD(product.price),
    brand: BRAND.name,
  });

  return {
    title: t("metaTitle", { context: product.kind, name }),
    description,
    alternates: localeAlternates(lng, path),
    // The shoe's own photographs, first. socialMeta appends the brand card
    // behind them, so a shared product link is never a bare grey rectangle —
    // whether the variant has no gallery row at all (rare but reachable: a
    // photoless Product is not Listed, but its page still answers, #25) or the scraper
    // cannot decode the webp.
    ...socialMeta({
      lng,
      title: `${name} | ${BRAND.name}`,
      description,
      path,
      images: product.images.slice(0, 4).map((image) => ({
        url: image.url,
        alt: image.altText ?? name,
      })),
    }),
  };
}

/**
 * The authenticity stamp. It rides the image plate's top-start corner (passed
 * into ImageCarousel), not the title block: above the h1 it read as a kicker.
 * On the plate it vouches for the thing in the photograph. An ink label, the
 * look's accent fill (the landing's standards numbers use the same).
 */
function AuthenticBadge({ label }: { label: string }) {
  return <span className="oz-label zf-gal-badge">{label}</span>;
}

/** Some colour names carry a swatch emoji; the card strips it, so does this. */
const shadeOf = (colour: string) =>
  colour.replace(/[\p{Extended_Pictographic}\u{1F170}-\u{1F251}]/gu, "").trim();

export default async function ProductPage({ params }: Props) {
  const { lng, shoeId } = await params;
  if (!isLocale(lng)) notFound();
  const locale: Locale = lng;

  const { t } = await getT(locale, ["product", "common"]);
  const product = await getStorefrontProductDetail(shoeId);
  if (!product) notFound();

  const productName = `${product.modelName} — ${product.color}`;
  const inStock = product.sizes.some((size) => size.quantity > 0);
  const faqs = await getStorefrontFaqs(locale, product.kind);

  // One string, rendered as the visible paragraph below and handed to the
  // Product JSON-LD above — Google wants those to be the same text.
  const prose = t("product:prose", {
    context: product.kind,
    name: productName,
    brand: BRAND.name,
  });
  // The breadcrumb names the Catalog of the Product's Kind — unlisted pages
  // included.
  const catalog = {
    name: t(`common:nav.kinds.${product.kind}`),
    path: CATALOG_PATHS[product.kind],
  };

  const shade = shadeOf(product.color);

  return (
    // The Original Zone frame (header, footer, tokens, the locked look), as
    // the landing page and the Catalogs; StoreChrome keeps the shared
    // StoreNav/StoreFooter off this route. No [data-oz-hero] here, so
    // ZoneHeader goes solid on mount, exactly as on the Catalogs.
    <ZfShell lng={locale}>
      {/* The wilaya list and the commune picker portal onto <body>; this
          hands them the look's font classes (see zone-final/portal.tsx). */}
      <ZfPortalFonts className={zfFontVariables}>
        <div className="zf-wrap zf-pdp">
          {/* Offer + shipping details: the machine-readable half of the 24-48h
              promise the TrustBand states in prose just below. */}
          <JsonLd
            data={productJsonLd({
              lng: locale,
              shoeId: product.shoeId,
              modelName: product.modelName,
              color: product.color,
              kind: product.kind,
              sizeScale: product.sizeScale,
              description: prose,
              price: product.price,
              compareAtPrice: product.compareAtPrice,
              images: product.images.map((image) => image.url),
              inStock,
              sizes: product.sizes.filter((s) => s.quantity > 0).map((s) => s.size),
            })}
          />
          <JsonLd
            data={breadcrumbJsonLd(locale, [
              { name: t("common:nav.home"), path: "/" },
              catalog,
              {
                name: productName,
                path: `/product/${encodeURIComponent(product.shoeId)}`,
              },
            ])}
          />
          <JsonLd data={faqJsonLd(locale, faqs)} />
          {/* Breadcrumb — muted, plain. The separator is a neutral "/" rather
              than ">" so it needs no mirroring in RTL. */}
          <nav aria-label={t("common:nav.breadcrumbLabel")} className="zf-crumbs">
            <Link href={localePath(locale, "/")} className="oz-link">
              {t("common:nav.home")}
            </Link>
            <span aria-hidden="true">/</span>
            <Link href={localePath(locale, catalog.path)} className="oz-link">
              {catalog.name}
            </Link>
            <span aria-hidden="true">/</span>
            {/* Catalog Data: printed verbatim in an LTR isolate. */}
            <span className="zf-crumbs-here" aria-current="page">
              <Ltr>{productName}</Ltr>
            </span>
          </nav>

          {/* No-ops unless the pixel actually loaded, so no env check needed here. */}
          <ViewContentTracker
            shoeId={product.shoeId}
            contentName={productName}
            value={product.price}
          />

          <div className="zf-pdp-grid">
            {/* Name, colour, price: the product card's three lines at page
                scale. Above the gallery on a phone, beside it on a wide screen
                (grid areas, so there is one h1). */}
            <header className="zf-pdp-head">
              <h1 className="zf-pdp-title">
                {/* Catalog Data: Latin, in an LTR isolate in both locales. */}
                <Ltr>{product.modelName}</Ltr>
                <span className="sr-only"> — </span>
                {/* <bdi>, not dir="auto" on the block: the name keeps its own
                    direction while the line still aligns to the page's start. */}
                <span className="zf-pdp-colour">
                  <bdi>{shade || product.color}</bdi>
                </span>
              </h1>
              <ZfPrice price={product.price} compareAtPrice={product.compareAtPrice} />
            </header>

            <div className="zf-pdp-media">
              <ImageCarousel
                images={product.images}
                productName={productName}
                kind={product.kind}
                stamp={<AuthenticBadge label={t("product:authenticBadge")} />}
              />
            </div>

            <div className="zf-pdp-info">
              <ProductOrderPanel
                shoeId={product.shoeId}
                modelName={product.modelName}
                color={product.color}
                sizeScale={product.sizeScale}
                sizes={product.sizes}
                price={product.price}
                compareAtPrice={product.compareAtPrice}
              />
              <TrustBand lng={locale} />
              <ProductFaq lng={locale} kind={product.kind} />
              {/* The only prose on the page that describes the product itself.
                  Without it a crawler sees a name, a price and a size picker —
                  nothing that matches an "authentic <model> in Algeria" query.
                  It closes the column, after the FAQ, so it stays in the document
                  without interrupting the order → reassurance sequence. */}
              <p className="zf-pdp-prose">{prose}</p>
            </div>
          </div>
        </div>
      </ZfPortalFonts>
    </ZfShell>
  );
}
