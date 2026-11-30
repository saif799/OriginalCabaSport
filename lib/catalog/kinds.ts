// Kind and Size Scale — what sort of thing a Model is, and which sizes it is
// sold in (ADR-0012, CONTEXT.md). No db imports: the Add Stock form and the
// Products page bundle this file.

import {
  DEFAULT_WEBSITE_VISIBILITY,
  parseWebsiteVisibility,
  type WebsiteVisibility,
} from "./listing";

/** What sort of thing a Model is. Fixed list, one per Model. */
export const KINDS = ["shoes", "clothes", "accessories"] as const;
export type Kind = (typeof KINDS)[number];

export const KIND_LABELS: Record<Kind, string> = {
  shoes: "Shoes",
  clothes: "Clothes",
  accessories: "Accessories",
};

export function parseKind(raw: unknown): Kind | null {
  return KINDS.includes(raw as Kind) ? (raw as Kind) : null;
}

/**
 * Only Shoes can sit at a Borrower (ADR-0012 §4, narrowing ADR-0003's Storage
 * Location): lend, return, borrower-placed sale and Rebalance.
 */
export function canBeLent(kind: Kind): boolean {
  return kind === "shoes";
}

/**
 * Only Shoes raise a task in the Instagram gallery queue (`/admin/gallery`)
 * when they sell out or come back.
 */
export function raisesGalleryTasks(kind: Kind): boolean {
  return kind === "shoes";
}

/** The set of sizes a Model is sold in, picked per Model. */
export const SIZE_SCALES = ["shoe-eu", "letters", "clothing-numbers", "one-size"] as const;
export type SizeScale = (typeof SIZE_SCALES)[number];

export const SIZE_SCALE_LABELS: Record<SizeScale, string> = {
  "shoe-eu": "Shoe EU",
  letters: "Letters",
  "clothing-numbers": "Clothing Numbers",
  "one-size": "One Size",
};

export function parseSizeScale(raw: unknown): SizeScale | null {
  return SIZE_SCALES.includes(raw as SizeScale) ? (raw as SizeScale) : null;
}

/** The Kind only pre-selects the scale; the owner can pick another. */
export const DEFAULT_SCALE: Record<Kind, SizeScale> = {
  shoes: "shoe-eu",
  clothes: "letters",
  accessories: "one-size",
};

/** The only size of a One Size Model — a real size row, never an absence. */
export const ONE_SIZE = "One Size";

const LETTER_SIZES = ["XS", "S", "M", "L", "XL", "XXL", "XXXL"] as const;
const CLOTHING_NUMBER_SIZES = Array.from({ length: 12 }, (_, i) => String(34 + 2 * i));

const FIXED: Record<Exclude<SizeScale, "shoe-eu">, readonly string[]> = {
  letters: LETTER_SIZES,
  "clothing-numbers": CLOTHING_NUMBER_SIZES,
  "one-size": [ONE_SIZE],
};

/** Every size of a fixed scale, in order; null for Shoe EU, which is open. */
export function fixedSizes(scale: SizeScale): readonly string[] | null {
  return scale === "shoe-eu" ? null : FIXED[scale];
}

/**
 * What the owner typed, as the size it names on `scale` — or null when the
 * scale has no such size. Shoe EU takes any positive number (halves, kids'
 * sizes; a comma is accepted for the point, and `42.0` is `42` so it cannot
 * sit beside it). A fixed scale takes only its own sizes, matched without
 * regard to case or spacing and returned in its canonical spelling.
 */
export function parseSize(scale: SizeScale, raw: string): string | null {
  const text = raw.trim().replace(/\s+/g, " ");
  if (scale === "shoe-eu") {
    const number = text.replace(",", ".");
    if (!/^\d+(\.\d+)?$/.test(number)) return null;
    const value = Number(number);
    return value > 0 ? String(value) : null;
  }
  const key = text.toLowerCase();
  return FIXED[scale].find((size) => size.toLowerCase() === key) ?? null;
}

// Numbers, then letter sizes, then One Size, then anything off every scale.
// The scales' sizes never overlap, so one comparator orders all of them and no
// caller has to know which scale a size came from.
function rank(size: string): [group: number, order: number] {
  const trimmed = size.trim();
  const value = Number(trimmed);
  if (trimmed !== "" && Number.isFinite(value)) return [0, value];
  const letter = LETTER_SIZES.indexOf(trimmed as (typeof LETTER_SIZES)[number]);
  if (letter !== -1) return [1, letter];
  if (trimmed === ONE_SIZE) return [2, 0];
  return [3, 0];
}

export function compareSizes(a: string, b: string): number {
  const [ga, oa] = rank(a);
  const [gb, ob] = rank(b);
  if (ga !== gb) return ga - gb;
  if (ga === 3) return a.localeCompare(b);
  return oa - ob;
}

/** Distinct sizes in the order their scale gives them. */
export function sortSizes(sizes: Iterable<string>): string[] {
  return Array.from(new Set(sizes)).sort(compareSizes);
}

/**
 * A new Model's Kind, Size Scale and Website Visibility from what the
 * new-Model form sent: Shoes when no Kind is given, and the Kind's own scale
 * and visibility when none is picked. A value that is given but not on its
 * list is refused rather than defaulted.
 */
export function classifyNewModel(raw: {
  kind?: unknown;
  sizeScale?: unknown;
  websiteVisibility?: unknown;
}):
  | { kind: Kind; sizeScale: SizeScale; websiteVisibility: WebsiteVisibility }
  | { error: string } {
  const kind = raw.kind == null ? "shoes" : parseKind(raw.kind);
  if (!kind) return { error: `Unknown Kind: ${String(raw.kind)}` };
  const sizeScale = raw.sizeScale == null ? DEFAULT_SCALE[kind] : parseSizeScale(raw.sizeScale);
  if (!sizeScale) return { error: `Unknown Size Scale: ${String(raw.sizeScale)}` };
  const websiteVisibility =
    raw.websiteVisibility == null
      ? DEFAULT_WEBSITE_VISIBILITY[kind]
      : parseWebsiteVisibility(raw.websiteVisibility);
  if (!websiteVisibility) {
    return { error: `Unknown Website Visibility: ${String(raw.websiteVisibility)}` };
  }
  return { kind, sizeScale, websiteVisibility };
}
