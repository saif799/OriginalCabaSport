"use client";

import { createContext, useContext, type ReactNode } from "react";
import { DEFAULT_LOOK, lookAttributes } from "./review";

/**
 * Portalled surfaces (a Select list, a Popover, a Drawer) mount on <body>,
 * outside ZfShell's root, so to sit in the Original Zone look they carry the
 * root's data-oz/data-zf attributes and font-variable classes themselves. The
 * storefront's `.sf-portal` skin then draws from the --sf-* tokens
 * zone-final.css maps onto the look.
 *
 * The font classes come from the server page through ZfPortalFonts rather
 * than an import of fonts.ts here: next/font only runs under Next's compiler,
 * and these components are also rendered by the Vitest suite.
 */
const ATTRS = { "data-oz": "", "data-zf": "", ...lookAttributes(DEFAULT_LOOK) };

const FontClasses = createContext("");

export function ZfPortalFonts({ className, children }: { className: string; children: ReactNode }) {
  return <FontClasses.Provider value={className}>{children}</FontClasses.Provider>;
}

/** Spread `attrs` on the portalled content element; add `fonts` to its class. */
export function useZfPortal() {
  return { attrs: ATTRS, fonts: useContext(FontClasses) };
}
