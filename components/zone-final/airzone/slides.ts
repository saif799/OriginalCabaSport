import type { Look } from "../review";
import type { ZfSlide } from "../slides";
import type { Gradient } from "./bgTransition";

/**
 * REVIEW ONLY — /hero-airzone's three slides, re-placed for /zone-final.
 *
 * Design pixels as in the prototype (stage 1240x900 desktop, 480x720 phone;
 * the CSS turns one into --u). Positions are from the stage centre, y down.
 * Unlike the prototype, each shoe box is offset so the *visible* shoe (the
 * opaque bounding box of its cut-out, measured from the webp's alpha) sits on
 * the stage centre, and the word is centred too; `shadow.lift` follows the
 * shoe so it still lands under the sole.
 *
 * The words are drawn in the page's display face (--oz-display), so `size`
 * and `spacing` are tuned for Archivo condensed, not the prototype's mono:
 * each word spans about 960 design px on desktop and 440 on a phone.
 *
 * The BASKET slide alone answers four rows of the look switch (review.ts):
 * which photo (BASKET_VARIANTS: all are rendered, CSS shows the one
 * data-zf-bphoto names), its size and extra tilt (CSS custom properties off
 * data-zf-bsize / data-zf-btilt, see airzone.css), and its background
 * (BASKET_BGS, picked by ZfAirzone from data-zf-bbg). Its `shoe`, `shadow`
 * and `bg` below are the defaults (Photo 1, Ember), kept so the slide still
 * reads like the other two.
 */

type Geometry = { w: number; h: number; x: number; y: number };
type Word = { size: number; spacing: number };
type Shadow = { w: number; x: number; lift: number };

export type BasketPhoto = Look["bphoto"];
export type BasketTilt = Look["btilt"];
export type BasketBg = Look["bbg"];

/**
 * How one cut-out sits at one extra tilt, measured from its alpha (opaque
 * pixels, a > 100) after rotating about the box centre. Lengths are fractions
 * of the box width.
 *   fitD / fitM  scale that keeps the rotated shoe no taller (desktop: the
 *                header and copy row bound it) / no wider (phone: the screen
 *                edges do) than it is as shot; 1 when it shrinks anyway.
 *   cx, cy       centre of the rotated opaque box; the CSS moves it back onto
 *                the as-shot centre.
 *   hb           half the rotated opaque height: centre to lowest point.
 *   mx           x of the shoe's mass (alpha centroid) from that centre.
 * The shadow follows `hb` and `mx`, so it stays under the shoe as it turns.
 */
export type BasketPose = { fitD: number; fitM: number; cx: number; cy: number; hb: number; mx: number };

export type BasketVariant = {
  src: string;
  desktop: Geometry;
  phone: Geometry;
  shadow: { desktop: Shadow; phone: Shadow };
  /** Large's extra offset (design px), so it grows into free space rather than into the header or copy row. */
  grow: { desktop: { x: number; y: number }; phone: { x: number; y: number } };
  poses: Record<BasketTilt, BasketPose>;
};

export type ZfaSlide = {
  id: string;
  /** Whose button (label and catalog) the slide carries: a ZF_SLIDES key. */
  category: ZfSlide["key"];
  word: string;
  bg: Gradient;
  shoe: { src: string; desktop: Geometry; phone: Geometry };
  shadow: { desktop: Shadow; phone: Shadow };
  text: { desktop: Word; phone: Word };
  /** Something standing on the floor, not flying: no idle float, so it stays on its shadow. */
  rest?: boolean;
  /** BASKET only: every photo the look switch can show in place of `shoe`. */
  variants?: Record<BasketPhoto, BasketVariant>;
};

/**
 * The BASKET slide's photos. Size steps (airzone.css) are 0.88 / 1 / 1.12:
 * Large tops out there because at a 1000x625 window Photo 1 as shot already
 * fills the band between the header and the copy row; `grow` slides it right
 * (and a touch down) so the toe passes the copy line instead of the header;
 * Photo 3 is shaped the same way. Photo 2 is wider and shorter and needs
 * less.
 */
