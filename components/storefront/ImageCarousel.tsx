"use client";

import type React from "react";
import { useRef, useState } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Ltr from "./Ltr";
import { useT } from "@/app/i18n/client";
import type { Kind } from "@/lib/catalog/kinds";

type ImageRow = { url: string; altText: string | null };

/**
 * The product page gallery (Original Zone; styles in
 * components/zone-final/zf-product.css): the main photo on a square stone
 * plate, thumbnails in a row under it on a phone and a rail at its start side
 * from lg up, where the whole block goes sticky (the page grid does that).
 *
 * The main plate is a native scroll-snap track, so a swipe follows the finger
 * and arrows and thumbnails glide to their photo (DESIGN.md, Motion).
 *
 * Photos are `object-contain`: product photography is never cropped on the
 * product page (only cards crop). The active thumbnail is an ink frame, no
 * scale or overlay; hovering a thumbnail scrubs the main photo.
 *
 * `stamp` (the authenticity stamp) is pinned to the plate's top-start corner.
 * Below lg, where there is no rail, a quiet "2 / 5" in the bottom-end corner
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
  const trackRef = useRef<HTMLDivElement>(null);
  const targetIndex = useRef<number | null>(null);
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  const markFailed = (url: string) =>
    setFailed((prev) => (prev.has(url) ? prev : new Set(prev).add(url)));

  const stampSlot = stamp ? <div className="zf-gal-stamp">{stamp}</div> : null;
  const fallback = (
    <div className="zf-gal-fallback">
      <Ltr>{productName}</Ltr>
    </div>
  );

  if (images.length === 0) {
    return (
      <div className="zf-gal">
        <div className="zf-gal-main">
          {fallback}
          {stampSlot}
        </div>
      </div>
    );
  }

  const many = images.length > 1;

  // RTL tracks count scrollLeft downwards from zero.
  const goTo = (index: number) => {
    const track = trackRef.current;
    setActiveIndex(index);
    if (!track) return;
    const sign = getComputedStyle(track).direction === "rtl" ? -1 : 1;
    const left = sign * index * track.clientWidth;
    if (Math.abs(track.scrollLeft - left) < 1) return;
    targetIndex.current = index;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.scrollTo({ left, behavior: still ? "auto" : "smooth" });
  };

  // Follows a swipe. While a glide asked for by goTo() is still running, the
  // photos it passes over are ignored, so the thumbnails don't flicker.
  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const { scrollLeft, clientWidth, children } = e.currentTarget;
    const position = Math.abs(scrollLeft) / clientWidth;
    Array.from(children as HTMLCollectionOf<HTMLElement>).forEach((slide, i) => {
      slide.style.setProperty("--off", String(Math.min(1, Math.abs(position - i))));
    });
    const index = Math.round(position);
    if (targetIndex.current !== null && targetIndex.current !== index) return;
    targetIndex.current = null;
    setActiveIndex(index);
  };

  // A finger or a wheel takes over from a running glide.
  const release = () => {
    targetIndex.current = null;
  };

  return (
    <div className="zf-gal" data-thumbs={many || undefined}>
      <div className="zf-gal-main">
        <div
          ref={trackRef}
          className="zf-gal-track"
          tabIndex={-1}
          onScroll={handleScroll}
          onTouchStart={release}
          onWheel={release}
        >
          {images.map((img, idx) => (
            <div
              key={img.url}
              className="zf-gal-slide"
              style={{ "--off": idx === 0 ? 0 : 1 } as React.CSSProperties}
            >
              {failed.has(img.url) ? (
                fallback
              ) : (
                <Image
                  src={img.url}
                  alt={img.altText ?? t("carousel.altFallback", { context: kind, name: productName })}
                  fill
                  sizes="(max-width: 1023px) 100vw, 55vw"
                  priority={idx === 0}
                  // The neighbours are fetched before a swipe reveals them.
                  loading={idx !== 0 && Math.abs(idx - activeIndex) <= 1 ? "eager" : undefined}
                  onError={() => markFailed(img.url)}
                />
              )}
            </div>
          ))}
        </div>
        {stampSlot}
        {many && (
          <>
            {/* Position, below lg only: the rail says it above. Decorative for
                assistive tech — the thumbnails carry aria-pressed. */}
            <span aria-hidden="true" className="zf-gal-count">
              <Ltr>
                {activeIndex + 1} / {images.length}
              </Ltr>
            </span>
            <button
              type="button"
              onClick={() => goTo((activeIndex - 1 + images.length) % images.length)}
              className="zf-gal-nav zf-gal-prev"
              aria-label={t("carousel.previous")}
            >
              <ChevronLeft className="size-4" strokeWidth={1.5} aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => goTo((activeIndex + 1) % images.length)}
              className="zf-gal-nav zf-gal-next"
              aria-label={t("carousel.next")}
            >
              <ChevronRight className="size-4" strokeWidth={1.5} aria-hidden />
            </button>
          </>
        )}
      </div>

      {many && (
        <div className="zf-gal-thumbs">
          {images.map((img, idx) => (
            <button
              key={img.url}
              type="button"
              aria-label={t("carousel.goTo", { index: idx + 1 })}
              aria-pressed={idx === activeIndex}
              onClick={() => goTo(idx)}
              onMouseEnter={() => goTo(idx)}
              onFocus={() => goTo(idx)}
              className="zf-gal-thumb"
            >
              {/* A failed thumbnail leaves its empty stone tile. */}
              {!failed.has(img.url) && (
                <Image
                  src={img.url}
                  alt=""
                  width={80}
                  height={80}
                  onError={() => markFailed(img.url)}
                />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
