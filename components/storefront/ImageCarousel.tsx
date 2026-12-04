"use client";

import type React from "react";
import { useRef, useState } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight } from "lucide-react";
import ProductMedia from "./ProductMedia";
import Ltr from "./Ltr";
import { cn } from "@/lib/utils";
import { useT } from "@/app/i18n/client";
import type { Kind } from "@/lib/catalog/kinds";

type ImageRow = { url: string; altText: string | null };

/**
 * Design system §6 — thumbnail strip + main image.
 *
 * Layout flips from thumbs-above / image-below on mobile to thumbs-left /
 * image-right at lg:, where the block goes sticky. Both the thumbnails and the
 * main image use `object-contain`: product photography is never cropped on the
 * product page (only cards crop).
 *
 * Active thumbnail is signalled purely by border weight + the border going to
 * pure black — no scale, no opacity, no overlay, no accent colour. Hovering a
 * thumbnail scrubs the main image, matching the reference behaviour.
 *
 * `stamp` (the authenticity stamp) is pinned to the plate's top-start corner.
 * Below lg, where there are no arrows, a quiet "2 / 5" in the bottom-end corner
 * says where the swipe has got to. A photo that fails to load leaves the bare
 * plate with the product name on it rather than the browser's broken icon.
 */
export default function ImageCarousel({
  images,
  productName,
  kind,
  stamp,
}: {
  images: ImageRow[];
  productName: string;
  /** Words the fallback alt text. */
  kind: Kind;
  /** Pinned to the main plate's top-start corner. */
  stamp?: React.ReactNode;
}) {
  const { t } = useT("product");
  const [activeIndex, setActiveIndex] = useState(0);
  const touchStartX = useRef<number | null>(null);
  const touchDeltaX = useRef(0);
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  const markFailed = (url: string) =>
    setFailed((prev) => (prev.has(url) ? prev : new Set(prev).add(url)));

  const stampSlot = stamp ? (
    <div className="pointer-events-none absolute start-3 top-3 z-10 flex">{stamp}</div>
  ) : null;

  if (images.length === 0) {
    return (
      <div className="relative">
        <ProductMedia
          imageUrl={null}
          imageAlt={productName}
          label={productName}
          fit="contain"
          priority
        />
        {stampSlot}
      </div>
    );
  }

  const active = images[activeIndex];

  const SWIPE_THRESHOLD = 40;

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
    touchDeltaX.current = 0;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    touchDeltaX.current = e.touches[0].clientX - touchStartX.current;
  };

  const handleTouchEnd = () => {
    if (touchStartX.current === null) return;
    if (touchDeltaX.current > SWIPE_THRESHOLD) {
      setActiveIndex((i) => (i - 1 + images.length) % images.length);
    } else if (touchDeltaX.current < -SWIPE_THRESHOLD) {
      setActiveIndex((i) => (i + 1) % images.length);
    }
    touchStartX.current = null;
    touchDeltaX.current = 0;
  };

  return (
    <div className="lg:sticky lg:top-24 lg:flex lg:flex-row-reverse lg:items-start lg:gap-3">
      {/* Main image */}
      <div
        className="relative w-full touch-pan-y overflow-hidden bg-(--sf-surface)"
        style={{ aspectRatio: "var(--sf-media-ratio)", borderRadius: "var(--sf-radius-media)" }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {failed.has(active.url) ? (
          <div className="flex h-full w-full items-center justify-center">
            <span className="sf-heading px-3 text-center text-xs font-normal text-(--sf-muted)">
              {productName}
            </span>
          </div>
        ) : (
          <Image
            src={active.url}
            alt={active.altText ?? t("carousel.altFallback", { context: kind, name: productName })}
            fill
            className="object-contain"
            sizes="(max-width: 768px) 100vw, 50vw"
            priority
            onError={() => markFailed(active.url)}
          />
        )}
        {stampSlot}
        {images.length > 1 && (
          <>
            {/* Position, below lg only: the arrows and the rail say it above.
                Decorative for assistive tech — the thumbnails carry
                aria-pressed. */}
            <span
              aria-hidden="true"
              className="sf-body absolute end-3 bottom-3 text-xs font-normal tabular-nums text-(--sf-text) lg:hidden"
            >
              <Ltr>
                {activeIndex + 1} / {images.length}
              </Ltr>
            </span>
            <button
              type="button"
              onClick={() => setActiveIndex((i) => (i - 1 + images.length) % images.length)}
              className="sf-float absolute start-3 top-1/2 hidden -translate-y-1/2 p-2 md:block"
              aria-label={t("carousel.previous")}
            >
              {/* Directional glyph, not layout: mirrored in RTL. */}
              <ChevronLeft className="h-4 w-4 rtl:-scale-x-100" strokeWidth={1.5} />
            </button>
            <button
              type="button"
              onClick={() => setActiveIndex((i) => (i + 1) % images.length)}
              className="sf-float absolute end-3 top-1/2 hidden -translate-y-1/2 p-2 md:block"
              aria-label={t("carousel.next")}
            >
              <ChevronRight className="h-4 w-4 rtl:-scale-x-100" strokeWidth={1.5} />
            </button>
          </>
        )}
      </div>

      {/* Thumbnail strip — horizontal above the image on mobile, a vertical
       * rail to the left of it at lg:. */}
      {images.length > 1 && (
        <div className="relative order-first lg:order-none lg:shrink-0">
          <div className="sf-scrollbar-hide flex gap-2 overflow-x-auto pb-1 pt-3 lg:flex-col lg:overflow-visible lg:pt-0">
            {images.map((img, idx) => {
              const isActive = idx === activeIndex;
              return (
                <button
                  key={img.url}
                  type="button"
                  aria-label={t("carousel.goTo", { index: idx + 1 })}
                  aria-pressed={isActive}
                  onClick={() => setActiveIndex(idx)}
                  onMouseOver={() => setActiveIndex(idx)}
                  onFocus={() => setActiveIndex(idx)}
                  className={cn(
                    "aspect-square w-16 shrink-0 overflow-hidden border border-(--sf-line) bg-(--sf-surface) lg:w-20",
                    isActive && "border-[1.5px] border-(--sf-text) lg:border-2",
                  )}
                  style={{ borderRadius: "var(--sf-radius-sm)" }}
                >
                  {/* A failed thumbnail leaves its empty surface tile. */}
                  {!failed.has(img.url) && (
                    <Image
                      src={img.url}
                      alt=""
                      width={80}
                      height={80}
                      className="h-full w-full object-contain"
                      onError={() => markFailed(img.url)}
                    />
                  )}
                </button>
              );
            })}
          </div>
          {/* Affordance for the horizontally scrollable strip on mobile. */}
          <div className="pointer-events-none absolute bottom-0 end-0 top-0 w-10 bg-gradient-to-l from-(--sf-bg) to-transparent rtl:bg-gradient-to-r lg:hidden" />
        </div>
      )}
    </div>
  );
}
