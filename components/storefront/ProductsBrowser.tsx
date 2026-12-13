"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import FilterTool, { type FilterParams } from "@/components/filterTool";
import ProductCard from "./ProductCard";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";
import { SlidersHorizontal, ArrowDownUp, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import type { StorefrontProduct } from "@/lib/storefront/products";
import { getEffectiveProductPrice } from "@/lib/helpers";
import { useT } from "@/app/i18n/client";
import QuickSizeBar from "./QuickSizeBar";
import OtherCatalogMatches, { type OtherCatalog } from "./OtherCatalogMatches";
import EmptyCatalog from "./EmptyCatalog";
import type { Kind, SizeScale } from "@/lib/catalog/kinds";
import {
  bareSize,
  matchesSearch,
  matchesSizes,
  parseSizeTokens,
  selectedSizesOn,
  sizeSections,
  sizeTokenScale,
} from "@/lib/storefront/catalogs";
import {
  changedFilters,
  trackFilterApply,
  trackFilterButtonClick,
  type FilterSource,
} from "@/lib/storefront/analytics";

type SortOption = "nouveautes" | "prix-asc" | "prix-desc";

/** Filter changes are reported once they settle, so a price typed digit by
 *  digit, or three sizes tapped in a row, is one event and not several. */
const FILTER_TRACK_DEBOUNCE_MS = 800;

/** Cards rendered up front and per scroll step; divisible by both 2 and 3 columns. */
const RENDER_SLICE = 24;


/** The filters and sort a Catalog URL carries. */
function readUrl(params: URLSearchParams, hasSizeFilter: boolean) {
  const filters: FilterParams<string> = {
    models: params.get("models")?.split(",").filter(Boolean) ?? [],
    // With no Size Filter on screen, a size in the URL could not be removed.
    sizes: hasSizeFilter ? parseSizeTokens(params.get("sizes")) : [],
    minPrice: params.get("minPrice"),
    maxPrice: params.get("maxPrice"),
    ProductName: params.get("ProductName") ?? "",
  };
  return { filters, sort: (params.get("sort") as SortOption) || "nouveautes" };
}

/** Whether two filter states narrow alike: an unset value has several spellings. */
function sameFilters(a: FilterParams<string>, b: FilterParams<string>): boolean {
  const spell = (f: FilterParams<string>) =>
    JSON.stringify([f.models, f.sizes, f.minPrice || "", f.maxPrice || "", f.ProductName || ""]);
  return spell(a) === spell(b);
}

/** A Product's price under the Size Filter: only its own scale's sizes count. */
function filteredPrice(product: StorefrontProduct, sizes: string[]): number {
  return getEffectiveProductPrice(product, selectedSizesOn(product.sizeScale, sizes));
}

/**
 * One Catalog: one Kind's Listed Products (ADR-0013).
 *
 * Design system §3.3 — a filter rail plus a 2/3-column product grid that
 * collapses to a bottom drawer on mobile, under a sticky sub-header that sits
 * below the fixed nav.
 */
export default function ProductsBrowser({
  kind,
  initialProducts,
  models,
  otherCatalogs,
}: {
  kind: Kind;
  initialProducts: StorefrontProduct[];
  models: string[];
  /** The other Kinds' Products, for search to say where else it matches. */
  otherCatalogs: OtherCatalog[];
}) {
  const { t } = useT("catalog");
  const searchParams = useSearchParams();
  const pathname = usePathname();

  // The Size Filter's choices: only sizes some Product here has in stock, so
  // no chip leads straight to the empty state.
  const sections = useMemo(() => sizeSections(initialProducts), [initialProducts]);

  const hasSizeFilter = sections.length > 0;
  const [filterParams, setFilterParams] = useState<FilterParams<string>>(
    () => readUrl(searchParams, hasSizeFilter).filters,
  );
  const [sort, setSort] = useState<SortOption>(() => readUrl(searchParams, hasSizeFilter).sort);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const searchWriteRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (searchWriteRef.current) clearTimeout(searchWriteRef.current);
    },
    [],
  );

  // The grid is drawn from a deferred copy of the filters, so a keystroke
  // paints in the search box at once and the catalog re-filters behind it
  // (interruptibly) instead of making the next keystroke wait for the cards.
  const gridFilters = useDeferredValue(filterParams);

  const filtered = useMemo(() => {
    return initialProducts.filter((p) => {
      if (gridFilters.models.length > 0 && !gridFilters.models.includes(p.modelName)) {
        return false;
      }

      if (gridFilters.ProductName && !matchesSearch(p, gridFilters.ProductName)) {
        return false;
      }

      if (!matchesSizes(p, gridFilters.sizes)) return false;

      if (gridFilters.minPrice || gridFilters.maxPrice) {
        const min = gridFilters.minPrice ? Number(gridFilters.minPrice) : 0;
        const max = gridFilters.maxPrice ? Number(gridFilters.maxPrice) : Infinity;
        const effectivePrice = filteredPrice(p, gridFilters.sizes);
        if (!(effectivePrice >= min && effectivePrice <= max)) return false;
      }

      return true;
    });
  }, [initialProducts, gridFilters]);

  const sorted = useMemo(() => {
    const copy = [...filtered];
    if (sort === "prix-asc") {
      copy.sort(
        (a, b) => filteredPrice(a, gridFilters.sizes) - filteredPrice(b, gridFilters.sizes),
      );
    } else if (sort === "prix-desc") {
      copy.sort(
        (a, b) => filteredPrice(b, gridFilters.sizes) - filteredPrice(a, gridFilters.sizes),
      );
    }
    // "nouveautes": keep the server order (already newestAt DESC).
    return copy;
  }, [filtered, sort, gridFilters.sizes]);

  // Render in slices. The whole catalog is still fetched once — filtering and
  // sorting need all of it — but building every card up front cost ~2s of main
  // thread on a mid-range phone. A new filter or sort starts back at one slice.
  const listKey = `${sort}|${JSON.stringify(gridFilters)}`;
  const [slice, setSlice] = useState({ key: listKey, count: RENDER_SLICE });
  if (slice.key !== listKey) setSlice({ key: listKey, count: RENDER_SLICE });
  const visibleCount = slice.key === listKey ? slice.count : RENDER_SLICE;
  const visible = sorted.slice(0, visibleCount);
  const hasMore = visibleCount < sorted.length;

  const sentinelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore) return;
    // Rebuilt after every slice so a sentinel still on screen fires again.
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSlice((s) => ({ key: s.key, count: s.count + RENDER_SLICE }));
        }
      },
      { rootMargin: "800px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, visibleCount]);

  // Whatever changed the filters, report the settled result. The baseline is
  // the state the page loaded with, so filters arriving from the URL are not
  // counted as applied.
  const trackedFiltersRef = useRef(filterParams);
  const filterSourceRef = useRef<FilterSource>("filters");
  useEffect(() => {
    const timer = setTimeout(() => {
      const source = filterSourceRef.current;
      for (const change of changedFilters(trackedFiltersRef.current, gridFilters)) {
        trackFilterApply({ ...change, resultCount: filtered.length, source });
      }
      trackedFiltersRef.current = gridFilters;
      filterSourceRef.current = "filters";
    }, FILTER_TRACK_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [gridFilters, filtered.length]);

  // The header's search, like Back and Forward, can move the URL of an open
  // Catalog without remounting it. Every control here writes the URL as it
  // changes the state, so a URL that disagrees came from outside and wins. The
  // live address is read, not `searchParams`, which can trail fast typing.
  useEffect(() => {
    // Typing is mid-debounce: the URL is behind the box, not ahead of it, and
    // adopting it would put the older text back over what was just typed.
    if (searchWriteRef.current) return;
    const next = readUrl(new URLSearchParams(window.location.search), hasSizeFilter);
    setSort(next.sort);
    setFilterParams((prev) => {
      if (sameFilters(prev, next.filters)) return prev;
      // Arriving from a URL, so not reported as applied.
      trackedFiltersRef.current = next.filters;
      return next.filters;
    });
  }, [searchParams, hasSizeFilter]);

  const setUrlParam = (key: string, value: string | null) => {
    const params = new URLSearchParams(window.location.search);
    if (value) params.set(key, value);
    else params.delete(key);
    window.history.replaceState(null, "", `${pathname}?${params.toString()}`);
  };

  // The URL follows typing 300 ms after the last key. A replaceState per
  // keystroke makes Next re-sync its router and re-render the page each time.
  const updateSearch = (value: string) => {
    setFilterParams((prev) => ({ ...prev, ProductName: value }));
    if (searchWriteRef.current) clearTimeout(searchWriteRef.current);
    searchWriteRef.current = setTimeout(() => {
      searchWriteRef.current = null;
      setUrlParam("ProductName", value);
    }, 300);
  };

  const updateSort = (value: SortOption) => {
    setSort(value);
    setUrlParam("sort", value !== "nouveautes" ? value : null);
  };

  const setSizes = (sizes: string[], source: FilterSource) => {
    filterSourceRef.current = source;
    setFilterParams((prev) => ({ ...prev, sizes }));
    setUrlParam("sizes", sizes.length > 0 ? sizes.join(",") : null);
  };

  // Toggles like the filter panel's own size chips, so a selection made in
  // the panel survives a tap on the bar.
  const toggleQuickSize = (size: string) => {
    setSizes(
      filterParams.sizes.includes(size)
        ? filterParams.sizes.filter((s) => s !== size)
        : [...filterParams.sizes, size],
      "quick_bar",
    );
  };

  const handleDrawerOpenChange = (open: boolean) => {
    setDrawerOpen(open);
    if (open) trackFilterButtonClick();
  };

  // Each model and each size counts once; the price range counts as one
  // filter however many of its two bounds are set.
  // FilterTool is shared with /admin, so it takes its copy as props rather
  // than reaching into a storefront catalog.
  const filterLabels = {
    filters: t("filters.title"),
    model: t("filters.model"),
    bounds: t("filters.bounds"),
    minPlaceholder: t("filters.minPlaceholder"),
    maxPlaceholder: t("filters.maxPlaceholder"),
    remove: (label: string) => t("filters.remove", { label }),
    empty: t("filters.noModel"),
    clearAll: t("filters.clearAll"),
  };

  const activeFilterCount =
    filterParams.models.length +
    filterParams.sizes.length +
    (filterParams.minPrice || filterParams.maxPrice ? 1 : 0);
  const hasActiveFilters = activeFilterCount > 0;

  const sectionTitle = (scale: SizeScale) => t(`sizeSection.${scale}`);
  const filterSizeSections = sections.map((section) => ({
    title: sectionTitle(section.scale),
    options: section.options.map((o) => ({ value: o.token, label: o.size })),
  }));
  /** "Pointure 42" — also for a selected size nothing here has in stock. */
  const describeSize = (token: string) =>
    `${sectionTitle(sizeTokenScale(token))} ${bareSize(token)}`;

  const otherMatches = (
    <OtherCatalogMatches catalogs={otherCatalogs} query={filterParams.ProductName ?? ""} />
  );

  if (initialProducts.length === 0) {
    return (
      <>
        {otherMatches}
        <EmptyCatalog kind={kind} />
      </>
    );
  }

  return (
    <div className="w-full">
      <div className="relative py-4 max-w-md">
        <Search
          className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-(--sf-muted)"
          strokeWidth={1.5}
        />
        <Input
          value={filterParams.ProductName ?? ""}
          placeholder={t("search.placeholder")}
          aria-label={t("search.label")}
          className="h-12 w-full ps-9"
          onChange={(e) => updateSearch(e.target.value)}
        />
      </div>
      {otherMatches}

      <div className="lg:grid lg:grid-cols-[240px_1fr] lg:gap-14">
        <div className="hidden lg:sticky lg:block lg:self-start" style={{ top: "calc(var(--sf-nav-offset) + 0.5rem)" }}>
          <FilterTool
            models={models}
            sizeSections={filterSizeSections}
            describeSize={describeSize}
            filterTool={filterParams}
            setfilterTool={setFilterParams}
            boundsMode="price"
            labels={filterLabels}
            accentClassName="text-(--sf-accent)"
            accentHex="var(--sf-accent)"
            mutedHex="var(--sf-muted)"
            variant="storefront"
            className=""
          />
        </div>

        <div className="min-w-0">
          {/* Sticky sub-header, sitting directly under the fixed nav — on every
              breakpoint, so the Filtres trigger stays reachable while the grid
              scrolls. `--sf-nav-offset` drops to 0 while the nav is retracted,
              so this rides up with it instead of leaving a gap. The hairline
              is mobile-only: on desktop the filter rail already separates the
              grid from the page chrome. */}
          <div
            className="sticky z-50 flex w-full items-center justify-between gap-3 border-b border-(--sf-line) bg-(--sf-bg) pb-2 pt-2 lg:border-b-0 lg:pb-4"
            style={{ top: "var(--sf-nav-offset)" }}
          >
            <h2 className="sf-heading text-start text-xl font-medium text-(--sf-text)">
              {t("count", { count: sorted.length })}
            </h2>

            <div className="flex items-center gap-1">
              <div className="hidden items-center gap-1 lg:flex">
                <Select value={sort} onValueChange={(v) => updateSort(v as SortOption)}>
                  <SelectTrigger
                    className="h-9 w-max border-none shadow-none"
                    aria-label={t("sort.label")}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="sf-portal">
                    <SelectItem value="nouveautes">{t("sort.newest")}</SelectItem>
                    <SelectItem value="prix-asc">{t("sort.priceAsc")}</SelectItem>
                    <SelectItem value="prix-desc">
                      {t("sort.priceDesc")}
                    </SelectItem>
                  </SelectContent>
                </Select>
                <ArrowDownUp className="size-4 text-(--sf-muted)" strokeWidth={1.5} />
              </div>

              <Drawer open={drawerOpen} onOpenChange={handleDrawerOpenChange}>
                <DrawerTrigger asChild>
                  <button
                    type="button"
                    className={cn(
                      "flex items-center gap-2 border border-(--sf-line) px-4 py-2 text-sm transition-colors hover:bg-(--sf-hover) lg:hidden",
                      hasActiveFilters && "font-medium text-(--sf-accent)",
                    )}
                    style={{ borderRadius: "var(--sf-radius)" }}
                  >
                    <SlidersHorizontal className="size-4" strokeWidth={1.5} />
                    {t("filters.title")}
                    {hasActiveFilters && (
                      <span
                        className="flex h-5 min-w-5 items-center justify-center bg-(--sf-accent) px-1 text-[11px] font-medium text-(--sf-accent-fg)"
                        style={{ borderRadius: "var(--sf-radius-sm)" }}
                      >
                        {activeFilterCount}
                      </span>
                    )}
                  </button>
                </DrawerTrigger>
                <DrawerContent className="sf-portal flex max-h-[88vh] flex-col">
                  <DrawerHeader className="shrink-0 border-b border-(--sf-line) px-4 pb-3">
                    <DrawerTitle className="sf-heading text-start text-lg font-medium">
                      {t("filters.title")}
                    </DrawerTitle>
                  </DrawerHeader>
                  {/* min-h-0 so this pane — not the drawer — owns the scroll,
                      keeping the "Voir les N résultats" button pinned. */}
                  <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
                    <FilterTool
                      models={models}
                      sizeSections={filterSizeSections}
                      describeSize={describeSize}
                      filterTool={filterParams}
                      setfilterTool={setFilterParams}
                      boundsMode="price"
                      labels={filterLabels}
                      accentClassName="text-(--sf-accent)"
                      accentHex="var(--sf-accent)"
                      mutedHex="var(--sf-muted)"
                      variant="storefront"
                      className="px-2"
                    />
                  </div>
                  <div className="shrink-0 border-t border-(--sf-line) p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
                    <button
                      type="button"
                      onClick={() => setDrawerOpen(false)}
                      className="w-full bg-(--sf-ink) py-4 text-sm font-medium text-(--sf-ink-fg) transition-opacity hover:opacity-90"
                      style={{ borderRadius: "var(--sf-radius)" }}
                    >
                      {t("filters.apply", { count: sorted.length })}
                    </button>
                  </div>
                </DrawerContent>
              </Drawer>
            </div>
          </div>

          {/* Mobile only: on desktop the filter rail's size section is
              already on screen beside the grid. */}
          <QuickSizeBar
            sections={sections}
            selectedSizes={filterParams.sizes}
            onToggleSize={toggleQuickSize}
            onClearSizes={() => setSizes([], "quick_bar")}
            className="pb-3 pt-2 lg:hidden"
          />

          {sorted.length === 0 ? (
            <p className="sf-body py-16 text-center text-sm text-(--sf-muted)">
              {t("empty")}
            </p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 pb-10 pt-2 md:grid-cols-3 md:gap-4">
                {visible.map((product, i) => (
                  <ProductCard
                    key={product.shoeId}
                    product={product}
                    selectedSizes={filterParams.sizes}
                    priority={i < 6}
                  />
                ))}
              </div>
              {hasMore && <div ref={sentinelRef} aria-hidden="true" className="h-px" />}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