export const BASKET_VARIANTS: Record<BasketPhoto, BasketVariant> = {
  tilt: {
    // basket-tiger.webp rotated 46° anticlockwise (toe down-left, heel
    // up-right, near the SNEAKERS slide's hanging pose) and re-trimmed:
    // 1060x1233, opaque box centre at (0.500, 0.500), box 0.955 x 0.961 of
    // the image; lowest point is the toe, at y 0.98, x 0.03-0.22. Visible
    // shoe ~535x626 desktop (nudged down to clear the bar and nav, and
    // right so the toe clears the copy line), ~394x461 phone (~82% of the
    // phone's width, centred between the dots and the copy row).
    src: "/hero-airzone/basket-tiger-tilt.webp",
    desktop: { w: 560, h: 651, x: 20, y: 35 },
    phone: { w: 412, h: 479, x: 0, y: 0 },
    // Floating: a smaller, softer shadow ~30 design px below the toe,
    // centred under the shoe's mass rather than the toe.
    shadow: {
      desktop: { w: 420, x: 25, lift: 37 },
      phone: { w: 300, x: 4, lift: 81 },
    },
    grow: { desktop: { x: 90, y: 20 }, phone: { x: 0, y: 0 } },
    poses: {
      "-20": { fitD: 0.901, fitM: 1, cx: 0.03, cy: 0.047, hb: 0.619, mx: -0.035 },
      "-10": { fitD: 0.935, fitM: 1, cx: 0.014, cy: 0.023, hb: 0.596, mx: -0.017 },
      "0": { fitD: 1, fitM: 1, cx: 0, cy: 0, hb: 0.558, mx: 0.002 },
      "10": { fitD: 1, fitM: 0.886, cx: -0.017, cy: -0.023, hb: 0.505, mx: 0.021 },
      "20": { fitD: 1, fitM: 0.815, cx: -0.033, cy: -0.043, hb: 0.441, mx: 0.04 },
    },
  },
  hang: {
    // The same shoe re-posed as a floating shot (toe down-left, heel up-right,
    // ~33°, laces hanging), supplied already cut out; stray alpha <= 8
    // cleared, trimmed to the alpha > 16 box + 2% even padding: 1162x1074,
    // opaque box centre at (0.499, 0.500), box 0.960 x 0.957 of the image;
    // lowest point is the left lace tip, x ~0.37. Wider than Photo 1, so it
    // is sized to about the same area: visible ~624x575 desktop (~432x398
    // screen px at 1000x625), ~396x365 phone.
    src: "/hero-airzone/basket-tiger-hang.webp",
    desktop: { w: 650, h: 601, x: 25, y: 30 },
    phone: { w: 412, h: 381, x: 0, y: 5 },
    // ~20 design px under the lace tips, centred under the shoe's mass.
    shadow: {
      desktop: { w: 460, x: 52, lift: 63 },
      phone: { w: 320, x: 18, lift: 121 },
    },
    grow: { desktop: { x: 30, y: 0 }, phone: { x: 0, y: 0 } },
    poses: {
      "-20": { fitD: 0.896, fitM: 1, cx: 0.03, cy: -0.006, hb: 0.492, mx: -0.003 },
      "-10": { fitD: 0.947, fitM: 1, cx: 0.015, cy: -0.01, hb: 0.466, mx: 0.016 },
      "0": { fitD: 1, fitM: 1, cx: 0, cy: 0, hb: 0.441, mx: 0.034 },
      "10": { fitD: 1, fitM: 0.942, cx: -0.016, cy: 0.015, hb: 0.411, mx: 0.051 },
      "20": { fitD: 1, fitM: 0.913, cx: -0.031, cy: 0.052, hb: 0.391, mx: 0.066 },
    },
  },
  lateral: {
    // The same shoe in a football boot's flying pose (lateral side, toe
    // down-left, heel up-right, steep, seen a little from above so the lace
    // row and collar show), supplied already cut out; stray alpha <= 8
    // cleared, trimmed to the alpha > 16 box + 2% even padding: 1095x1231,
    // opaque box centre at (0.500, 0.500), box 0.953 x 0.960 of the image;
    // lowest point is the toe, x ~0.12. Sized like Photo 1: visible ~543x615
    // desktop, ~393x445 phone; nudged right so the toe clears the copy line.
    src: "/hero-airzone/basket-tiger-lateral.webp",
    desktop: { w: 570, h: 641, x: 28, y: 35 },
    phone: { w: 412, h: 463, x: 0, y: 0 },
    // As Photo 1: ~24 design px below the toe, centred under the mass.
    shadow: {
      desktop: { w: 420, x: 40, lift: 41 },
      phone: { w: 300, x: 9, lift: 88 },
    },
    grow: { desktop: { x: 70, y: 20 }, phone: { x: 0, y: 0 } },
    poses: {
      "-20": { fitD: 0.885, fitM: 1, cx: 0.044, cy: 0.031, hb: 0.61, mx: -0.031 },
      "-10": { fitD: 0.927, fitM: 1, cx: 0.021, cy: 0.015, hb: 0.582, mx: -0.008 },
      "0": { fitD: 1, fitM: 1, cx: 0, cy: 0, hb: 0.54, mx: 0.013 },
      "10": { fitD: 1, fitM: 0.903, cx: -0.023, cy: -0.014, hb: 0.485, mx: 0.035 },
      "20": { fitD: 1, fitM: 0.845, cx: -0.045, cy: -0.022, hb: 0.423, mx: 0.056 },
    },
  },
};

