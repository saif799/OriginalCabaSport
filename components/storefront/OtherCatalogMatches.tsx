"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useLocalePath, useT } from "@/app/i18n/client";
import { CATALOG_PATHS, matchesSearch } from "@/lib/storefront/catalogs";
import type { Kind } from "@/lib/catalog/kinds";

/** Another Kind's Catalog, as far as search needs to know it. */
export type OtherCatalog = {
  kind: Kind;
  products: { modelName: string; color: string }[];
};

/**
 * A Catalog searches its own Kind only. When the query also matches in another,
 * a line says how many and links there with the query (ADR-0013).
 */
export default function OtherCatalogMatches({
  catalogs,
  query,
}: {
  catalogs: OtherCatalog[];
  query: string;
}) {
  const { t } = useT("catalog");
  const { t: tCommon } = useT("common");
  const localeHref = useLocalePath();

  if (!query.trim()) return null;

  const matches = catalogs
    .map(({ kind, products }) => ({
      kind,
      count: products.filter((p) => matchesSearch(p, query)).length,
    }))
    .filter((match) => match.count > 0);

  if (matches.length === 0) return null;

  return (
    <ul className="flex flex-col items-start gap-1 pb-3">
      {matches.map(({ kind, count }) => (
        <li key={kind}>
          <Link
            href={localeHref(`${CATALOG_PATHS[kind]}?ProductName=${encodeURIComponent(query)}`)}
            className="sf-body inline-flex items-center gap-1.5 py-1 text-sm font-medium text-(--sf-accent) underline-offset-4 hover:underline"
          >
            {t("otherMatches", { count, catalog: tCommon(`nav.kinds.${kind}`) })}
            {/* Points "forward", which is leftward in RTL. */}
            <ArrowRight className="size-4 rtl:-scale-x-100" strokeWidth={1.8} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
