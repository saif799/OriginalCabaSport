"use client";

import Link from "next/link";
import { Pause, Play } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { BgTransition, gradientCss, type Gradient, type TransitionMode } from "./bgTransition";
import type { Look } from "../review";
import {
  BASKET_BGS,
  ZFA_SHADOW_SRC,
  ZFA_SLIDES,
  type BasketPhoto,
  type BasketTilt,
  type BasketVariant,
  type ZfaSlide,
} from "./slides";
import "./airzone.css";

/**
 * REVIEW ONLY — the look switch's "Airzone" hero for /zone-final. A fork of
 * components/storefront/hero-airzone/AirzoneHero.tsx (which /hero-airzone
 * keeps using unchanged) that:
 *   - speaks the page's type (--oz-display for the word, --oz-ui for copy)
 *     instead of IBM Plex Mono, so the review switch's Display type row
 *     reaches it too;
 *   - centres each shoe on the stage (see slides.ts);
 *   - plays one of three transitions, read live from the page root's
 *     data-zf-motion at every slide change: glitch, liquid or bloom. Each
 *     moves both the WebGL background and the layers;
 *   - lets the look switch restyle the BASKET slide in place: all of its
 *     photos are drawn and CSS shows the one data-zf-bphoto names, size and
 *     tilt are CSS custom properties off data-zf-bsize / data-zf-btilt (see
 *     airzone.css), and its background follows data-zf-bbg, live while it is
 *     showing (a MutationObserver on the page root);
 *   - draws the word in one of the look switch's word styles
 *     (data-zf-wordstyle: split, outline, ghost, invert, echo, marquee,
 *     vertical, corner). All of it is CSS (airzone.css, "word styles"): the
 *     back layer always carries Echo's repeats and Marquee's ticker, hidden
 *     unless picked, so a change in the panel restyles in place.
 */

type Props = {
  /** Visually hidden h1: the localised, keyword-bearing sentence. */
  title: string;
  eyebrow: string;
  /** Each category's button: the slide showing picks its own. */
  ctas: Record<ZfaSlide["category"], { label: string; href: string }>;
  dir: "ltr" | "rtl";
  prevLabel: string;
  nextLabel: string;
  pauseLabel: string;
  playLabel: string;
  /** The server's idea of the mode, for the first paint. */
  initialMode: TransitionMode;
  /** The server's idea of the BASKET slide's photo and background, until the root's attributes can be read. */
  initialBasket: { photo: Look["bphoto"]; bg: Look["bbg"] };
};

type Role = "back" | "shadow" | "shoe" | "front" | "copy";
const ROLES: Role[] = ["back", "shadow", "shoe", "front", "copy"];

const POWER2 = "cubic-bezier(0.645, 0.045, 0.355, 1)";
const POWER3 = "cubic-bezier(0.76, 0, 0.24, 1)";
const EXPO_OUT = "cubic-bezier(0.16, 1, 0.3, 1)";
const QUART_IN = "cubic-bezier(0.5, 0, 0.75, 0)";

const INTRO_FROM: Gradient = { angle: 45, from: [7, 7, 9], to: [7, 7, 9] };
/** The reference locks navigation for a second after each change. */
const COOLDOWN_MS = 1000;
/** How long a slide rests before the next one. */
const AUTOPLAY_MS = 6000;
const OFF = "130vw";

type Move = { kf: Keyframe[]; ms: number; delay?: number; easing: string };
type Choreo = {
  bgMs: number;
  /** When the incoming slide starts, after the outgoing one begins leaving. */
  inDelay: number;
  in: Record<Role, Move>;
  out: Record<Role, Move>;
};

const COPY_IN: Move = {
  kf: [
    { transform: "translateY(105%)", opacity: 0 },
    { transform: "translateY(0)", opacity: 1 },
  ],
  ms: 1100,
  delay: 120,
  easing: POWER3,
};
const COPY_OUT: Move = {
  kf: [
    { transform: "translateY(0)", opacity: 1 },
    { transform: "translateY(-105%)", opacity: 0 },
  ],
  ms: 700,
  easing: POWER3,
};

const slideX = (from: string, to: string, ms: number, easing: string): Move => ({
  kf: [{ transform: `translateX(${from})` }, { transform: `translateX(${to})` }],
  ms,
  easing,
});

