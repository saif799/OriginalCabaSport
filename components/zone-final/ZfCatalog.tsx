"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ArrowRight, Search, SlidersHorizontal, X } from "lucide-react";
import FilterTool, { type FilterParams } from "@/components/filterTool";
import { useLocalePath, useT } from "@/app/i18n/client";
import { getEffectiveProductPrice } from "@/lib/helpers";
import type { StorefrontProduct } from "@/lib/storefront/products";
import type { Kind, SizeScale } from "@/lib/catalog/kinds";
import {
  bareSize,
  matchesSearch,
  matchesSizes,
  parseSizeTokens,
  selectedSizesOn,
  sizeSections,
  sizeTokenScale,
  CATALOG_PATHS,
} from "@/lib/storefront/catalogs";
import ZfCard from "./ZfCard";
import ZfSlideIn from "./ZfSlideIn";

type SortOption = "nouveautes" | "prix-asc" | "prix-desc";

/** Cards rendered up front and per scroll step; divisible by 2, 3 and 4 columns. */
const RENDER_SLICE = 24;
// The rail takes 15rem from 1024px up, so a column is narrower than its vw share looks.
const IMAGE_SIZES = "(min-width: 1280px) 19vw, (min-width: 1024px) 25vw, (min-width: 900px) 30vw, 50vw";

export type OtherKindProducts = { kind: Kind; products: { modelName: string; color: string }[] };

function readUrl(params: URLSearchParams, hasSizeFilter: boolean) {
  const filters: FilterParams<string> = {
    models: params.get("models")?.split(",").filter(Boolean) ?? [],
    sizes: hasSizeFilter ? parseSizeTokens(params.get("sizes")) : [],
    minPrice: params.get("minPrice"),
    maxPrice: params.get("maxPrice"),
    ProductName: params.get("ProductName") ?? "",
  };
  const sort = params.get("sort");
  return {
    filters,
    sort: (sort === "prix-asc" || sort === "prix-desc" ? sort : "nouveautes") as SortOption,
  };
}

function filteredPrice(product: StorefrontProduct, sizes: string[]): number {
  return getEffectiveProductPrice(product, selectedSizesOn(product.sizeScale, sizes));
}

/**
 * The catalog (/products, /clothes, /accessories): the live Catalog's behaviour (ProductsBrowser:
 * search, size bar, model/size/price filters, sort, URL-kept state, slice
 * rendering) in the /zone-final world — ZfCards, the look tokens, a native
 * <dialog> for the phone filter sheet so it stays inside [data-zf] and
 * follows the scheme.
 *
 * Experiment: filter analytics are deliberately not sent from here. If this
 * replaces /products, lift the shared state into a hook both use rather than
 * keeping two copies.
 */
