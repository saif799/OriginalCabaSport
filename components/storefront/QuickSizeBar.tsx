"use client";

import { cn } from "@/lib/utils";
import { useT } from "@/app/i18n/client";
import type { SizeSection } from "@/lib/storefront/catalogs";

export type QuickSizeBarProps = {
  /** One section per Size Scale in stock — the Size Filter's own sections. */
  sections: SizeSection[];
  /** Size Filter tokens. */
  selectedSizes: string[];
  onToggleSize: (token: string) => void;
  onClearSizes: () => void;
  className?: string;
};

/**
 * A one-tap size row above the catalog grid, so a customer can narrow the
 * list to their size without opening the filter drawer. It edits the same
 * `sizes` filter the drawer does.
 */
export default function QuickSizeBar({
  sections,
  selectedSizes,
  onToggleSize,
  onClearSizes,
  className,
}: QuickSizeBarProps) {
  const { t } = useT("catalog");

  if (sections.length === 0) return null;

  const hasSelected = selectedSizes.length > 0;
  const sectionLabel = (section: SizeSection) => t(`sizeSection.${section.scale}`);
  const labelClassName =
    "sf-heading block pb-1.5 text-start text-xs font-semibold uppercase tracking-[0.1em] text-(--sf-muted)";
  // A lone section is labelled outside the scrolling row, so the label follows
  // the page's direction and never scrolls away.
  const single = sections.length === 1;

  return (
    <div className={cn("w-full", className)}>
      {single && <span className={labelClassName}>{sectionLabel(sections[0])}</span>}

      {/* Sizes are Latin script, so the row reads left-to-right in /ar too. */}
      <div className="sf-scrollbar-hide flex items-stretch gap-3 overflow-x-auto" dir="ltr">
        {sections.map((section, i) => {
          const label = sectionLabel(section);
          return (
            <div
              key={section.scale}
              className={cn(
                "flex shrink-0 flex-col",
                i > 0 && "border-s border-(--sf-line) ps-3",
              )}
            >
              {!single && (
                <span dir="auto" className={labelClassName}>
                  {label}
                </span>
              )}
              <div className="flex items-center gap-1.5 py-1" role="group" aria-label={label}>
                {/* One "all" for the whole bar, ahead of the first section. */}
                {i === 0 && (
                  <button
                    type="button"
                    onClick={onClearSizes}
                    data-active={!hasSelected}
                    aria-pressed={!hasSelected}
                    className="sf-chip h-9 min-w-9 shrink-0 px-3 text-xs font-medium"
                  >
                    {t("quickSize.all")}
                  </button>
                )}

                {section.options.map(({ token, size }) => {
                  const isActive = selectedSizes.includes(token);
                  return (
                    <button
                      key={token}
                      type="button"
                      onClick={() => onToggleSize(token)}
                      data-active={isActive}
                      aria-pressed={isActive}
                      className="sf-chip h-9 min-w-9 shrink-0 px-2.5 text-xs font-medium"
                    >
                      {size}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
