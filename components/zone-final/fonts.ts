import localFont from "next/font/local";
import { Cairo } from "next/font/google";

/**
 * The two faces the locked look draws with, on the page root of /zone-final
 * and the catalogs: Archivo (Display and Body, preloaded) and Cairo for
 * Arabic copy (arabic subset only; Latin inside Arabic copy stays on Plex).
 * Cairo is preload:false, so /fr never fetches it. next/font serves it from
 * this site at build time; nothing loads from Google at runtime.
 *
 * The other 15 faces of the look switch live on `zone-final-look-switch`.
 */

/** Same file, axes and reasoning as /home's (see its page.tsx). */
const archivo = localFont({
  src: "../../public/fonts/archivo-latin-wdth-wght.woff2",
  weight: "100 900",
  style: "normal",
  variable: "--font-archivo",
  display: "swap",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
  // No generated "archivo Fallback": it is local Arial, which has Arabic
  // letters, so on /ar it caught Arabic in display text before Cairo could.
  adjustFontFallback: false,
});

const cairo = Cairo({
  subsets: ["arabic"],
  variable: "--font-zf-cairo",
  display: "swap",
  preload: false,
});

/** Class names putting each face's CSS variable on the page root. */
export const zfFontVariables = [archivo, cairo].map((f) => f.variable).join(" ");