/** Glitch flights: a touch quicker than the reference (1300 / 800). */
const GLITCH_IN_MS = 1050;
const GLITCH_OUT_MS = 650;

const CHOREO: Record<TransitionMode, Choreo> = {
  // The reference's crossing flights; the word lands with a short tear (see
  // tear() below), echoing the background.
  glitch: {
    bgMs: 1150,
    inDelay: 220,
    in: {
      shoe: slideX(`-${OFF}`, "0", GLITCH_IN_MS, POWER2),
      shadow: slideX(`-${OFF}`, "0", GLITCH_IN_MS, POWER2),
      back: slideX(OFF, "0", GLITCH_IN_MS, POWER2),
      front: slideX(OFF, "0", GLITCH_IN_MS, POWER2),
      copy: COPY_IN,
    },
    out: {
      shoe: slideX("0", OFF, GLITCH_OUT_MS, POWER3),
      shadow: slideX("0", OFF, GLITCH_OUT_MS, POWER3),
      back: slideX("0", `-${OFF}`, GLITCH_OUT_MS, POWER3),
      front: slideX("0", `-${OFF}`, GLITCH_OUT_MS, POWER3),
      copy: COPY_OUT,
    },
  },
  // Everything rises out of the flood and sinks away ahead of it.
  liquid: {
    bgMs: 1600,
    inDelay: 380,
    in: {
      shoe: {
        kf: [
          { transform: "translateY(16%) scale(1.06)", opacity: 0 },
          { transform: "translateY(0) scale(1)", opacity: 1 },
        ],
        ms: 1300,
        delay: 140,
        easing: EXPO_OUT,
      },
      shadow: {
        kf: [
          { transform: "scaleX(0.5)", opacity: 0 },
          { transform: "scaleX(1)", opacity: 1 },
        ],
        ms: 1200,
        delay: 260,
        easing: EXPO_OUT,
      },
      back: {
        kf: [
          { transform: "translateY(7%)", opacity: 0, filter: "blur(16px)" },
          { transform: "translateY(0)", opacity: 1, filter: "blur(0px)" },
        ],
        ms: 1100,
        easing: EXPO_OUT,
      },
      front: {
        kf: [
          { transform: "translateY(9%)", opacity: 0, filter: "blur(16px)" },
          { transform: "translateY(0)", opacity: 1, filter: "blur(0px)" },
        ],
        ms: 1100,
        delay: 90,
        easing: EXPO_OUT,
      },
      copy: COPY_IN,
    },
    out: {
      shoe: {
        kf: [
          { transform: "translateY(0) scale(1)", opacity: 1 },
          { transform: "translateY(-9%) scale(0.96)", opacity: 0 },
        ],
        ms: 650,
        easing: QUART_IN,
      },
      shadow: { kf: [{ opacity: 1 }, { opacity: 0 }], ms: 400, easing: QUART_IN },
      back: {
        kf: [
          { transform: "translateY(0)", opacity: 1, filter: "blur(0px)" },
          { transform: "translateY(-6%)", opacity: 0, filter: "blur(12px)" },
        ],
        ms: 600,
        easing: QUART_IN,
      },
      front: {
        kf: [
          { transform: "translateY(0)", opacity: 1, filter: "blur(0px)" },
          { transform: "translateY(-8%)", opacity: 0, filter: "blur(12px)" },
        ],
        ms: 600,
        easing: QUART_IN,
      },
      copy: COPY_OUT,
    },
  },
  // The shoe opens with the ring from the centre; the word closes in on it
  // from either side of the outline.
  bloom: {
    bgMs: 1400,
    inDelay: 220,
    in: {
      shoe: {
        kf: [
          { transform: "scale(0.7) rotate(-9deg)", opacity: 0 },
          { transform: "scale(1) rotate(0deg)", opacity: 1 },
        ],
        ms: 1250,
        delay: 180,
        easing: EXPO_OUT,
      },
      shadow: {
        kf: [
          { transform: "scale(0.4)", opacity: 0 },
          { transform: "scale(1)", opacity: 1 },
        ],
        ms: 1200,
        delay: 260,
        easing: EXPO_OUT,
      },
      back: {
        kf: [
          { transform: "scale(1.35)", opacity: 0 },
          { transform: "scale(1)", opacity: 1 },
        ],
        ms: 1150,
        delay: 80,
        easing: EXPO_OUT,
      },
      front: {
        kf: [
          { transform: "scale(0.82)", opacity: 0 },
          { transform: "scale(1)", opacity: 1 },
        ],
        ms: 1150,
        delay: 160,
        easing: EXPO_OUT,
      },
      copy: COPY_IN,
    },
    out: {
      shoe: {
        kf: [
          { transform: "scale(1)", opacity: 1 },
          { transform: "scale(1.14)", opacity: 0 },
        ],
        ms: 550,
        easing: QUART_IN,
      },
      shadow: { kf: [{ opacity: 1 }, { opacity: 0 }], ms: 350, easing: QUART_IN },
      back: {
        kf: [
          { transform: "scale(1)", opacity: 1 },
          { transform: "scale(0.88)", opacity: 0 },
        ],
        ms: 550,
        easing: QUART_IN,
      },
      front: {
        kf: [
          { transform: "scale(1)", opacity: 1 },
          { transform: "scale(1.12)", opacity: 0 },
        ],
        ms: 550,
        easing: QUART_IN,
      },
      copy: COPY_OUT,
    },
  },
};

