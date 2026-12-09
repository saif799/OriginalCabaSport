"use client";

import { usePathname } from "next/navigation";

/**
 * Renders the storefront's shared header or footer — except on routes that
 * draw their own: the landing page, the three Catalogs and the product page
 * (Original Zone, in ZfShell) carry their own header and footer (and the
 * landing a full-bleed hero), so the shared ones step aside there.
 *
 * A client wrapper rather than a route group because the storefront layout
 * holds the I18nProvider, the JSON-LD and the trackers those pages still need;
 * moving every other route under a group is the larger change. The server components passed as children still render on the
 * server.
 */
const OWN_CHROME = /^\/(ar|fr)(\/(products|clothes|accessories)|\/product\/[^/]+)?\/?$/;

export function hasOwnChrome(pathname: string): boolean {
  return OWN_CHROME.test(pathname);
}

export default function StoreChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return hasOwnChrome(pathname) ? null : <>{children}</>;
}

/** The <main> offset for the fixed shared nav, dropped where it is not drawn. */
export function StoreMain({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <main className={hasOwnChrome(pathname) ? "flex-1" : "flex-1 pt-(--sf-nav-h)"}>
      {children}
    </main>
  );
}
