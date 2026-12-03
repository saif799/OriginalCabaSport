import type { Metadata } from "next";
import { DM_Mono, Anton } from "next/font/google";
import localFont from "next/font/local";
import { Analytics } from "@vercel/analytics/next";
import { dir } from "i18next";
// @ts-ignore - Next.js global stylesheet side-effect import is resolved at build time
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { BRAND, SEO_KEYWORDS, SITE_URL, ogImages } from "@/lib/storefront/seo";
import { LOCALE_TAGS } from "@/i18n.config";
import { getRequestLocale, isStorefrontRequest } from "@/app/i18n/server";

// The one typeface for both apps, per the storefront design system —
// monospace everywhere. /admin used to fall through to the `--font-sans`
// token (Geist, which was never actually loaded); globals.css now points that
// token at this variable too, so the dashboard matches the store.
// Weights 400/500 only: 300 was dropped when the body floor moved up to 400
// (see --sf-weight-body in globals.css), so shipping it would be dead payload.
const dmMono = DM_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-dm-mono",
});

// DM Mono has no Arabic glyphs, so the Arabic storefront needs its own face.
// It is declared as a CSS variable on <html> — not as an inline style on a
// wrapper — because Radix portals, sonner toasts and Select content all mount
// on <body>, outside any storefront subtree. Anything scoped lower would leave
// them rendering Arabic text in a font that cannot draw it. globals.css maps
// the --sf-font tokens onto it under html[lang="ar"].
//
// The face is IBM Plex Sans Arabic: drawn as the Arabic companion to IBM Plex
// Mono, so it sits beside DM Mono's engineered, monospace voice far better
// than Cairo's rounded display shapes did, and its 500–700 cuts stay sturdy
// at 14px on white where Cairo read thin.
//
// That reasoning is about CSS *scoping*, and it never required shipping the
// files to Latin visitors: `preload: false` (issue #20) keeps the @font-face
// declaration everywhere but drops the unconditional <link rel="preload">, so
// a locale that never resolves a --sf-font token onto it fetches none of its
// glyph files. /ar still fetches them, on use.
//
// Two families, not one with several src entries: next/font/local cannot give
// a src its own unicode-range, and several same-weight faces in one family
// without one means the browser only ever uses the last — which is how the
// old Cairo setup never actually drew Arabic from its Arabic file. Split into
// families, the --sf-font chain picks per glyph: Arabic from the first, Latin
// letters and digits (prices, sizes) from the second.
// Bundled locally via next/font/local so Vercel builds do not depend on
// external Google Fonts network fetches.
const plexArabic = localFont({
  src: [
    { path: "../public/fonts/plex-arabic-arabic-400.woff2", weight: "400", style: "normal" },
    { path: "../public/fonts/plex-arabic-arabic-500.woff2", weight: "500", style: "normal" },
    { path: "../public/fonts/plex-arabic-arabic-600.woff2", weight: "600", style: "normal" },
    { path: "../public/fonts/plex-arabic-arabic-700.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-plex-arabic",
  preload: false,
  // next/font would otherwise slot a metric-adjusted Arial right after this
  // family — and since Arial has Latin glyphs, prices and sizes would draw in
  // it and never reach plexArabicLatin below.
  adjustFontFallback: false,
});
const plexArabicLatin = localFont({
  src: [
    { path: "../public/fonts/plex-arabic-latin-400.woff2", weight: "400", style: "normal" },
    { path: "../public/fonts/plex-arabic-latin-500.woff2", weight: "500", style: "normal" },
    { path: "../public/fonts/plex-arabic-latin-600.woff2", weight: "600", style: "normal" },
    { path: "../public/fonts/plex-arabic-latin-700.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-plex-arabic-latin",
  preload: false,
  adjustFontFallback: false,
});

// The one exception to "one typeface": the hero headline. DM Mono cannot carry
// a poster-scale line — a monospace has no condensed cut, so at 100px+ it eats
// the whole viewport and still reads thin. Anton is the display face and is
// used in exactly one place (components/storefront/Hero.tsx); it ships a single
// weight (400, already ultra-bold) and Latin only, which is why the headline it
// draws is a fixed English wordmark rather than translated copy.
const anton = Anton({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-anton",
  display: "swap",
});

// Storefront-wide defaults. Every storefront page overrides `title` through
// the template below; /admin overrides `robots` in its own layout so the
// dashboard never gets indexed.
//
// The copy here is French because this file sits above the [lng] segment and
// also covers /admin, so it has no locale to read. It is a fallback that no
// storefront page actually renders: every one of them overrides `title`,
// `description` and `openGraph` in its own locale-aware generateMetadata.
// Per-page canonicals and hreflang are emitted there too; there is deliberately
// no `alternates` default here, since a root-level canonical would point every
// localised page at "/".
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${BRAND.name} — ${BRAND.tagline}`,
    template: `%s | ${BRAND.name}`,
  },
  description: BRAND.descriptionFr,
  keywords: SEO_KEYWORDS,
  applicationName: BRAND.name,
  authors: [{ name: BRAND.name }],
  creator: BRAND.name,
  publisher: BRAND.name,
  category: "shopping",
  openGraph: {
    type: "website",
    siteName: BRAND.name,
    locale: BRAND.locale,
    url: SITE_URL,
    title: `${BRAND.name} — ${BRAND.tagline}`,
    description: BRAND.descriptionFr,
    // The French card, to match the French copy above. Each storefront page
    // overrides it with its own locale's; this is what /admin and any route
    // that forgets to would otherwise share as nothing at all.
    images: ogImages("fr"),
  },
  twitter: {
    card: "summary_large_image",
    title: `${BRAND.name} — ${BRAND.tagline}`,
    description: BRAND.descriptionFr,
    images: ogImages("fr").map((image) => image.url),
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  formatDetection: { telephone: true, address: false, email: false },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // proxy.ts tags every storefront request with its locale; /admin is untagged
  // and stays English and LTR.
  const isStorefront = await isStorefrontRequest();
  const locale = await getRequestLocale();

  // fr-DZ / ar-DZ, not bare fr/ar: the region subtag is a ranking signal for
  // an Algerian storefront and costs nothing.
  const lang = isStorefront ? LOCALE_TAGS[locale] : "en";

  return (
    <html
      lang={lang}
      dir={isStorefront ? dir(locale) : "ltr"}
      // Which of the two apps is rendering. globals.css hangs the /admin-only
      // type rules off this; the storefront keeps using [data-storefront],
      // which its own subtree already sets.
      data-app={isStorefront ? "storefront" : "admin"}
      // Unconditional: /admin resolves --font-sans through --font-dm-mono, so
      // the variables have to exist on <html> for untagged requests too.
      className={`${dmMono.variable} ${plexArabic.variable} ${plexArabicLatin.variable} ${anton.variable}`}
    >
      <body className={`font-sans antialiased`}>
        {children}
        <Analytics />
        <Toaster />
      </body>
    </html>
  );
}