export default function ZfCatalog({
  kind,
  products,
  models,
  otherKinds,
}: {
  kind: Kind;
  products: StorefrontProduct[];
  models: string[];
  otherKinds: OtherKindProducts[];
}) {
  const { t } = useT("catalog");
  const { t: tHome } = useT("home");
  const href = useLocalePath();
  const searchParams = useSearchParams();
  const pathname = usePathname();

  const sections = useMemo(() => sizeSections(products), [products]);
  const hasSizeFilter = sections.length > 0;
  const [filters, setFilters] = useState<FilterParams<string>>(() => readUrl(searchParams, hasSizeFilter).filters);
  const [sort, setSort] = useState<SortOption>(() => readUrl(searchParams, hasSizeFilter).sort);
  const dialog = useRef<HTMLDialogElement>(null);

  const filtered = useMemo(
    () =>
      products.filter((p) => {
        if (filters.models.length > 0 && !filters.models.includes(p.modelName)) return false;
        if (filters.ProductName && !matchesSearch(p, filters.ProductName)) return false;
        if (!matchesSizes(p, filters.sizes)) return false;
        if (filters.minPrice || filters.maxPrice) {
          const min = filters.minPrice ? Number(filters.minPrice) : 0;
          const max = filters.maxPrice ? Number(filters.maxPrice) : Infinity;
          const price = filteredPrice(p, filters.sizes);
          if (!(price >= min && price <= max)) return false;
        }
        return true;
      }),
    [products, filters],
  );

  const sorted = useMemo(() => {
    const copy = [...filtered];
    if (sort === "prix-asc") copy.sort((a, b) => filteredPrice(a, filters.sizes) - filteredPrice(b, filters.sizes));
    else if (sort === "prix-desc") copy.sort((a, b) => filteredPrice(b, filters.sizes) - filteredPrice(a, filters.sizes));
    return copy; // "nouveautes": the server's newest-first order.
  }, [filtered, sort, filters.sizes]);

  const listKey = `${sort}|${JSON.stringify(filters)}`;
  const [slice, setSlice] = useState({ key: listKey, count: RENDER_SLICE });
  if (slice.key !== listKey) setSlice({ key: listKey, count: RENDER_SLICE });
  const visibleCount = slice.key === listKey ? slice.count : RENDER_SLICE;
  const visible = sorted.slice(0, visibleCount);
  const hasMore = visibleCount < sorted.length;

  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setSlice((s) => ({ key: s.key, count: s.count + RENDER_SLICE }));
      },
      { rootMargin: "800px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, visibleCount]);

  const setUrlParam = (key: string, value: string | null) => {
    const params = new URLSearchParams(window.location.search);
    if (value) params.set(key, value);
    else params.delete(key);
    window.history.replaceState(window.history.state, "", `${pathname}?${params.toString()}`);
  };

  const updateSearch = (value: string) => {
    setFilters((prev) => ({ ...prev, ProductName: value }));
    setUrlParam("ProductName", value || null);
  };
  const updateSort = (value: SortOption) => {
    setSort(value);
    setUrlParam("sort", value !== "nouveautes" ? value : null);
  };
  const setSizes = (sizes: string[]) => {
    setFilters((prev) => ({ ...prev, sizes }));
    setUrlParam("sizes", sizes.length > 0 ? sizes.join(",") : null);
  };
  const clearEverything = () => {
    setFilters({ models: [], sizes: [], minPrice: null, maxPrice: null, ProductName: "" });
    for (const key of ["models", "sizes", "minPrice", "maxPrice", "ProductName"]) setUrlParam(key, null);
  };
  const toggleSize = (token: string) =>
    setSizes(filters.sizes.includes(token) ? filters.sizes.filter((s) => s !== token) : [...filters.sizes, token]);

  const activeCount =
    filters.models.length + filters.sizes.length + (filters.minPrice || filters.maxPrice ? 1 : 0);

  const sectionTitle = (scale: SizeScale) => t(`sizeSection.${scale}`);
  const filterTool = (
    <FilterTool
      models={models}
      sizeSections={sections.map((s) => ({
        title: sectionTitle(s.scale),
        options: s.options.map((o) => ({ value: o.token, label: o.size })),
      }))}
      describeSize={(token: string) => `${sectionTitle(sizeTokenScale(token))} ${bareSize(token)}`}
      filterTool={filters}
      setfilterTool={setFilters}
      boundsMode="price"
      labels={{
        filters: t("filters.title"),
        model: t("filters.model"),
        bounds: t("filters.bounds"),
        minPlaceholder: t("filters.minPlaceholder"),
        maxPlaceholder: t("filters.maxPlaceholder"),
        remove: (label) => t("filters.remove", { label }),
        empty: t("filters.noModel"),
        clearAll: t("filters.clearAll"),
      }}
      accentClassName="text-(--oz-ink)"
      accentHex="var(--oz-ink)"
      mutedHex="var(--oz-mute)"
      variant="storefront"
      className=""
    />
  );

  const query = filters.ProductName ?? "";
  const otherMatches = query.trim()
    ? otherKinds
        .map(({ kind: k, products: list }) => ({ kind: k, count: list.filter((p) => matchesSearch(p, query)).length }))
        .filter((m) => m.count > 0)
    : [];

  const cardLabels = {
    was: tHome("zone.featured.was"),
    sizes: tHome("zoneFinal.card.sizes"),
    oneSize: tHome("zoneFinal.card.oneSize"),
    more: (count: number) => tHome("zoneFinal.card.more", { count }),
  };

  const kindPath = (k: Kind) => CATALOG_PATHS[k];

  return (
    <div className="zf-shop">
      <aside className="zf-rail" aria-label={t("filters.title")}>
        {filterTool}
      </aside>

      <div className="min-w-0">
        <div className="zf-toolbar">
          <label className="zf-search">
            <Search className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
            <span className="sr-only">{t("search.label")}</span>
            <input
              type="search"
              value={query}
              placeholder={t("search.placeholder")}
              onChange={(e) => updateSearch(e.target.value)}
            />
            {query && (
              <button type="button" onClick={() => updateSearch("")} aria-label={t("filters.remove", { label: query })}>
                <X className="size-4" strokeWidth={1.75} />
              </button>
            )}
          </label>
          <div className="zf-toolbar-row">
            <p className="oz-label zf-count" aria-live="polite">
              {t("count", { count: sorted.length })}
            </p>
            <div className="flex items-center gap-2">
              <label className="zf-select">
                <span className="sr-only">{t("sort.label")}</span>
                <select value={sort} onChange={(e) => updateSort(e.target.value as SortOption)}>
                  <option value="nouveautes">{t("sort.newest")}</option>
                  <option value="prix-asc">{t("sort.priceAsc")}</option>
                  <option value="prix-desc">{t("sort.priceDesc")}</option>
                </select>
              </label>
              <button type="button" className="zf-chip zf-filter-btn" aria-haspopup="dialog" onClick={() => {
                  const d = dialog.current;
                  if (!d) return;
                  d.showModal();
                  // The sheet itself takes focus, not its close button.
                  d.focus();
                }}>
                <SlidersHorizontal className="size-4" strokeWidth={1.75} aria-hidden />
                {t("filters.title")}
                {activeCount > 0 && <span className="zf-badge">{activeCount}</span>}
              </button>
            </div>
          </div>
        </div>

        {sections.length > 0 && (
          // Sizes are Latin script, so the row reads left-to-right in /ar too.
          <div className="zf-qs" dir="ltr" role="group" aria-label={sectionTitle(sections[0].scale)}>
            <button type="button" className="zf-chip" aria-pressed={filters.sizes.length === 0} onClick={() => setSizes([])}>
              {t("quickSize.all")}
            </button>
            {sections.flatMap((section, si) =>
              section.options.map((o, oi) => (
                <button
                  key={o.token}
                  type="button"
                  className="zf-chip"
                  data-sep={(si > 0 && oi === 0) || undefined}
                  aria-pressed={filters.sizes.includes(o.token)}
                  onClick={() => toggleSize(o.token)}
                >
                  {o.size}
                </button>
              )),
            )}
          </div>
        )}

        {otherMatches.length > 0 && (
          <ul className="zf-other">
            {otherMatches.map((m) => (
              <li key={m.kind}>
                <Link
                  href={href(`${kindPath(m.kind)}${m.kind === "shoes" ? "?" : "&"}ProductName=${encodeURIComponent(query)}`)}
                  className="group oz-link inline-flex items-center gap-1.5"
                >
                  {t("otherMatches", { count: m.count, catalog: tHome(`zone.nav.${m.kind}`) })}
                  <ArrowRight className="zf-arrow size-4" strokeWidth={1.75} aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}

        {products.length === 0 ? (
          <p className="zf-empty">{t(`emptyCatalog.${kind}`)}</p>
        ) : sorted.length === 0 ? (
          <div className="zf-empty">
            <p>{t("empty")}</p>
            <button type="button" className="zf-chip" onClick={clearEverything}>
              {t("filters.clearAll")}
            </button>
          </div>
        ) : (
          <>
            <ul className="zf-grid zf-grid-cat">
              {visible.map((p, i) => (
                <li key={p.shoeId}>
                  <ZfCard
                    href={href(`/product/${encodeURIComponent(p.shoeId)}`)}
                    imageUrl={p.primaryImageUrl}
                    imageAlt={p.primaryImageAlt ?? p.modelName}
                    name={p.modelName}
                    colour={p.color}
                    price={filteredPrice(p, filters.sizes)}
                    compareAtPrice={p.compareAtPrice}
                    sizes={p.sizes.filter((s) => s.quantity > 0).map((s) => s.size)}
                    oneSize={p.sizeScale === "one-size"}
                    highlighted={selectedSizesOn(p.sizeScale, filters.sizes)}
                    priority={i < 4}
                    imageSizes={IMAGE_SIZES}
                    labels={cardLabels}
                  />
                </li>
              ))}
            </ul>
            {hasMore && <div ref={sentinel} aria-hidden className="h-px" />}
            <ZfSlideIn scan={visible.length} />
          </>
        )}
      </div>

      {/* Phone filters: a native modal (focus trap, Esc, top layer) that stays
          in the [data-zf] tree, so the look's tokens reach it. */}
      <dialog
        ref={dialog}
        className="zf-sheet"
        tabIndex={-1}
        aria-label={t("filters.title")}
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      >
        <div className="zf-sheet-head">
          <h2 className="oz-heading text-[1.5rem]">{t("filters.title")}</h2>
          <button type="button" className="zf-sheet-x" onClick={() => dialog.current?.close()} aria-label={tHome("zone.nav.close")}>
            <X className="size-5" strokeWidth={1.75} />
          </button>
        </div>
        <div className="zf-sheet-body">{filterTool}</div>
        <div className="zf-sheet-foot">
          <button type="button" className="oz-btn oz-btn-ink w-full" onClick={() => dialog.current?.close()}>
            {t("filters.apply", { count: sorted.length })}
          </button>
        </div>
      </dialog>
    </div>
  );
}