const MODES: readonly TransitionMode[] = ["glitch", "liquid", "bloom"];
/** The Echo word style's outlined repeats, in rows above (-) and below (+) the word. */
const ECHO_ROWS = [-2, -1, 1, 2] as const;
/** The Marquee word style's copies: two identical halves of six, so the loop is seamless. */
const MARQUEE_TICKS = Array.from({ length: 12 }, (_, k) => k);
/** How long a background picked in the look switch takes to arrive while BASKET is showing. */
const BASKET_BG_MS = 900;

type Geo = { w: number; h: number; x: number; y: number };
type ShadowGeo = { w: number; x: number; lift: number };

function shoeVars(g: { desktop: Geo; phone: Geo }): CSSProperties {
  return {
    ["--d-w" as string]: g.desktop.w,
    ["--d-h" as string]: g.desktop.h,
    ["--d-x" as string]: g.desktop.x,
    ["--d-y" as string]: g.desktop.y,
    ["--m-w" as string]: g.phone.w,
    ["--m-h" as string]: g.phone.h,
    ["--m-x" as string]: g.phone.x,
    ["--m-y" as string]: g.phone.y,
  } as CSSProperties;
}

function shadowVars(sh: { desktop: ShadowGeo; phone: ShadowGeo }): CSSProperties {
  return {
    ["--d-w" as string]: sh.desktop.w,
    ["--d-x" as string]: sh.desktop.x,
    ["--d-lift" as string]: sh.desktop.lift,
    ["--m-w" as string]: sh.phone.w,
    ["--m-x" as string]: sh.phone.x,
    ["--m-lift" as string]: sh.phone.lift,
  } as CSSProperties;
}

/** Custom-property-safe names for the tilt values ("-20" -> tn20). */
const TILT_VAR: Record<BasketTilt, string> = { "-20": "tn20", "-10": "tn10", "0": "t0", "10": "tp10", "20": "tp20" };

/**
 * One BASKET photo's extra inline custom properties, shared by its shoe box
 * and its shadow: its box width, Large's offset, and every tilt's pose
 * (airzone.css picks the one data-zf-btilt names).
 */
function basketVars(v: BasketVariant): CSSProperties {
  const vars: Record<string, number> = {
    "--d-bw": v.desktop.w,
    "--m-bw": v.phone.w,
    "--d-gx": v.grow.desktop.x,
    "--d-gy": v.grow.desktop.y,
    "--m-gx": v.grow.phone.x,
    "--m-gy": v.grow.phone.y,
  };
  for (const tilt of Object.keys(v.poses) as BasketTilt[]) {
    const p = v.poses[tilt];
    const t = TILT_VAR[tilt];
    vars[`--${t}-fitd`] = p.fitD;
    vars[`--${t}-fitm`] = p.fitM;
    vars[`--${t}-cx`] = p.cx;
    vars[`--${t}-cy`] = p.cy;
    vars[`--${t}-hb`] = p.hb;
    vars[`--${t}-mx`] = p.mx;
  }
  return vars as CSSProperties;
}

function ArrowIcon() {
  return (
    <svg viewBox="0 0 40 16.5" aria-hidden="true" focusable="false">
      <polygon points="9,16.5 0.4,8.6 0,8.2 0.4,7.9 9,0 9.5,0.5 1.5,7.9 40,7.9 40,8.6 1.5,8.6 9.5,16" />
    </svg>
  );
}

