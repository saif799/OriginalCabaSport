"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Menu, Search, X } from "lucide-react";
import { useLocalePath, useT } from "@/app/i18n/client";
import LanguageSwitcher from "@/components/storefront/LanguageSwitcher";
import ZoneLogo from "./ZoneLogo";

type NavItem = { href: string; label: string };

/**
 * Announcement bar + navigation, fixed over the hero.
 *
 * Transparent with paper ink while it floats over the photograph, solid paper
 * once the hero has scrolled out from under it — and the announcement bar
 * slides up with it so only the 64px nav stays. "Over the hero" is an
 * IntersectionObserver on [data-oz-hero], not a scroll offset, so it holds at
 * any hero height.
 *
 * No account or bag icons: the shop has neither accounts nor a cart, and a
 * dead control on a page whose job is trust costs more than the icon earns.
 */
export default function ZoneHeader({
  links,
  homePath = "/home",
  searchPath = "/products",
}: {
  /** Replaces the default nav (locale-free paths or #anchors). */
  links?: NavItem[];
  /** Locale-free path the logo links to. */
  homePath?: string;
  /** Locale-free path the search form submits to. */
  searchPath?: string;
} = {}) {
  const { t } = useT("home");
  const href = useLocalePath();
  const [overHero, setOverHero] = useState(true);
  // The announcement bar's own state: over the hero where there is one, at
  // the top of the page where there is none (a catalog page).
  const [barShown, setBarShown] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);

  const items: NavItem[] = links?.map((l) => ({
    href: l.href.startsWith("#") ? l.href : href(l.href),
    label: l.label,
  })) ?? [
    { href: "#new", label: t("zone.nav.newArrivals") },
    { href: href("/products"), label: t("zone.nav.shoes") },
    { href: href("/clothes"), label: t("zone.nav.clothes") },
    { href: href("/accessories"), label: t("zone.nav.accessories") },
    { href: "#brands", label: t("zone.nav.brands") },
  ];

  useEffect(() => {
    const hero = document.querySelector("[data-oz-hero]");
    if (!hero) {
      setOverHero(false);
      const onScroll = () => setBarShown(window.scrollY < 40);
      onScroll();
      window.addEventListener("scroll", onScroll, { passive: true });
      return () => window.removeEventListener("scroll", onScroll);
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        setOverHero(entry.isIntersecting);
        setBarShown(entry.isIntersecting);
      },
      // Solid as soon as the nav's own 64px band is no longer over the photo.
      { rootMargin: "-64px 0px 0px 0px", threshold: 0 },
    );
    observer.observe(hero);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (searchOpen) searchInput.current?.focus();
  }, [searchOpen]);

  useEffect(() => {
    if (!menuOpen && !searchOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        setSearchOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    if (menuOpen) document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [menuOpen, searchOpen]);

  const solid = !overHero || menuOpen || searchOpen;
  const announcements = [
    t("zone.announce.delivery"),
    t("zone.announce.cod"),
    t("zone.announce.authentic"),
  ];

  return (
    <header
      data-oz-header
      data-solid={solid}
      className="fixed inset-x-0 top-0 z-50 border-b border-transparent transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]"
      style={{
        transform: barShown ? "none" : "translateY(calc(-1 * var(--oz-bar-h)))",
        // The knock-out letters of the logo take the colour behind the bar.
        ["--oz-knock" as string]: solid ? "var(--oz-paper)" : "var(--oz-ink)",
      }}
    >
      <AnnouncementBar messages={announcements} />

      <div className="relative mx-auto grid h-(--oz-nav-h) max-w-[96rem] grid-cols-[1fr_auto_1fr] items-center px-4 md:px-8">
        {/* Start: menu (phone) / links (desktop) */}
        <div className="flex items-center">
          <button
            type="button"
            className="-ms-2 flex size-11 items-center justify-center lg:hidden"
            aria-expanded={menuOpen}
            aria-controls="oz-menu"
            aria-label={menuOpen ? t("zone.nav.close") : t("zone.nav.menu")}
            onClick={() => {
              setSearchOpen(false);
              setMenuOpen((v) => !v);
            }}
          >
            {menuOpen ? <X className="size-5" strokeWidth={1.5} /> : <Menu className="size-5" strokeWidth={1.5} />}
          </button>
          <nav aria-label={t("zone.nav.label")} className="hidden lg:block">
            <ul className="flex items-center gap-5 xl:gap-7">
              {items.map((item) => (
                <li key={item.label}>
                  <Link href={item.href} className="oz-link oz-label">
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        <Link href={href(homePath)} aria-label={t("zone.nav.home")} className="justify-self-center">
          <ZoneLogo className="text-[1.25rem] md:text-[1.5rem]" />
        </Link>

        {/* End: language + search */}
        <div className="flex items-center justify-end gap-2 md:gap-4">
          <Suspense fallback={null}>
            <LanguageSwitcher className="hidden sm:flex" />
          </Suspense>
          <button
            type="button"
            className="-me-2 flex size-11 items-center justify-center"
            aria-expanded={searchOpen}
            aria-controls="oz-search"
            aria-label={t("zone.nav.search")}
            onClick={() => {
              setMenuOpen(false);
              setSearchOpen((v) => !v);
            }}
          >
            {searchOpen ? <X className="size-5" strokeWidth={1.5} /> : <Search className="size-5" strokeWidth={1.5} />}
          </button>
        </div>
      </div>

      {/* Search: a plain GET form onto the catalog's own search, so it works
          before hydration too. */}
      <div
        id="oz-search"
        hidden={!searchOpen}
        className="border-t border-(--oz-line) bg-(--oz-paper) text-(--oz-ink)"
      >
        <form
          action={href(searchPath)}
          method="get"
          role="search"
          className="mx-auto flex max-w-[96rem] items-center gap-4 px-4 py-5 md:px-8"
        >
          <Search className="size-5 shrink-0 text-(--oz-mute)" strokeWidth={1.5} aria-hidden />
          <label htmlFor="oz-search-input" className="sr-only">
            {t("zone.nav.search")}
          </label>
          <input
            ref={searchInput}
            id="oz-search-input"
            name="ProductName"
            type="search"
            autoComplete="off"
            placeholder={t("zone.nav.searchPlaceholder")}
            // Focus shows as the rule under the field turning ink.
            className="h-12 w-full min-w-0 border-b border-(--oz-line) bg-transparent text-lg outline-none transition-colors placeholder:text-(--oz-mute) focus:border-(--oz-ink) md:text-2xl"
          />
          <button type="submit" className="oz-btn oz-btn-ink shrink-0">
            {t("zone.nav.search")}
          </button>
        </form>
      </div>

      {/* Phone menu: a full sheet of big links under the bar. */}
      <div
        id="oz-menu"
        hidden={!menuOpen}
        className="h-[calc(100svh-var(--oz-nav-h)-var(--oz-bar-h))] overflow-y-auto border-t border-(--oz-line) bg-(--oz-paper) text-(--oz-ink) lg:hidden"
      >
        <nav aria-label={t("zone.nav.label")} className="flex min-h-full flex-col px-4 pb-8 pt-4">
          <ul className="flex flex-col">
            {items.map((item) => (
              <li key={item.label} className="border-b border-(--oz-line)">
                <Link
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className="oz-heading flex items-center justify-between py-4 text-[2.5rem]"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-auto pt-8">
            <Suspense fallback={null}>
              <LanguageSwitcher />
            </Suspense>
          </div>
        </nav>
      </div>
    </header>
  );
}

/**
 * One strip of facts the shop can stand behind. All three side by side from
 * md up; on a phone they take turns, since one line is all a 375px bar holds.
 */
function AnnouncementBar({ messages }: { messages: string[] }) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => setIndex((i) => (i + 1) % messages.length), 4000);
    return () => window.clearInterval(id);
  }, [messages.length]);

  return (
    <div className="flex h-(--oz-bar-h) items-center justify-center bg-(--oz-ink) px-4 text-(--oz-on-ink)">
      <ul className="hidden items-center gap-10 md:flex">
        {messages.map((m) => (
          <li key={m} className="oz-label text-[0.6875rem] font-medium">
            {m}
          </li>
        ))}
      </ul>
      <p className="oz-label relative h-4 w-full overflow-hidden text-center text-[0.6875rem] font-medium md:hidden">
        {messages.map((m, i) => (
          <span
            key={m}
            aria-hidden={i !== index}
            className="absolute inset-0 flex items-center justify-center transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]"
            // The outgoing line leaves upward as the next one enters from
            // below; the clipped strip keeps the two from ever overlapping.
            style={{
              opacity: i === index ? 1 : 0,
              transform:
                i === index
                  ? "none"
                  : i === (index - 1 + messages.length) % messages.length
                    ? "translateY(-110%)"
                    : "translateY(110%)",
            }}
          >
            {m}
          </span>
        ))}
      </p>
    </div>
  );
}
