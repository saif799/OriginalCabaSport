"use client";

import { usePathname } from "next/navigation";

/**
 * Renders the storefront's shared header or footer — except on routes that
 * draw their own. /[lng]/home (Original Zone) carries its own header, footer
 * and full-bleed hero, so the shared ones step aside there.
 *
 * A client wrapper rather than a route group because the storefront layout
 * holds the I18nProvider, the JSON-LD and the trackers that /home still needs;
 * moving every other route under a group to exclude one page is the larger
 * change. The server components passed as children still render on the
 * server.
 */
const OWN_CHROME = /^\/(ar|fr)\/(home|zone-alt|zone-alt-b|zone-alt-c|zone-alt-d|zone-03|zone-final|products-final)\/?$/;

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
