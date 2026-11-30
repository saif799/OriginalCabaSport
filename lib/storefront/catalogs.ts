// The Catalogs — one per Kind (ADR-0013) — and how a Catalog is narrowed. No db
// imports: the browser, the product card and the header bundle this file.

import {
  KINDS,
  ONE_SIZE,
  SIZE_SCALES,
  compareSizes,
  parseSize,
  parseSizeScale,
  type Kind,
  type SizeScale,
} from "@/lib/catalog/kinds";

type SizedProduct = {
  sizeScale: SizeScale;
  sizes: readonly { size: string; quantity: number }[];
};

/**
 * A size as the Size Filter and the `?sizes=` URL param name it. Shoe EU stays
 * a bare number, so every link shared before there were other scales keeps
 * meaning a shoe size; any other scale carries its name, because a Clothing
 * Numbers 42 is not a Shoe EU 42. Null for One Size, which is never a filter
 * choice, and for a size the scale does not hold.
 */
export function sizeToken(scale: SizeScale, size: string): string | null {
  if (scale === "one-size") return null;
  const parsed = parseSize(scale, size);
  if (parsed === null) return null;
  return scale === "shoe-eu" ? parsed : `${scale}:${parsed}`;
}

export type SizeSection = {
  scale: SizeScale;
  options: { token: string; size: string }[];
};

/**
 * The Size Filter's sections: one per Size Scale these products have in stock,
 * in scale order. The filter panel and the quick size bar both draw these.
 */
export function sizeSections(products: readonly SizedProduct[]): SizeSection[] {
  const byScale = new Map<SizeScale, Map<string, string>>();
  for (const product of products) {
    for (const { size, quantity } of product.sizes) {
      if (quantity <= 0) continue;
      const token = sizeToken(product.sizeScale, size);
      if (token === null) continue;
      const options = byScale.get(product.sizeScale) ?? new Map<string, string>();
      options.set(token, parseSize(product.sizeScale, size)!);
      byScale.set(product.sizeScale, options);
    }
  }

  return SIZE_SCALES.filter((scale) => byScale.has(scale)).map((scale) => ({
    scale,
    options: Array.from(byScale.get(scale)!, ([token, size]) => ({ token, size })).sort(
      (a, b) => compareSizes(a.size, b.size),
    ),
  }));
}

/** The scale and size a token names — null when it names no filterable size. */
function readToken(token: string): { scale: SizeScale; size: string } | null {
  const colon = token.indexOf(":");
  const scale = colon === -1 ? "shoe-eu" : parseSizeScale(token.slice(0, colon));
  if (scale === null || scale === "one-size") return null;
  const size = parseSize(scale, token.slice(colon + 1));
  return size === null ? null : { scale, size };
}

/** The `?sizes=` param as tokens, in their canonical spelling. */
export function parseSizeTokens(param: string | null): string[] {
  return (param?.split(",") ?? []).flatMap((raw) => {
    const read = readToken(raw.trim());
    return read ? [sizeToken(read.scale, read.size)!] : [];
  });
}

/** The size a token names, without its scale — what a person calls it. */
export function bareSize(token: string): string {
  return readToken(token)?.size ?? token;
}

/** The Size Scale a token's size is on. */
export function sizeTokenScale(token: string): SizeScale {
  return readToken(token)?.scale ?? "shoe-eu";
}

/** The selected sizes that are on `scale` — the only ones its products answer to. */
export function selectedSizesOn(scale: SizeScale, tokens: readonly string[]): string[] {
  return tokens.flatMap((token) => {
    const read = readToken(token);
    return read?.scale === scale ? [read.size] : [];
  });
}

/** Whether a product has any of the selected sizes in stock; true with none selected. */
export function matchesSizes(product: SizedProduct, tokens: readonly string[]): boolean {
  if (tokens.length === 0) return true;
  const selected = new Set(tokens);
  return product.sizes.some((s) => {
    const token = s.quantity > 0 ? sizeToken(product.sizeScale, s.size) : null;
    return token !== null && selected.has(token);
  });
}

/** Product Search: the model and colour names, case-insensitively. */
export function matchesSearch(
  product: { modelName: string; color: string },
  query: string,
): boolean {
  return `${product.modelName} ${product.color}`.toLowerCase().includes(query.toLowerCase());
}

/** Where each Kind's Catalog lives. `/products` is the Shoes one (ADR-0013). */
export const CATALOG_PATHS: Record<Kind, string> = {
  shoes: "/products",
  clothes: "/clothes",
  accessories: "/accessories",
};

/**
 * The header's and footer's links: home, then each Kind's Catalog that has a
 * Listed Product (`kinds`).
 */
export function navLinks(kinds: readonly Kind[]) {
  return [
    { path: "/", labelKey: "nav.home" as const },
    ...kinds.map((kind) => ({
      path: CATALOG_PATHS[kind],
      labelKey: `nav.kinds.${kind}` as const,
    })),
  ];
}

/** The Kinds these products fill a Catalog for, in the order the nav names them. */
export function catalogKinds(products: readonly { kind: Kind }[]): Kind[] {
  return KINDS.filter((kind) => products.some((product) => product.kind === kind));
}

/**
 * The size row of a One Size Product — the one the storefront picks for the
 * customer. A row left over from another Size Scale holds no stock and is
 * passed over.
 */
export function oneSizeOf<S extends { size: string }>(sizes: readonly S[]): S | undefined {
  return sizes.find((s) => s.size === ONE_SIZE) ?? sizes[0];
}

/**
 * The i18next context for a size's word: French calls a Shoe EU size a
 * *pointure* (the base keys) and any other a *taille*. Arabic says المقاس for
 * both, so its two variants read the same.
 */
export function sizeWordContext(scale: SizeScale): "taille" | undefined {
  return scale === "shoe-eu" ? undefined : "taille";
}
