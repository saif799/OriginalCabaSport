/**
 * The locked look of the landing page and the catalogs: DEFAULT_LOOK is the one
 * the owner picked. Every value hangs off a [data-zf-*] attribute on the page
 * root (see lookAttributes), which zone-final.css and airzone/ key on.
 *
 * LOOK_OPTIONS is kept as the vocabulary of values those attributes can take
 * (the `Look` type is derived from it). The interactive switch that picked
 * this look, with every unchosen option's fonts, lives on the
 * `zone-final-look-switch` branch.
 */
export const LOOK_OPTIONS = {
  scheme: [
    ["home", "Home"],
    ["alt", "Zone-alt"],
    ["tech", "Zone-03 orange"],
  ],
  shape: [
    ["soft", "Soft"],
    ["boxy", "Boxy"],
  ],
  outline: [
    ["none", "None"],
    ["hairline", "Hairline"],
    ["ruled", "Ruled"],
  ],
  type: [
    ["archivo", "Archivo condensed"],
    ["barlow", "Barlow Condensed"],
    ["anton", "Anton"],
    ["bebas", "Bebas Neue"],
    ["oswald", "Oswald"],
    ["bigshoulders", "Big Shoulders"],
    ["saira", "Saira Extra Condensed"],
  ],
  ui: [
    ["archivo", "Archivo"],
    ["inter", "Inter"],
    ["dmsans", "DM Sans"],
    ["barlow", "Barlow"],
  ],
  // Arabic copy only (/ar): headings, body and any Arabic in display text.
  arfont: [
    ["plex", "IBM Plex Sans Arabic"],
    ["cairo", "Cairo"],
    ["tajawal", "Tajawal"],
    ["almarai", "Almarai"],
    ["kufi", "Noto Kufi Arabic"],
    ["readex", "Readex Pro"],
    ["changa", "Changa"],
    ["messiri", "El Messiri"],
    ["alexandria", "Alexandria"],
  ],
  density: [
    ["compact", "Compact"],
    ["airy", "Airy"],
  ],
  tiles: [
    ["photo", "Photo tiles"],
    ["text", "Outlined text tiles"],
  ],
  colour: [
    ["hide", "Hide"],
    ["show", "Show"],
  ],
  hero: [
    ["photo", "Photo slides"],
    ["airzone", "Airzone"],
  ],
  motion: [
    ["glitch", "Glitch"],
    ["liquid", "Liquid"],
    ["bloom", "Bloom"],
  ],
  size: [
    ["s", "Small"],
    ["m", "Medium"],
    ["l", "Large (was)"],
  ],
  weight: [
    ["800", "Heavy"],
    ["700", "Bold"],
    ["600", "Semibold"],
  ],
  // The Airzone hero's BASKET slide only (airzone/slides.ts BASKET_VARIANTS / BASKET_BGS).
  bphoto: [
    ["tilt", "Photo 1 (rotated)"],
    ["hang", "Photo 2 (hanging)"],
    ["lateral", "Photo 3 (lateral, superfly pose)"],
  ],
  bsize: [
    ["s", "Small"],
    ["m", "Medium"],
    ["l", "Large"],
  ],
  // Extra rotation on top of the photo's own pose; negative turns it anticlockwise.
  btilt: [
    ["-20", "Steeper 20°"],
    ["-10", "Steeper 10°"],
    ["0", "As shot"],
    ["10", "Flatter 10°"],
    ["20", "Flatter 20°"],
  ],
  bbg: [
    ["ember", "Ember"],
    ["black", "Black"],
    ["orange", "Orange"],
    ["teal", "Teal"],
    ["slate", "Slate"],
  ],
  // The Airzone hero's big word (BASKET / ORIGINAL / SNEAKERS) on every slide;
  // each is CSS off data-zf-wordstyle (airzone/airzone.css, "word styles").
  wordstyle: [
    ["split", "Split (filled behind, outline in front)"],
    ["outline", "Outline (x-ray over the shoe)"],
    ["ghost", "Ghost watermark"],
    ["invert", "In front, inverted"],
    ["echo", "Echo stack"],
    ["marquee", "Marquee ticker"],
    ["vertical", "Vertical spine"],
    ["corner", "Editorial corner"],
  ],
} as const;

export type LookKey = keyof typeof LOOK_OPTIONS;
export type Look = { [K in LookKey]: (typeof LOOK_OPTIONS)[K][number][0] };

export const LOOK_LABELS: Record<LookKey, string> = {
  scheme: "Colour scheme",
  shape: "Shape",
  outline: "Outline",
  type: "Display type",
  ui: "Body type",
  arfont: "Arabic type (/ar)",
  density: "Density",
  tiles: "Category tiles",
  colour: "Colour name on cards",
  hero: "Hero",
  motion: "Airzone transition",
  size: "Card name size",
  weight: "Card name weight",
  bphoto: "Basket photo",
  bsize: "Basket shoe size",
  btilt: "Basket tilt",
  bbg: "Basket background",
  wordstyle: "Hero word style",
};

export const DEFAULT_LOOK: Look = {
  scheme: "home",
  shape: "boxy",
  outline: "hairline",
  type: "archivo",
  ui: "archivo",
  arfont: "cairo",
  density: "compact",
  tiles: "photo",
  colour: "show",
  hero: "airzone",
  motion: "glitch",
  size: "m",
  weight: "700",
  bphoto: "lateral",
  bsize: "s",
  btilt: "-10",
  bbg: "ember",
  wordstyle: "echo",
};

export const LOOK_KEYS = Object.keys(LOOK_OPTIONS) as LookKey[];

/** The data attributes the page root carries for a look. */
export function lookAttributes(look: Look): Record<`data-zf-${LookKey}`, string> {
  return Object.fromEntries(LOOK_KEYS.map((k) => [`data-zf-${k}`, look[k]])) as Record<
    `data-zf-${LookKey}`,
    string
  >;
}