/**
 * The BASKET slide's backgrounds. White on each holds the numbers given at
 * t = 0.78 along the gradient, the brightest corner of the word on any
 * window (the word's top-right corner sits at t ~0.68 on a phone, 0.73-0.77
 * on desktops), and at the gradient's far end.
 */
export const BASKET_BGS: Record<BasketBg, Gradient> = {
  // Black to burnt orange: tonal with the tiger stripe, the black sole still
  // edges against the rust, the shadow reads. White 8.1:1 / 5.9:1.
  ember: { angle: 45, from: [18, 6, 2], to: [180, 58, 10] },
  // Near-black lifting to charcoal toward the bottom right, where both
  // photos' soles and the shadow sit, so the black sole keeps an edge. White
  // 9.8:1 / 7.4:1.
  black: { angle: 135, from: [6, 6, 8], to: [86, 84, 92] },
  // Campaign orange, deep red-brown at the bottom left. Kept darker than the
  // upper's vivid red-orange (the black stripes, collar and sole carry the
  // outline) and as bright as white allows: 4.6:1 / 3.7:1 at the far corner,
  // which the word never reaches.
  orange: { angle: 45, from: [124, 30, 4], to: [224, 90, 14] },
  // Ink to deep teal: the complement, so the orange upper separates most.
  // White 8.0:1 / 5.9:1.
  teal: { angle: 45, from: [6, 14, 18], to: [0, 112, 120] },
  // Ink to blue-grey slate. White 8.2:1 / 6.1:1.
  slate: { angle: 45, from: [12, 13, 16], to: [92, 98, 108] },
};

export const ZFA_SLIDES: readonly ZfaSlide[] = [
  {
    id: "basket",
    category: "basketball",
    word: "Basket",
    bg: BASKET_BGS.ember,
    shoe: BASKET_VARIANTS.tilt,
    shadow: BASKET_VARIANTS.tilt.shadow,
    text: {
      desktop: { size: 285, spacing: 10 },
      phone: { size: 131, spacing: 4 },
    },
    variants: BASKET_VARIANTS,
  },
  {
    id: "accessories",
    category: "accessories",
    word: "Accessories",
    // Deep teal for the product group: the complement of the orange ball, mid
    // enough for the black cap, dark enough for the white socks and type. White
    // 4.6:1 at the far corner.
    bg: { angle: 45, from: [6, 69, 74], to: [14, 132, 127] },
    shoe: {
      // Basketball, socks and cap as one cut-out, trimmed to the alpha > 16
      // box + 2% even padding: 1316x1150, opaque box centre at (0.500, 0.500),
      // box 0.961 x 0.956 of the image. The cap makes it heavy to the right and
      // low (alpha centroid 0.528, 0.555), so it is nudged left; the word crosses
      // behind the ball; visible ~471x409 desktop, ~365x317 phone.
      src: "/hero-airzone/accessories.webp",
      desktop: { w: 490, h: 428, x: -6, y: 35 },
      phone: { w: 380, h: 332, x: -4, y: 30 },
    },
    // Standing on the floor: the shadow is centred on the lowest point.
    shadow: {
      desktop: { w: 1000, x: -6, lift: 166 },
      phone: { w: 760, x: -4, lift: 137 },
    },
    rest: true,
    text: {
      desktop: { size: 175, spacing: 6 },
      phone: { size: 80, spacing: 2 },
    },
  },
  {
    id: "sneakers",
    category: "sneakers",
    word: "Sneakers",
    // Violet for the black TN: mid-tone enough behind the shoe to carry its
    // outline, and the complement of its orange badge. White 4.9:1 at the far
    // corner; the 70%-white line keeps 4.5:1 on /ar, where it sits bottom right.
    bg: { angle: 45, from: [52, 22, 130], to: [122, 86, 230] },
    shoe: {
      // Black Air Max Plus, cut out, turned 10° anticlockwise (toe down-left)
      // and trimmed to the alpha > 16 box + 2% even padding: 1084x1065, opaque
      // box centre at (0.500, 0.500), box 0.959 x 0.959 of the image; lowest
      // point is the toe, x ~0.12. Visible shoe ~489x480 desktop, ~355x349
      // phone.
      src: "/hero-airzone/tn-black.webp",
      desktop: { w: 510, h: 501, x: 0, y: 20 },
      phone: { w: 370, h: 364, x: 0, y: 0 },
    },
    // Floating: ~40 design px under the toe, centred under the shoe.
    shadow: {
      desktop: { w: 460, x: -16, lift: 120 },
      phone: { w: 288, x: -11, lift: 132 },
    },
    text: {
      desktop: { size: 213, spacing: 8 },
      phone: { size: 98, spacing: 3 },
    },
  },
] as const;

export const ZFA_SHADOW_SRC = "/hero-airzone/shadow.webp";