export default function ZfAirzone({
  title,
  eyebrow,
  ctas,
  dir,
  prevLabel,
  nextLabel,
  pauseLabel,
  playLabel,
  initialMode,
  initialBasket,
}: Props) {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const bg = useRef<BgTransition | null>(null);
  const anims = useRef<Map<number, Animation[]>>(new Map());
  const [active, setActive] = useState(0);
  const shown = useRef<number | null>(null);
  const lockedUntil = useRef(0);
  /** Autoplay: whether motion is allowed, and the three things that hold it. */
  const [autoplay, setAutoplay] = useState(false);
  const [paused, setPaused] = useState(false);
  const [focused, setFocused] = useState(false);
  const [seen, setSeen] = useState(true);

  /** The mode the look switch holds right now (it can change between slides). */
  const mode = useCallback((): TransitionMode => {
    const v = root.current?.closest("[data-zf]")?.getAttribute("data-zf-motion");
    return (MODES as readonly string[]).includes(v ?? "") ? (v as TransitionMode) : initialMode;
  }, [initialMode]);

  /** A slide's background; BASKET's is whichever the look switch holds right now. */
  const slideBg = useCallback(
    (i: number): Gradient => {
      if (ZFA_SLIDES[i].id !== "basket") return ZFA_SLIDES[i].bg;
      const v = root.current?.closest("[data-zf]")?.getAttribute("data-zf-bbg") ?? "";
      return v in BASKET_BGS ? BASKET_BGS[v as keyof typeof BASKET_BGS] : BASKET_BGS[initialBasket.bg];
    },
    [initialBasket.bg],
  );

  const el = useCallback(
    (i: number, role: Role, sel = "[data-enter]"): HTMLElement | null =>
      root.current?.querySelector<HTMLElement>(`[data-slide="${i}"][data-role="${role}"] ${sel}`) ?? null,
    [],
  );
  const layers = useCallback(
    (i: number): HTMLElement[] =>
      Array.from(root.current?.querySelectorAll<HTMLElement>(`[data-slide="${i}"][data-role]`) ?? []),
    [],
  );

  const clear = useCallback((i: number) => {
    anims.current.get(i)?.forEach((a) => a.cancel());
    anims.current.delete(i);
  }, []);

  /** Glitch only: the word tears sideways once as it lands, with a chroma split. */
  const tear = useCallback(
    (i: number, at: number, list: Animation[]) => {
      const pos = el(i, "front", ".zfa-word-pos");
      const posBack = el(i, "back", ".zfa-word-pos");
      const word = el(i, "back", ".zfa-word--back");
      const jitter: Keyframe[] = [
        { translate: "0 0" },
        { translate: "-20px 0", offset: 0.12 },
        { translate: "13px 0", offset: 0.25 },
        { translate: "-9px 0", offset: 0.4 },
        { translate: "6px 0", offset: 0.55 },
        { translate: "-3px 0", offset: 0.75 },
        { translate: "0 0" },
      ];
      const opts: KeyframeAnimationOptions = { duration: 380, delay: at, easing: "steps(8, end)" };
      if (pos) list.push(pos.animate(jitter, opts));
      if (posBack) list.push(posBack.animate(jitter, { ...opts, delay: at + 30 }));
      if (word)
        list.push(
          word.animate(
            [
              { textShadow: "-10px 0 rgb(255 0 90 / 0.85), 10px 0 rgb(0 230 255 / 0.85)" },
              { textShadow: "4px 0 rgb(255 0 90 / 0.6), -4px 0 rgb(0 230 255 / 0.6)", offset: 0.35 },
              { textShadow: "-2px 0 rgb(255 0 90 / 0.4), 2px 0 rgb(0 230 255 / 0.4)", offset: 0.65 },
              { textShadow: "0 0 rgb(255 0 90 / 0), 0 0 rgb(0 230 255 / 0)" },
            ],
            { duration: 520, delay: at, easing: "linear" },
          ),
        );
    },
    [el],
  );

  const playIn = useCallback(
    (i: number, delay: number, m: TransitionMode) => {
      clear(i);
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const list: Animation[] = [];
      for (const l of layers(i)) l.dataset.on = "1";
      for (const role of ROLES) {
        const node = el(i, role);
        if (!node) continue;
        const mv = CHOREO[m].in[role];
        list.push(
          node.animate(mv.kf, {
            duration: reduced ? 0 : mv.ms,
            delay: reduced ? 0 : delay + (mv.delay ?? 0),
            easing: mv.easing,
            fill: "both",
          }),
        );
      }
      if (m === "glitch" && !reduced) tear(i, delay + GLITCH_IN_MS - 160, list);
      anims.current.set(i, list);
    },
    [clear, el, layers, tear],
  );

  const playOut = useCallback(
    (i: number, m: TransitionMode) => {
      clear(i);
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const list: Animation[] = [];
      for (const role of ROLES) {
        const node = el(i, role);
        if (!node) continue;
        const mv = CHOREO[m].out[role];
        list.push(node.animate(mv.kf, { duration: reduced ? 0 : mv.ms, easing: mv.easing, fill: "forwards" }));
      }
      anims.current.set(i, list);
      // Hide the slide once every layer has left, unless it was brought back.
      Promise.all(list.map((a) => a.finished))
        .then(() => {
          if (anims.current.get(i) !== list) return;
          for (const l of layers(i)) l.dataset.on = "0";
          clear(i);
        })
        .catch(() => {});
    },
    [clear, el, layers],
  );

  // The WebGL background. Created once; a failure leaves the CSS gradient.
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const t = new BgTransition(c, INTRO_FROM);
    if (!t.ok) {
      c.style.display = "none";
      root.current?.style.setProperty("--zfa-bg", gradientCss(slideBg(0)));
      return;
    }
    bg.current = t;
    t.start(slideBg(0), 1900, mode());
    const ro = new ResizeObserver(() => t.resize());
    ro.observe(c);
    return () => {
      ro.disconnect();
      t.destroy();
      bg.current = null;
    };
  }, [mode, slideBg]);

  // The look switch's Basket background: carry the picture into the new one
  // when it changes while BASKET is the slide showing (otherwise the next
  // arrival at BASKET picks it up through slideBg).
  useEffect(() => {
    const host = root.current?.closest("[data-zf]");
    if (!host) return;
    let last = host.getAttribute("data-zf-bbg");
    const mo = new MutationObserver(() => {
      const now = host.getAttribute("data-zf-bbg");
      if (now === last) return;
      last = now;
      const i = shown.current;
      if (i === null || ZFA_SLIDES[i].id !== "basket") return;
      const g = slideBg(i);
      bg.current?.start(g, BASKET_BG_MS, mode());
      root.current?.style.setProperty("--zfa-bg", gradientCss(g));
    });
    mo.observe(host, { attributes: true, attributeFilter: ["data-zf-bbg"] });
    return () => mo.disconnect();
  }, [mode, slideBg]);

  useEffect(() => {
    shown.current = null;
  }, []);

  // Slide changes: old one leaves, background moves, new one arrives.
  useEffect(() => {
    const r = root.current;
    if (!r) return;
    const prev = shown.current;
    const m = mode();
    if (prev === null) {
      r.dataset.zfa = "run";
      playIn(active, 0, m);
    } else if (prev !== active) {
      playOut(prev, m);
      const g = slideBg(active);
      bg.current?.start(g, CHOREO[m].bgMs, m);
      r.style.setProperty("--zfa-bg", gradientCss(g));
      playIn(active, CHOREO[m].inDelay, m);
    }
    shown.current = active;
  }, [active, mode, playIn, playOut, slideBg]);

  const go = useCallback(
    (to: number) => {
      const n = ZFA_SLIDES.length;
      const next = ((to % n) + n) % n;
      const now = performance.now();
      if (next === active || now < lockedUntil.current) return;
      lockedUntil.current = now + COOLDOWN_MS;
      setActive(next);
    },
    [active],
  );
  const step = useCallback((d: number) => go(active + d), [active, go]);

  // Autoplay only with motion allowed, and only while the hero is being looked at.
  useEffect(() => {
    const r = root.current;
    if (!r || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setAutoplay(true);
    let onScreen = true;
    const update = () => setSeen(onScreen && !document.hidden);
    const io = new IntersectionObserver(
      ([e]) => {
        onScreen = e.intersectionRatio >= 0.5;
        update();
      },
      { threshold: [0, 0.5] },
    );
    io.observe(r);
    document.addEventListener("visibilitychange", update);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  // Keyed on `active`, so any slide change restarts the wait.
  useEffect(() => {
    if (!autoplay || paused || focused || !seen) return;
    const id = window.setTimeout(() => setActive((a) => (a + 1) % ZFA_SLIDES.length), AUTOPLAY_MS);
    return () => window.clearTimeout(id);
  }, [active, autoplay, paused, focused, seen]);

  // Pointer + scroll parallax on the shoe, and horizontal swipe.
  useEffect(() => {
    const r = root.current;
    if (!r) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let tx = 0,
      ty = 0,
      cx = 0,
      cy = 0,
      raf = 0;
    const tick = () => {
      cx += (tx - cx) * 0.08;
      cy += (ty - cy) * 0.08;
      r.style.setProperty("--zfa-px", cx.toFixed(2));
      r.style.setProperty("--zfa-py", cy.toFixed(2));
      if (Math.abs(tx - cx) > 0.05 || Math.abs(ty - cy) > 0.05) raf = requestAnimationFrame(tick);
      else raf = 0;
    };
    const kick = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const b = r.getBoundingClientRect();
      tx = ((e.clientX - b.left) / b.width - 0.5) * -36;
      ty = ((e.clientY - b.top) / b.height - 0.5) * -18;
      kick();
    };
    const onScroll = () => {
      const y = Math.min(window.scrollY, window.innerHeight);
      r.style.setProperty("--zfa-sy", (y * 0.14).toFixed(1));
    };
    r.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });

    let x0 = 0,
      y0 = 0,
      tracking = false;
    const down = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      tracking = true;
      x0 = e.clientX;
      y0 = e.clientY;
    };
    const up = (e: PointerEvent) => {
      if (!tracking) return;
      tracking = false;
      const dx = e.clientX - x0;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(e.clientY - y0) * 1.4) step(dx < 0 ? 1 : -1);
    };
    r.addEventListener("pointerdown", down, { passive: true });
    r.addEventListener("pointerup", up, { passive: true });
    return () => {
      r.removeEventListener("pointermove", onMove);
      window.removeEventListener("scroll", onScroll);
      r.removeEventListener("pointerdown", down);
      r.removeEventListener("pointerup", up);
      cancelAnimationFrame(raf);
    };
  }, [step]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowLeft") step(-1);
    else if (e.key === "ArrowRight") step(1);
  };

  return (
    <section
      ref={root}
      data-zfa="boot"
      onKeyDown={onKey}
      // A keyboard user reading a slide keeps it; the play button itself doesn't count.
      onFocus={(e) => {
        const el = e.target as HTMLElement;
        setFocused(el.matches(":focus-visible") && !el.classList.contains("zfa-play"));
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
      }}
      className="zfa"
      style={{ ["--zfa-bg" as string]: gradientCss(INTRO_FROM) } as CSSProperties}
    >
      <canvas ref={canvas} className="zfa-canvas" aria-hidden="true" />

      <h1 className="sr-only">{title}</h1>

      {ZFA_SLIDES.map((s, i) => {
        const t = s.text;
        // BASKET draws every photo (CSS shows the one picked); the others their own.
        const shots = s.variants
          ? (Object.entries(s.variants) as [BasketPhoto, BasketVariant][]).map(([photo, v]) => ({
              key: photo,
              className: ` zfa-bpose zfa-bvar-${photo}`,
              src: v.src,
              shoeStyle: { ...shoeVars(v), ...basketVars(v) },
              shadowStyle: { ...shadowVars(v.shadow), ...basketVars(v) },
              priority: photo === initialBasket.photo ? ("high" as const) : ("low" as const),
            }))
          : [
              {
                key: "shoe",
                className: s.rest ? " zfa-rest" : "",
                src: s.shoe.src,
                shoeStyle: shoeVars(s.shoe),
                shadowStyle: shadowVars(s.shadow),
                priority: i === 0 ? ("high" as const) : ("auto" as const),
              },
            ];
        const wordGeo = {
          ["--d-size" as string]: t.desktop.size,
          ["--d-ls" as string]: t.desktop.spacing,
          ["--m-size" as string]: t.phone.size,
          ["--m-ls" as string]: t.phone.spacing,
        } as CSSProperties;
        const isActive = i === active;
        const on = i === 0 ? "1" : "0";

        return (
          <div key={s.id} className="zfa-slide" data-slide={i}>
            <div className="zfa-layer zfa-z-back" data-slide={i} data-role="back" data-on={on} aria-hidden="true">
              <div data-enter className="zfa-fill zfa-abs">
                <div className="zfa-word-pos" style={wordGeo}>
                  <p className="zfa-type zfa-word zfa-word--back" dir="ltr">
                    {s.word}
                  </p>
                  {/* Word styles' extra copies, hidden by CSS unless their style is picked. */}
                  {ECHO_ROWS.map((r) => (
                    <p
                      key={r}
                      className={`zfa-type zfa-word zfa-echo zfa-echo--${r < 0 ? "up" : "down"}${
                        Math.abs(r) > 1 ? " zfa-echo--far" : ""
                      }`}
                      dir="ltr"
                      style={{ ["--r" as string]: r } as CSSProperties}
                    >
                      {s.word}
                    </p>
                  ))}
                  <div className="zfa-marquee" dir="ltr">
                    <div className="zfa-marquee-track">
                      {MARQUEE_TICKS.map((k) => (
                        <span key={k} className="zfa-type zfa-tick">
                          {s.word}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="zfa-layer zfa-z-shadow" data-slide={i} data-role="shadow" data-on={on} aria-hidden="true">
              <div data-enter className="zfa-abs">
                {shots.map((x) => (
                  <div key={x.key} className={`zfa-shadow${x.className}`} style={x.shadowStyle}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img className="zfa-img" src={ZFA_SHADOW_SRC} alt="" draggable={false} decoding="async" />
                  </div>
                ))}
              </div>
            </div>

            <div className="zfa-layer zfa-z-shoe" data-slide={i} data-role="shoe" data-on={on} aria-hidden="true">
              <div data-enter className="zfa-abs">
                {shots.map((x) => (
                  <div key={x.key} className={`zfa-box zfa-shoe${x.className}`} style={x.shoeStyle}>
                    <div className={s.rest ? "zfa-fill" : "zfa-float zfa-fill"}>
                      <div className="zfa-par zfa-fill">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          className="zfa-img"
                          src={x.src}
                          alt=""
                          draggable={false}
                          decoding="async"
                          fetchPriority={x.priority}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="zfa-layer zfa-z-front" data-slide={i} data-role="front" data-on={on} aria-hidden="true">
              <div data-enter className="zfa-abs">
                <div className="zfa-word-pos" style={wordGeo}>
                  <p className="zfa-type zfa-word zfa-word--front" dir="ltr">
                    {s.word}
                  </p>
                </div>
              </div>
            </div>

            <div className="zfa-layer zfa-z-copy" data-slide={i} data-role="copy" data-on={on}>
              <div className="zfa-copy">
                <div data-enter className="zfa-copy-in" dir={dir}>
                  <div>
                    <p className="zfa-eyebrow">{eyebrow}</p>
                    <p className="zfa-line" aria-hidden="true">
                      {title}
                    </p>
                  </div>
                  <Link
                    href={ctas[s.category].href}
                    className="zfa-cta"
                    tabIndex={isActive ? 0 : -1}
                    aria-hidden={isActive ? undefined : true}
                  >
                    {ctas[s.category].label}
                  </Link>
                </div>
              </div>
            </div>
          </div>
        );
      })}

      <button type="button" className="zfa-nav zfa-nav--prev" aria-label={prevLabel} onClick={() => step(-1)}>
        <ArrowIcon />
      </button>
      <button type="button" className="zfa-nav zfa-nav--next" aria-label={nextLabel} onClick={() => step(1)}>
        <ArrowIcon />
      </button>

      {autoplay && (
        <button
          type="button"
          className="zfa-play"
          aria-label={paused ? playLabel : pauseLabel}
          onClick={() => setPaused((p) => !p)}
        >
          {paused ? <Play aria-hidden /> : <Pause aria-hidden />}
        </button>
      )}

      <div className="zfa-dots">
        {ZFA_SLIDES.map((s, i) => (
          <button
            key={s.id}
            type="button"
            className="zfa-dot"
            aria-label={`${i + 1} / ${ZFA_SLIDES.length}`}
            aria-current={i === active}
            onClick={() => go(i)}
          />
        ))}
      </div>
    </section>
  );
}
