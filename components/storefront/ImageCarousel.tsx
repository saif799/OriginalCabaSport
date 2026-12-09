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
  const touchStartX = useRef<number | null>(null);
  const touchDeltaX = useRef(0);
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

  const active = images[activeIndex];
  const many = images.length > 1;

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
    <div className="zf-gal" data-thumbs={many || undefined}>
      <div
        className="zf-gal-main"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {failed.has(active.url) ? (
          fallback
        ) : (
          <Image
            src={active.url}
            alt={active.altText ?? t("carousel.altFallback", { context: kind, name: productName })}
            fill
            sizes="(max-width: 1023px) 100vw, 55vw"
            priority
            onError={() => markFailed(active.url)}
          />
        )}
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
              onClick={() => setActiveIndex((i) => (i - 1 + images.length) % images.length)}
              className="zf-gal-nav zf-gal-prev"
              aria-label={t("carousel.previous")}
            >
              <ChevronLeft className="size-4" strokeWidth={1.5} aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => setActiveIndex((i) => (i + 1) % images.length)}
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
              onClick={() => setActiveIndex(idx)}
              onMouseOver={() => setActiveIndex(idx)}
              onFocus={() => setActiveIndex(idx)}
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
