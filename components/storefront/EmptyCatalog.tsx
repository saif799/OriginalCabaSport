"use client";

import Link from "next/link";
import { useLocalePath, useT } from "@/app/i18n/client";
import { CATALOG_PATHS } from "@/lib/storefront/catalogs";
import type { Kind } from "@/lib/catalog/kinds";

/**
 * A Catalog with nothing Listed still opens, like an Empty Collection: a shared
 * link keeps resolving, and leads on to the Shoes Catalog.
 */
export default function EmptyCatalog({ kind }: { kind: Kind }) {
  const { t } = useT("catalog");
  const localeHref = useLocalePath();

  return (
    <div className="py-16 text-center">
      <p className="sf-body text-sm font-normal text-(--sf-muted)">{t(`emptyCatalog.${kind}`)}</p>
      {/* The Shoes Catalog has nowhere to send its own visitor. */}
      {kind !== "shoes" && (
        <Link
          href={localeHref(CATALOG_PATHS.shoes)}
          className="sf-body mt-4 inline-block text-xs font-medium uppercase tracking-[0.12em] text-(--sf-accent) transition-opacity hover:opacity-75"
        >
          {t("emptyCatalog.toShoes")}
        </Link>
      )}
    </div>
  );
}
