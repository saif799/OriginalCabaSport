"use client";

import { cn } from "@/lib/utils";
import { useT } from "@/app/i18n/client";

export type QuickSizeBarProps = {
  /** In-stock sizes, ascending. */
  sizes: number[];
  selectedSizes: number[];
  onToggleSize: (size: number) => void;
  onClearSizes: () => void;
  className?: string;
};

/**
 * A one-tap size row above the catalog grid, so a customer can narrow the
 * list to their size without opening the filter drawer. It edits the same
 * `sizes` filter the drawer does.
 */
export default function QuickSizeBar({
  sizes,
  selectedSizes,
  onToggleSize,
  onClearSizes,
  className,
}: QuickSizeBarProps) {
  const { t } = useT("catalog");

  if (sizes.length === 0) return null;

  const hasSelected = selectedSizes.length > 0;

  return (
    <div className={cn("w-full", className)}>
      <span className="sf-heading block pb-1.5 text-xs font-semibold uppercase tracking-[0.1em] text-(--sf-muted)">
        {t("quickSize.label")}
      </span>

      {/* Sizes are numbers, so the row reads left-to-right in /ar too. */}
      <div
        className="sf-scrollbar-hide flex items-center gap-1.5 overflow-x-auto py-1"
        dir="ltr"
        role="group"
        aria-label={t("quickSize.label")}
      >
        <button
          type="button"
          onClick={onClearSizes}
          data-active={!hasSelected}
          aria-pressed={!hasSelected}
          className="sf-chip h-9 min-w-9 shrink-0 px-3 text-xs font-medium"
        >
          {t("quickSize.all")}
        </button>

        {sizes.map((size) => {
          const isActive = selectedSizes.includes(size);
          return (
            <button
              key={size}
              type="button"
              onClick={() => onToggleSize(size)}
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
}
