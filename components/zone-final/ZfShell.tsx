import type { ReactNode } from "react";
import { getT } from "@/app/i18n/server";
import type { Locale } from "@/i18n.config";
import { KINDS } from "@/lib/catalog/kinds";
import { CATALOG_PATHS } from "@/lib/storefront/catalogs";
import ZoneHeader from "@/components/zone/ZoneHeader";
import ZfFooter from "./ZfFooter";
import { DEFAULT_LOOK, lookAttributes } from "./review";
import { zfFontVariables } from "./fonts";
import "./zone-final.css";

/**
 * The Original Zone frame every storefront page of the new look sits in: the
 * [data-oz]/[data-zf] root that carries the tokens and the locked look, the
 * header and the footer. StoreChrome keeps the shared StoreNav/StoreFooter off
 * the routes that use this (the landing page and the three Catalogs).
 */
export default async function ZfShell({ lng, children }: { lng: Locale; children: ReactNode }) {
  const { t } = await getT(lng, "home");
  return (
    <div data-oz="" data-zf="" {...lookAttributes(DEFAULT_LOOK)} className={zfFontVariables}>
      <ZoneHeader
        homePath="/"
        searchPath={CATALOG_PATHS.shoes}
        links={[
          { href: "/#new", label: t("zone.nav.newArrivals") },
          ...KINDS.map((k) => ({ href: CATALOG_PATHS[k], label: t(`zone.nav.${k}`) })),
        ]}
      />
      {children}
      <ZfFooter lng={lng} />
    </div>
  );
}
