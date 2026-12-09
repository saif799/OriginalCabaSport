/**
 * The /zone-final hero slides and category photographs — PLACEHOLDERS.
 *
 * This is the one file to edit when the real photographs exist: change a
 * slide's `wide` (shown from 768px up) and `tall` (phones) and nothing else
 * needs to move. A `src` can be:
 *   - an Unsplash URL (images.unsplash.com/photo-…): resized by Unsplash's own
 *     CDN, so it never costs a Vercel image transformation;
 *   - a /public path or an R2 URL: served as-is, so give `srcSet` yourself
 *     when there are several widths (see the basketball slide).
 *
 * The stand-ins are the shop's existing hero photograph and the free-licence
 * Unsplash frames /home already uses (Unsplash License, no attribution
 * required).
 *
 * `headline` is a fixed English wordmark in both locales, like /home's: it is
 * set in the Latin display face, which has no Arabic. The translated sentence
 * and CTA come from `zoneFinal.slides.<key>` in app/i18n/locales/{fr,ar}/home.json.
 */

export type SlideKey = "basketball" | "sneakers" | "clothes" | "accessories";

export type SlidePhoto = {
  src: string;
  /** Optional explicit srcset; built automatically for Unsplash URLs. */
  srcSet?: string;
  /** CSS object-position, so a crop never cuts the subject out. */
  focus?: string;
};

export type ZfSlide = {
  key: SlideKey;
  /** Two short lines, uppercase display type. */
  headline: readonly [string, string];
  /** Locale-free path the CTA (and the category tile) opens. */
  href: string;
  wide: SlidePhoto;
  tall: SlidePhoto;
};

const unsplash = (id: string, focus?: string): SlidePhoto => ({
  src: `https://images.unsplash.com/${id}`,
  focus,
});

export const ZF_SLIDES: readonly ZfSlide[] = [
  {
    key: "basketball",
    headline: ["Basketball.", "Own the court."],
    // The catalog has no basketball/sneaker split yet: both open the shoes
    // catalog. Points at the /products-final experiment while it is reviewed.
    href: "/products-final",
    wide: {
      src: "/hero/hero-desktop-1920.webp",
      srcSet:
        "/hero/hero-desktop-1280.webp 1280w, /hero/hero-desktop-1920.webp 1920w, /hero/hero-desktop-2560.webp 2560w",
      focus: "60% 45%",
    },
    tall: {
      src: "/hero/hero-mobile-828.webp",
      srcSet: "/hero/hero-mobile-640.webp 640w, /hero/hero-mobile-828.webp 828w, /hero/hero-mobile-1200.webp 1200w",
      focus: "50% 40%",
    },
  },
  {
    key: "sneakers",
    headline: ["Sneakers.", "Every day."],
    href: "/products-final",
    wide: unsplash("photo-1580906853305-5702e648164e", "50% 60%"),
    tall: unsplash("photo-1580906853305-5702e648164e", "58% 60%"),
  },
  {
    key: "clothes",
    headline: ["Clothes.", "Built to move."],
    href: "/products-final?kind=clothes",
    wide: unsplash("photo-1769971435874-a8a91d2516fb", "62% 40%"),
    tall: unsplash("photo-1762491116815-7ae20aaafa2e", "50% 30%"),
  },
  {
    key: "accessories",
    headline: ["Accessories.", "Finish the fit."],
    href: "/products-final?kind=accessories",
    wide: unsplash("photo-1729281852474-748f2c1af388", "50% 45%"),
    tall: unsplash("photo-1729281852474-748f2c1af388", "50% 50%"),
  },
];

const isUnsplash = (src: string) => src.startsWith("https://images.unsplash.com/");

/** The single URL to fall back on (and to preload). */
export function photoSrc(photo: SlidePhoto, width: number): string {
  return isUnsplash(photo.src) ? `${photo.src}?auto=format&fit=max&w=${width}&q=72` : photo.src;
}

export function photoSrcSet(photo: SlidePhoto, widths: number[]): string | undefined {
  if (photo.srcSet) return photo.srcSet;
  if (!isUnsplash(photo.src)) return undefined;
  return widths.map((w) => `${photoSrc(photo, w)} ${w}w`).join(", ");
}
