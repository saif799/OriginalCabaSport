"use client";

import { useEffect } from "react";

/**
 * Eases things into place as they are reached (DESIGN.md, Motion). It only
 * touches what is below the fold, and never hides it, so nothing on screen
 * jumps and a page without script is simply still. The motion itself is CSS
 * ([data-slidein] in zone-final.css).
 */
const TARGETS = "[data-zf] :is(.zf-h2, .zf-cats > li > a, .zf-grid > li > a, .zf-std)";
const STAGGER_MS = 40;

export default function ZfSlideIn({
  /** Changes when more targets may have appeared (the Catalog's next batch). */
  scan,
}: {
  scan?: number;
}) {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // Starts a little before a thing shows, so it has all but settled once seen.
    const io = new IntersectionObserver((entries) => {
      let k = 0;
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const el = e.target as HTMLElement;
        // Jumped past and now met from above: just be in place.
        if (e.boundingClientRect.top < 0) el.style.transition = "none";
        else el.style.transitionDelay = `${Math.min(k++, 3) * STAGGER_MS}ms`;
        el.dataset.slidein = "in";
        io.unobserve(el);
      }
    }, { rootMargin: "0px 0px 12% 0px" });

    for (const el of document.querySelectorAll<HTMLElement>(TARGETS)) {
      if (el.dataset.slidein === "in") continue;
      if (el.dataset.slidein !== "wait") {
        if (el.getBoundingClientRect().top < window.innerHeight) continue;
        el.dataset.slidein = "wait";
      }
      io.observe(el);
    }
    return () => io.disconnect();
  }, [scan]);

  return null;
}
