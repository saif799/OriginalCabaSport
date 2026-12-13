---
version: alpha
name: Original Zone
description: Visual system for the OCS public storefront. A bone-and-ink sportswear campaign look, with condensed Archivo type, square corners, 1px hairlines and compact rhythm. It is locked; change this file before you change the look.

colors:
  # The `home` scheme. Defined once, on [data-oz] in app/globals.css.
  # Use the CSS variables (--oz-*) in code, never these hex values.
  ground: "#f4f3f0"        # --oz-bg: bone, the page ground
  paper: "#fbfaf8"         # --oz-paper: solid header, search panel, phone menu, <option>
  ink: "#121212"           # --oz-ink: text, ink buttons, active chips, footer slab
  ink-2: "#2b2a27"         # --oz-ink-2: defined, currently unused
  stone: "#e7e5e1"         # --oz-stone: image plates behind photos
  line: "#d9d7d2"          # --oz-line: every hairline
  mute: "#66645f"          # --oz-mute: secondary text, 5.4:1 on ground
  sale: "#a4291f"          # --oz-sale: brick, the new price of a sale only, 6.8:1 on ground
  on-ink: "#f4f3f0"        # --oz-on-ink: text on ink
  on-ink-mute: "#a9a7a1"   # --oz-on-ink-mute: footer headings and fine print, 7.8:1 on ink

typography:
  display:
    fontFamily: Archivo
    fontWeight: 800
    lineHeight: 0.9
    letterSpacing: -0.015em
  heading-page:
    fontFamily: Archivo
    fontSize: 4.5rem
    fontWeight: 800
    lineHeight: 0.95
    letterSpacing: -0.01em
  heading-section:
    fontFamily: Archivo
    fontSize: 3.25rem
    fontWeight: 800
    lineHeight: 0.95
    letterSpacing: -0.01em
  card-name:
    fontFamily: Archivo
    fontSize: 1.125rem
    fontWeight: 700
    lineHeight: 1
    letterSpacing: -0.005em
  body:
    fontFamily: Archivo
    fontSize: 1rem
    fontWeight: 400
  price:
    fontFamily: Archivo
    fontSize: 1rem
    fontWeight: 700
  label:
    fontFamily: Archivo
    fontSize: 0.75rem
    fontWeight: 600
    lineHeight: 1
    letterSpacing: 0.1em
  button:
    fontFamily: Archivo
    fontSize: 0.8125rem
    fontWeight: 600
    lineHeight: 1
    letterSpacing: 0.08em
  chip:
    fontFamily: Archivo
    fontSize: 0.8125rem
    fontWeight: 600
    lineHeight: 1
  caption:
    fontFamily: Archivo
    fontSize: 0.8125rem
    fontWeight: 400
    lineHeight: 1.25
  size-chip:
    fontFamily: Archivo
    fontSize: 0.75rem
    fontWeight: 500
    lineHeight: 1
  arabic-heading:
    fontFamily: Cairo
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: 0em

rounded:
  none: 0px        # everything: buttons, chips, plates, tiles, inputs, sheets
  full: 9999px     # only the hero's arrow rings and phone dots

spacing:
  gutter: 16px          # --zf-pad below 768px
  gutter-md: 32px       # --zf-pad from 768px
  section: 28px         # --zf-sec-y below 768px (compact)
  section-md: 52px      # --zf-sec-y from 768px (compact)
  grid-x: 12px          # --zf-gap-x below 768px
  grid-x-md: 20px       # --zf-gap-x from 768px
  grid-y: 24px          # --zf-gap-y below 768px
  grid-y-md: 40px       # --zf-gap-y from 768px
  bar: 36px             # --oz-bar-h, the announcement bar
  nav: 64px             # --oz-nav-h, the nav row
  max-width: 1536px     # .zf-wrap

components:
  page:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
  header-solid:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    height: "{spacing.nav}"
  announcement-bar:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.on-ink}"
    typography: "{typography.label}"
    height: "{spacing.bar}"
  button-ink:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.on-ink}"
    typography: "{typography.button}"
    rounded: "{rounded.none}"
    height: 48px
  button-ink-hover:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink}"
  chip:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink}"
    typography: "{typography.chip}"
    rounded: "{rounded.none}"
    height: 40px
  chip-active:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.on-ink}"
    rounded: "{rounded.none}"
  card-plate:
    backgroundColor: "{colors.stone}"
    rounded: "{rounded.none}"
  card-name:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink}"
    typography: "{typography.card-name}"
  card-colour:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.mute}"
    typography: "{typography.caption}"
  card-price:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink}"
    typography: "{typography.price}"
  card-price-sale:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.sale}"
    typography: "{typography.price}"
  size-chip:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.mute}"
    typography: "{typography.size-chip}"
    rounded: "{rounded.none}"
  standards-number:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.on-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
  footer:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.on-ink}"
  footer-meta:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.on-ink-mute}"
    typography: "{typography.label}"
---

# Original Zone: the storefront design system

## Status: locked

This file sets the design rules for **every public storefront page**: everything
under `app/(storefront)/`, `components/storefront/`, `components/zone/` and
`components/zone-final/`. Read it before you touch any of them.

- **The look is fixed.** The owner chose it from an interactive look switch, and
  the choice is recorded as `DEFAULT_LOOK` in
  [components/zone-final/review.ts](components/zone-final/review.ts). Do not
  re-tune it, offer variants, or "improve" it unless the owner asks.
- **Change this file first, then the code.** If the owner asks for a change to
  the look, update this document in the same commit as the code. A pull request
  that changes the look without changing DESIGN.md is incomplete.
- **The experiments live on a separate branch.** The interactive look switch
  (review panel), the 15 faces it did not pick (a 17-face font switch in all),
  and the prototype routes `/home`, `/zone-alt`, `/zone-alt-b`, `/zone-alt-c`,
  `/zone-alt-d`, `/zone-03`, `/hero-airzone`, `/zone-final` and
  `/products-final` live **only** on the git branch `zone-final-look-switch`.
  Do not bring any of them back to `main` unless the owner asks.
- The admin (`/admin/*`) is not in scope. It has its own short rule set,
  under [Admin](#admin) at the end of this file.

## Where the look lives

| What | File |
| --- | --- |
| Palette, base fonts, bar and nav heights, easing, `.oz-display` / `.oz-heading` / `.oz-label` / `.oz-btn*` / `.oz-link` / `.oz-zoom` / `.oz-mask`, reduced-motion kill switch | `[data-oz]` block in [app/globals.css](app/globals.css) |
| The locked look as `[data-zf-*]` attributes: shape, outline, density, card type, Arabic face, sentence case, every `.zf-*` layout class, the `--sf-*` remap | [components/zone-final/zone-final.css](components/zone-final/zone-final.css) |
| The look's values (`DEFAULT_LOOK`), their vocabulary (`LOOK_OPTIONS`), `lookAttributes()` | [components/zone-final/review.ts](components/zone-final/review.ts) |
| Font loading: Archivo (variable, local file) and Cairo (Arabic subset) | [components/zone-final/fonts.ts](components/zone-final/fonts.ts) |
| The page frame: the `data-oz` / `data-zf` root, header and footer | [components/zone-final/ZfShell.tsx](components/zone-final/ZfShell.tsx) |
| Header (announcement bar, nav, search, phone menu) and wordmark | [components/zone/ZoneHeader.tsx](components/zone/ZoneHeader.tsx), [components/zone/ZoneLogo.tsx](components/zone/ZoneLogo.tsx) |
| Hero | [components/zone-final/ZfAirzoneHero.tsx](components/zone-final/ZfAirzoneHero.tsx), plus [components/zone-final/airzone/](components/zone-final/airzone/) (`ZfAirzone.tsx`, `airzone.css`, `bgTransition.ts`, `slides.ts`) |
| Sections | `ZfCategories.tsx`, `ZfGrid.tsx`, `ZfCard.tsx`, `ZfStandards.tsx`, `ZfFooter.tsx`, `ZfCatalog.tsx` in `components/zone-final/` |
| Category photos (placeholders) | [components/zone-final/slides.ts](components/zone-final/slides.ts) |
| Which routes skip the shared nav and footer | `OWN_CHROME` in [components/storefront/StoreChrome.tsx](components/storefront/StoreChrome.tsx) |

`ZfShell` puts `data-oz=""`, `data-zf=""`, every `data-zf-<key>` attribute from
`lookAttributes(DEFAULT_LOOK)`, and the font-variable classes on one root `<div>`.
All of the CSS keys off that root, so **anything rendered outside `ZfShell` gets
none of this look**. A Radix portal that mounts on `<body>` is outside it too. That
is why the catalog's phone filter sheet is a native `<dialog>` kept inside the tree.

## The locked look

Every key in `DEFAULT_LOOK`, the value the owner picked, and what that value means.
The rejected values are listed so nobody brings them back by accident.

| Key (`data-zf-…`) | Locked value | Meaning | Rejected values |
| --- | --- | --- | --- |
| `scheme` | `home` | Bone ground, ink, stone plates, hairlines. No accent colour, so `--zf-accent` falls back to ink. Brick is used only for a sale price. | `alt` (newsprint and electric orange), `tech` (cool white, charcoal and orange) |
| `shape` | `boxy` | Every `--zf-r-*` radius is `0`: buttons, chips, image plates, tiles, sheets. | `soft` (pill buttons and chips, 10–14px plates) |
| `outline` | `hairline` | `--zf-ol-w: 1px` in `--oz-line` around image plates, category tiles and size chips. Sections are separated by space, not by rules. | `none` (no borders; sizes become a plain muted line), `ruled` (1.5px ink rules and borders) |
| `type` | `archivo` | Display and headings in Archivo, condensed through its `wdth` axis. | `barlow`, `anton`, `bebas`, `oswald`, `bigshoulders`, `saira` |
| `ui` | `archivo` | Body and UI text in Archivo at full width (`wdth` 100). | `inter`, `dmsans`, `barlow` |
| `arfont` | `cairo` | On `/ar`, Arabic copy (headings, body, and Arabic glyphs inside display text) is set in Cairo. | `plex`, `tajawal`, `almarai`, `kufi`, `readex`, `changa`, `messiri`, `alexandria` |
| `density` | `compact` | Sections 1.75rem apart (3.25rem from 768px), grid gaps 0.75 × 1.5rem (1.25 × 2.5rem from 768px). | `airy` (roughly double) |
| `tiles` | `photo` | The landing's category doors are photo tiles with the name on a dark gradient. | `text` (outlined text tiles) |
| `colour` | `show` | Product cards show the colour name under the model name. | `hide` |
| `hero` | `airzone` | Landing hero: cut-out shoes between a giant word and its outline, on animated gradients. | `photo` (full-bleed photo slides) |
| `motion` | `glitch` | Hero slide change: crossing flights, a slice-tear WebGL background, and the word tears once with an RGB split as it lands. | `liquid`, `bloom` |
| `size` | `m` | Card name at `--zf-ts: 0.9`: 1.125rem, or 1.2375rem from 900px. | `s` (0.8), `l` (1.0, the size it first shipped at) |
| `weight` | `700` | Card name at `--zf-dw: 700` (bold). | `800` (heavy), `600` (semibold) |
| `bphoto` | `lateral` | BASKET slide shows `basket-tiger-lateral.webp` (lateral side, toe down-left). | `tilt`, `hang` |
| `bsize` | `s` | BASKET shoe at 0.88 scale. | `m` (1), `l` (1.12) |
| `btilt` | `-10` | BASKET shoe turned 10° anticlockwise on top of its pose. | `-20`, `0`, `10`, `20` |
| `bbg` | `ember` | BASKET background: 45° gradient from #120602 to #b43a0a. | `black`, `orange`, `teal`, `slate` |
| `wordstyle` | `echo` | The hero word is filled behind the shoe, with outlined copies stacked above and below that fade out. Three rows on desktop, five on phones. | `split`, `outline`, `ghost`, `invert`, `marquee`, `vertical`, `corner` |

The CSS for several rejected values is still in `zone-final.css` and `airzone.css`.
`LOOK_OPTIONS` stays as the vocabulary the `Look` type comes from. **That CSS is
dead on `main`.** Do not set any of those attribute values. Deleting that CSS is
fine as a cleanup.

## Principles

1. **A sportswear campaign, not a shop template.** Photography and big condensed
   type carry the page. The chrome is thin: hairlines, ink, bone.
2. **Two colours and a plate.** Ink on bone, with stone behind photos. The only
   chromatic colour is brick, and it marks a sale price and nothing else. The hero's
   gradients are the one place colour is allowed to be loud.
3. **Square and hairlined.** Zero radius everywhere. Structure is drawn with 1px
   `--oz-line`, never with shadows.
4. **Compact.** Products sit close together, so a phone screen shows more of them.
   Facts stay tight: name, colour, price, sizes.
5. **Authenticity is shown, not shouted.** Real product photos, real prices, real
   in-stock sizes, and a plain standards strip. No fabricated reviews or counts
   (see [PRODUCT.md](PRODUCT.md)).
6. **Arabic-first, French never broken.** Every page works in RTL `/ar` and LTR `/fr`.

## Colour

Use the `--oz-*` variables (and `--zf-accent` / `--zf-on-accent`), always.
**Never write a raw hex value or a Tailwind palette colour (`text-gray-500`,
`bg-black`) in a storefront component.** A Tailwind arbitrary property that points
at a token, such as `text-(--oz-mute)` or `border-(--oz-line)`, is fine.

| Token | Hex | Job |
| --- | --- | --- |
| `--oz-bg` | `#f4f3f0` | Page ground (bone). The catalog toolbar and filter sheet use it too. |
| `--oz-paper` | `#fbfaf8` | Surfaces that sit above the ground: the solid header, the search panel, the phone menu, `<option>`. Also the light text and buttons over photos. |
| `--oz-ink` | `#121212` | Text, ink buttons, active chips, the announcement bar, the footer slab, focus outlines (`currentColor`). |
| `--oz-stone` | `#e7e5e1` | The plate behind every product and category image. |
| `--oz-line` | `#d9d7d2` | Every hairline: image plates, chips, toolbar rule, standards rules, header when solid. |
| `--oz-mute` | `#66645f` | Secondary text: colour name, struck price, size chips, count, placeholders. 5.4:1 on the ground. Do not lighten it. |
| `--oz-sale` | `#a4291f` | The new price of a discounted product, and nothing else. 6.8:1 on the ground. |
| `--oz-on-ink` | `#f4f3f0` | Text on ink. |
| `--oz-on-ink-mute` | `#a9a7a1` | Footer headings and copyright. 7.8:1 on ink. |
| `--oz-ink-2` | `#2b2a27` | Defined but unused. |
| `--zf-accent` / `--zf-on-accent` | ink / on-ink | Under `home` there is no accent, so these resolve to ink. They fill the standards numbers and the filter-count badge. Do not give them a colour. |

The hero is the only exception to "tokens only". It sits on its own gradients
with `#fff` type and white-alpha rings. Its gradient values are in
`components/zone-final/airzone/slides.ts`:

- BASKET, ember: #120602 to #b43a0a at 45°.
- ACCESSORIES: #06454a to #0e847f at 45°.
- SNEAKERS: #341682 to #7a56e6 at 45°.
- The intro starts from #070709.

The category tile names are `#fbfaf8` on a black gradient scrim. These literals
belong to the hero and the photo overlays only.

Contrast floor is WCAG AA for all text, and each token's ratio is noted next to it
in the CSS. Selection is ink on-ink (`[data-oz] ::selection`). Light only: there is
no dark mode.

## Typography

**Two faces.** Both are loaded by `components/zone-final/fonts.ts` and exposed on
the `ZfShell` root.

- **Archivo** (`--font-archivo`) is a local variable file,
  `public/fonts/archivo-latin-wdth-wght.woff2`, with weights 100–900 and width
  62–125%. It is used for display, headings, body and UI. "Condensed" comes from
  `font-variation-settings: 'wdth' …`, not from a second family:
  - `.oz-display`: wdth 70, weight 800, line-height 0.9, tracking −0.015em. Wordmarks and the footer's giant name.
  - `.oz-heading`: wdth 75, weight 800, line-height 0.95, tracking −0.01em. Page and section headings, tile names, menu links.
  - `.zf-card-name`: wdth 72, weight 700 (locked), line-height 1, tracking −0.005em, `text-wrap: balance`.
  - Body and UI: wdth 100 (set on `[data-oz]`), weight 400.
- **Cairo** (`--font-zf-cairo`) is the Arabic subset only, with `preload: false`, so
  `/fr` never downloads it. It is used only under `html[lang|='ar']`.

**Sizes in use:**

| Element | Size |
| --- | --- |
| `.zf-h1` (page title) | clamp(2.5rem, 11vw, 4.5rem) |
| `.zf-h2` (section title) | clamp(2rem, 8.5vw, 3.25rem) |
| Card name | 1.125rem, or 1.2375rem from 900px |
| Colour name, struck price | 0.8125rem |
| Size chip | 0.75rem / 500 |
| `.oz-label` | 0.75rem / 600 / +0.1em / uppercase |
| `.oz-btn` | 0.8125rem / 600 / +0.08em / uppercase |
| `.zf-chip` | 0.8125rem / 600 |
| Standards | title 0.9375rem / 700, body 0.8125rem |
| Footer wordmark | min(15.5vw, 16rem), line-height 0.78 |

The search input is 1rem (16px) so iOS does not zoom when it takes focus.

**Weights:**

| Weight | Used for |
| --- | --- |
| 800 | Display, Latin headings, the hero word and CTA |
| 700 | Card names, prices, standards titles, Arabic headings, the hero eyebrow |
| 600 | Labels, buttons, chips, footer links |
| 500 | Size chips, struck price, announcement bar |
| 400 | Body |

**Case: sentence case for headings and titles.** Inside `[data-zf]`, `.oz-display`
and `.oz-heading` are `text-transform: none`. Write them as written in the locale
files, for example "New in" or "Our standard", never "NEW IN". This overrides the
uppercase that `globals.css` gives those classes. Uppercase appears only through
classes made for it: `.oz-label`, `.oz-btn`, `.zfa-eyebrow` and `.zfa-cta`. Do not
type ALL-CAPS strings into `app/i18n/locales/{ar,fr}/*.json`. Because lowercase
has descenders, `.oz-mask` gets extra room below the baseline inside `[data-zf]`.

**Numbers.** Prices and sizes use `font-variant-numeric: tabular-nums`. Prices are
formatted with `formatDZD()` (`lib/format.ts`), which gives "12 500 DA".

**Arabic (`/ar`).**

- `html[lang|='ar'] [data-oz][data-zf]` sets `--zf-arx` to Cairo. `--oz-head` and
  `--oz-ui` become Cairo, then the Latin cut of IBM Plex Sans Arabic
  (`--font-plex-arabic-latin`, loaded by `app/layout.tsx`). So any Latin letters or
  digits inside Arabic copy draw in Plex Latin.
- Every display stack falls back to `--zf-arx`, so Arabic words in display text
  draw in Cairo.
- `.oz-heading` on `/ar` is weight 700, tracking 0, line-height 1.25.
  `.oz-label` and `.oz-btn` drop their tracking and grow slightly (0.8125rem and
  0.875rem). **Never put negative or positive tracking on Arabic.** It breaks the
  joins.
- Catalog data (model name, colour, sizes, prices, phone numbers) stays Latin.
  Wrap it in `<Ltr>` (`components/storefront/Ltr.tsx`, a `dir="ltr"` +
  `unicode-bidi: isolate` span) so the RTL flow cannot reorder it.
- Fixed English names stay English in both locales: the `Original Zone`
  wordmark, the footer name, and the hero words (Basket / Accessories / Sneakers),
  all `dir="ltr"`.

**Font synthesis.**

- Archivo and Cairo are variable with real weights, so nothing is synthesised.
- Plex Latin has only 400–700, so keep any text that can fall to it (Latin inside
  Arabic copy) at ≤ 700.
- Do not bring in a single-weight display face such as Anton or Bebas Neue. The
  browser would smear a fake bold over the 800 the display classes ask for, which
  is why the rejected `anton` / `bebas` rows needed `font-synthesis-weight: none`.
- Anton (`--font-anton`) is still loaded by `app/layout.tsx` for the legacy
  `components/storefront/Hero.tsx`. It is not part of this look.

## Shape, outline, density

- **Radius 0 everywhere.** Use the radius tokens (`--zf-r-btn`, `--zf-r-img`,
  `--zf-r-chip`, `--zf-r-tile`), which are all 0. Do not hardcode `rounded-*`.
  Inside `[data-zf]` the shared `--sf-radius` / `--sf-radius-sm` resolve to 0 too.
  The only round things are the hero's arrow rings (`.zfa-nav::before`) and its
  phone dots (`.zfa-dot::after`).
- **Hairline outline.** Draw an outline with
  `border: var(--zf-ol-w) solid var(--zf-ol-c)`, which is 1px in `--oz-line`, as
  `.zf-card-img`, `.zf-cat` and `.zf-size` do. Controls such as `.zf-chip`,
  `.zf-search` and `.zf-select select` are 1px `--oz-line` and turn ink on hover,
  focus or active.
- **No shadows.** The only depth on the page is the photo scrim on category tiles
  and the hero's floor shadow image.
- **Compact rhythm.** Build vertical rhythm from `--zf-sec-y` (`.zf-sec`),
  `--zf-h2-gap`, `--zf-gap-x` / `--zf-gap-y` and `--zf-pad`. Do not invent new
  spacings for sections.

## Layout

- `.zf-wrap`: max-width 96rem, centred, padded inline by `--zf-pad` (1rem, or 2rem
  from 768px). All content except the full-bleed hero sits in one.
- `.zf-sec`: one landing section, with top padding `--zf-sec-y`.
- `.zf-head`: a heading row, with the title on the start side and a "view all" link
  (`.zf-more`) on the end side.
- **The header is fixed.** It is the announcement bar (`--oz-bar-h`, 2.25rem) plus
  the nav (`--oz-nav-h`, 4rem).
  - A page without a full-bleed hero must clear it. `.zf-cat-page` pads its top by
    `calc(var(--oz-bar-h) + var(--oz-nav-h) + var(--zf-sec-y) * 0.6)`.
  - A page with a full-bleed hero marks the hero's wrapper with `data-oz-hero`.
    The header floats over it, transparent with paper text, and turns solid paper
    once the hero has scrolled out (an IntersectionObserver, not a scroll offset).
    Without a hero, the header is solid and the bar slides away after 40px of
    scroll.
  - Sticky things sit under the nav at `top: var(--oz-nav-h)`, because by then the
    bar has slid away.
- **Product grids:**
  - Landing, `.zf-grid`: 2 columns, 4 from 900px.
  - Catalog, `.zf-grid zf-grid-cat`: 2 columns, 3 from 900px, 4 from 1280px.
- **Catalog shell, `.zf-shop`:** a single column below 1024px. From 1024px it has a
  15rem sticky filter rail (`.zf-rail`) and the results beside it.
- **Category grid, `.zf-cats`:** 2 columns, 4 from 900px.

## Components

Reuse these. A new storefront page should be built almost entirely from them.

**Page frame: `ZfShell`.** `<ZfShell lng={lng}>…</ZfShell>` gives the root
attributes, the fonts, `ZoneHeader` and `ZfFooter`. Never re-create that root by
hand.

**Header: `ZoneHeader`** (opened by ZfShell; its links are New in plus the three
Catalogs).

- The announcement bar is ink and carries three facts the shop stands behind. They
  sit side by side from 768px and rotate every 4s on phones, with no rotation under
  reduced motion.
- The nav row is a three-column grid:
  - Start side: the menu button on phones, `oz-link oz-label` links on desktop.
  - Centre: the `ZoneLogo` wordmark ("Original", then "Zone" knocked out of a solid
    block; the knock-out takes `--oz-knock`).
  - End side: `LanguageSwitcher` and search.
- Search is a plain GET form onto the Shoes Catalog with `ProductName`, so it works
  before hydration.
- The phone menu is a full sheet of `oz-heading` links at 2.5rem.
- **No account, bag or cart icons.** The shop has neither accounts nor a cart.

**Hero: `ZfAirzoneHero` → `airzone/ZfAirzone`** (landing only).

- 100svh, laid out on a design-pixel unit `--u` (stage 1240×900 on desktop, 480×720
  on phones), so it scales as one piece with no JS layout and no layout shift.
- Three slides: BASKET, ACCESSORIES and SNEAKERS. Each is a cut-out webp (a shoe,
  or the group of accessories) with a floor shadow, in front of the word in echo
  style. The copy row has the
  eyebrow "Original Zone", the localised `hero.title` sentence and an uppercase
  display CTA that follows the slide (`zoneFinal.slides.<category>.cta`, linking to
  that category's catalog).
- A visually hidden `<h1>` carries the localised title.
- Navigation is manual only: arrows from 768px, dots on phones, horizontal swipe,
  and the ← / → keys. There is a 1s cooldown and **no autoplay**.
- The stage is physically LTR. The copy row takes the page's `dir`.

**Category tiles: `ZfCategories`.**

- Uses `ul.zf-cats.zf-cats-photo`. Each tile is `a.zf-cat.group`: a stone plate with
  a hairline, a `.zf-cat-img` photo (4:5, or 3:4 from 900px), a dark bottom
  gradient, and `.zf-cat-name.oz-heading` in paper with a `.zf-arrow`.
- The section heading is `oz-heading zf-h2`.
- The `.zf-cats-text` list is the rejected text-tile style, rendered and hidden by
  CSS. Do not use it. Deleting it is fine.

**Product card: `ZfCard`** (`components/zone-final/ZfCard.tsx`). It has no hooks,
so it works in server grids and in the client catalog alike. Copy arrives as
`labels`. It is one `<Link class="zf-card group">` containing, in order:

1. `.zf-card-img`: a 1:1 stone plate with a hairline. The `next/image` fill uses
   `object-fit: cover` and the `.oz-zoom` hover zoom (1.04). An optional second
   photo (`.zf-card-alt`) fades in on hover, only on hover-capable screens from
   900px. Pass a correct `imageSizes`. Set `priority` on the first row only (2
   cards on the landing, 4 in a catalog).
2. `.zf-card-title`: the model name (`.zf-card-name`, inside `<Ltr>`) and, under it,
   the **colour name** (`.zf-card-colour`, 0.8125rem, mute, one line with an
   ellipsis, `dir="auto"`, swatch emoji stripped). The colour name is locked on.
   Always pass `colour`.
3. `.zf-card-price`: bold and tabular. On a sale, the new price is `.zf-sale` (brick)
   and the old one is struck in `.zf-was` (mute, 500), preceded by a screen-reader
   "was" label.
4. `.zf-sizes`: **in-stock sizes only**, in scale order, as tiny `.zf-size` chips
   (hairline, mute, `dir="ltr"`).
   - At most 6, then "+N".
   - Sizes the shopper filtered on are shown first and drawn in ink
     (`data-on`).
   - A One Size product shows the one-size label instead.

   It is a hint, never a picker.

The card has no colour count, no badges and no "add to cart".

**Product grid: `ZfGrid`.** The landing's "New in" section: `.zf-head` with
`oz-heading zf-h2`, then a "view all" `oz-label zf-more` link with an `oz-link`
underline and a `.zf-arrow`, then `ul.zf-grid` of `ZfCard`s.

**Catalog: `ZfCatalog`** (client; used by `components/storefront/CatalogPage.tsx` for
`/products`, `/clothes` and `/accessories`).

- **Head:** `.zf-cat-head` holds `h1.oz-heading.zf-h1` and the Kind tabs
  (`.zf-kinds` with `a.zf-chip` and `aria-current="page"` on the current one).
- **Toolbar:** `.zf-toolbar` is sticky under the nav, on the ground colour, with a
  hairline below. It holds:
  - `.zf-search`: an icon and a 16px input, with focus shown as an ink border.
  - `.zf-count`: an `oz-label` with `aria-live="polite"`.
  - `.zf-select`: a native `<select>`, with the arrow flipped in RTL.
  - `.zf-chip.zf-filter-btn`: phones only, with a `.zf-badge` count.
- **Quick sizes:** `.zf-qs`, one scrolling row of `.zf-chip`s, `dir="ltr"`, phones
  only. Section breaks are marked with `data-sep`.
- **Chips:** `.zf-chip` is 40px tall, square and hairlined. Its pressed or current
  state (`aria-pressed="true"` / `aria-current="page"`) is solid ink with on-ink
  text.
- **Filters:**
  - Desktop: in `.zf-rail`.
  - Phones: in `dialog.zf-sheet`, a bottom sheet with `.zf-sheet-head`,
    `.zf-sheet-body` and a `.zf-sheet-foot` that holds a full-width
    `oz-btn oz-btn-ink` apply button.
  - Both use the shared `components/filterTool.tsx`, which draws with `--sf-*`
    tokens. `[data-zf]` remaps those to `--oz-*`, so it follows the look.
- **States:**
  - `.zf-empty`: no results, with a "clear all" chip.
  - `.zf-other`: matches in the other Catalogs, as `oz-link`s with arrows.
- Filter, search and sort state is kept in the URL (`replaceState`).

**Standards strip: `ZfStandards`.**

- Four short points (authentic, delivery, cash on delivery, swap) in `ol.zf-std`,
  between hairline rules: 2×2 on phones, 4 across from 900px, separated by
  `border-inline-start` hairlines.
- Each `.zf-std-item` holds:
  - a number chip (`.zf-std-n`, ink fill, `oz-label`, `dir="ltr"`, "01"–"04");
  - `.zf-std-title`;
  - `.zf-std-body` in mute.

**Footer: `ZfFooter`.**

- `footer.zf-foot` is a full-bleed ink slab.
- `.zf-foot-cols` holds three columns: Shop (the three Catalogs), Contact
  (WhatsApp with the number in `<Ltr>`, and Instagram when it is set) and
  Delivery. Each column has an `oz-label` heading in on-ink-mute. Links are 600
  weight with a 44px row height.
- Below the columns, `Original Zone` is set in `.oz-display.zf-foot-big`, sized to
  the full width with `dir="ltr"` and `aria-hidden`.
- Last comes `.zf-foot-base`: a copyright line in `oz-label` above a faint rule.

**Buttons: `.oz-btn` + one variant.** Square, 48px minimum height, 1.5rem side
padding, uppercase 600 with +0.08em tracking (none on `/ar`).

| Variant | Use on | Rest | Hover |
| --- | --- | --- | --- |
| `.oz-btn-ink` | Light ground | Ink fill | Transparent with ink text |
| `.oz-btn-paper` | Photos and dark grounds | Paper fill | Transparent with paper text |
| `.oz-btn-ghost` | Photos and dark grounds | Paper outline | Paper fill |

An icon inside a button nudges 3px on hover and is mirrored in RTL. There are no
coloured buttons.

**Links.**

- `.oz-link`: a 1px underline that draws in on hover, from the right in RTL, and
  stays drawn on `aria-current="page"`.
- `.oz-label`: for small uppercase nav and meta text.
- `.zf-arrow` (a lucide `ArrowRight`, `strokeWidth` 1.75): goes after "view all"
  and door links. It is mirrored in RTL and nudges 3px on `.group:hover`.

**Icons.** Lucide, inheriting text colour. `strokeWidth` is 1.5 in the header and
1.75 in content, at `size-4` / `size-5`.

**Focus.** `[data-oz] :focus-visible` is a 2px `currentColor` outline offset 3px.
The footer uses an on-ink outline. The hero uses a 2px white outline offset 4px.

## RTL and locales

- Every page renders at `/fr` (LTR) and `/ar` (RTL). Locale is the `[lng]` segment.
  Copy lives in `app/i18n/locales/{ar,fr}/`; never hardcode French or Arabic in a
  component.
- Use logical properties: `padding-inline`, `margin-inline-end`,
  `border-inline-start`, and Tailwind `ms-` / `me-` / `ps-` / `pe-`.
- Directional glyphs flip under `html[dir='rtl']`:
  - `.zf-arrow`
  - `.oz-btn svg`
  - the `.oz-link` underline origin
  - the `.zf-select` arrow
- Physically placed artwork stays LTR: the hero stage, the logo, the footer
  wordmark, the size rows and the quick-size row.
- Database values (model, colour, size, price, phone) go in `<Ltr>`. Sizes and
  numbers are Latin digits in both locales.

## Motion

- **Easing:** `--oz-ease`, `cubic-bezier(0.16, 1, 0.3, 1)`, for every UI
  transition.
- **Hover:** colour changes take 0.2–0.3s, the `.oz-zoom` image zoom takes 1s, and
  the card's second photo crossfades in 0.35s.
- **Hero, glitch** (the only hero transition on `main`):
  - The outgoing slide flies off: shoe one way, words the other, in 650ms
    (power3).
  - The WebGL background tears into the next gradient in 1150ms. The damage stays
    on the reveal front.
  - The incoming slide starts 220ms later and flies in crosswise in 1050ms
    (power2).
  - As the word lands, it tears sideways once (an 8-step jitter over 380ms) with an
    RGB chroma split (520ms).
  - The copy row rises through a mask.
  - At rest, the shoe floats ±10 design px over 3s, with pointer parallax (not on
    touch) and slight scroll parallax. The ACCESSORIES group does not float: it
    stands on its shadow, drawn at full strength.
  - The first paint is held hidden (`data-zfa="boot"`) until the entrance is
    scheduled, so hydration never flashes the final frame.
  - It autoplays: the next slide after 6s, and any slide change restarts the 6s.
    It waits while the pause button (top right) is on, while keyboard focus is
    inside the hero, when less than half the hero is on screen and in a hidden
    tab.
- **Reduced motion** (`prefers-reduced-motion: reduce`):
  - Hero animations run at 0ms, with no tear, no float, no parallax and no swipe
    handler. The background jumps straight to the next gradient. No autoplay and
    no pause button.
  - The announcement bar stops rotating.
  - `globals.css` turns off every animation and transition under `[data-oz]`.
  - Any new motion must respect the same media query.
- **Weak devices:**
  - The WebGL background caps device pixel ratio at 1.5 and the canvas at 2.4M
    pixels.
  - The render loop runs only while a transition is moving.
  - If WebGL is unavailable or fails to compile, the canvas is hidden and the CSS
    gradient underneath shows instead. A lost context is handled.
  - The first BASKET photo loads with `fetchPriority="high"`. The others load at
    low or auto priority.
  - Keep new effects in CSS or the Web Animations API. No animation libraries.
- **Scroll, on the landing page and the Catalogs: a short, soft rise, once.**
  Product cards, category tiles, the standards row and section headings rise
  14px and go from 65% to full opacity over 0.6s on a gentle ease-out
  (`cubic-bezier(0.25, 0.6, 0.3, 1)`, the one exception to `--oz-ease`), 40ms
  apart, starting just before they come on screen. **Never fully hidden:** no clip, no empty plate. Only what is below the
  fold gets it, so nothing on screen jumps, and without script the page is
  simply still (`ZfSlideIn`). Nothing is tied to the scroll position.
- **Product gallery: it glides, it never cuts.** The main plate is a sideways
  scroll track, one photo per step: a swipe follows the finger, and arrows and
  thumbnails scroll to the photo. The photo leaving fades to 40% and settles to
  94% of its size, tied to the scroll position (`--off` per slide, set by
  `ImageCarousel`; not `animation-timeline`, which comes out mirrored in RTL).
  Under reduced motion it jumps, with no fade.
- **What does not animate:** anything already on screen at load, the rest of the
  product page and the footer.

## Imagery

- **Product photos:**
  - Real R2 gallery images through `next/image` (`primaryImageUrl`, plus a hover
    image where there is one).
  - Square 1:1 with `object-fit: cover` on a stone plate.
  - Always pass `sizes` that match the grid.
  - Never fabricate or substitute a product photo.
- **Hero:** cut-out webps and `shadow.webp` in `public/hero-airzone/`, placed
  by `airzone/slides.ts`. That file records each image's measured geometry, so
  re-measure if you swap a file.
- **Category tiles:**
  - Photos come from `components/zone-final/slides.ts`. They are placeholders: the
    shop's hero photograph plus free-licence Unsplash frames.
  - When real photos exist, that file is the one place to change.
  - Tiles use a plain `<img>` with `srcSet`. Unsplash URLs are resized by
    Unsplash's CDN, which does not spend Vercel image transformations.
  - Give each photo a `focus` so the crop keeps the subject.
- **Scrims:** a bottom-up dark gradient only where light text sits on a photo
  (`.zf-cat-img::after`).
- Share cards are static JPEGs (`public/og/`) built by
  `lib/scripts/generateBrandImages.ts`. See CLAUDE.md, "Metadata and share cards".

## Rejected, do not reintroduce

- The other colour schemes (`alt` newsprint and orange, `tech` white and orange),
  any accent colour, and any coloured or green button.
- Soft shape: pill buttons and chips, rounded plates or tiles.
- No outline (bare plates, a plain text line of sizes) and the ruled outline (1.5px
  ink rules).
- ALL-CAPS headings and titles (the old `/home` tokens) or typed-in capitals in
  copy.
- Any other display face (Barlow Condensed, Anton, Bebas Neue, Oswald, Big
  Shoulders, Saira Extra Condensed), body face (Inter, DM Sans, Barlow) or Arabic
  face (Plex Arabic for headings and body, Tajawal, Almarai, Noto Kufi, Readex,
  Changa, El Messiri, Alexandria).
- Airy density.
- Outlined text tiles for categories.
- Hiding the colour name on cards. Card name at small or large size, or at 800 or
  600 weight.
- The photo-slide hero. The liquid and bloom transitions. Every other hero word
  style. Every other BASKET photo, size, tilt or background.
- Hero autoplay, account or cart icons in the header, and shadows on cards.
- The interactive look switch itself, on any route.

## How to build a new storefront page

1. **Read first:** this file, the ADRs for the area (`docs/adr/`), and the glossary
   (`CONTEXT.md`).
2. **Route:** add `app/(storefront)/[lng]/<route>/page.tsx` as a server component.
   Guard with `isLocale(lng)` and call `notFound()` when it fails.
3. **Frame:** render the page inside `<ZfShell lng={lng}>`. Put content in
   `.zf-wrap`, sections in `.zf-sec`, and headings in `oz-heading zf-h1` /
   `oz-heading zf-h2`.
4. **Chrome:** add the route to `OWN_CHROME` in
   `components/storefront/StoreChrome.tsx`, currently
   `/^\/(ar|fr)(\/(products|clothes|accessories))?\/?$/`. If you skip this, the
   page draws two headers and two footers, and `StoreMain` adds a 64px top offset.
5. **Clear the fixed header:** pad the top as `.zf-cat-page` does. If the page has
   a full-bleed hero instead, wrap it in an element with `data-oz-hero`.
6. **Colour:** use `--oz-*` / `--zf-*` tokens only. No raw hex and no Tailwind
   palette colours.
7. **Reuse:** `ZfCard` for every product tile, plus `.zf-grid`, `.zf-chip`,
   `.oz-btn` + variant, `.oz-link`, `.oz-label`, `.zf-arrow`, `<Ltr>` and
   `formatDZD`. A genuinely new piece gets a `.zf-*` class in `zone-final.css`
   built only from tokens, and a recipe in this file.
8. **Copy:** add keys to `app/i18n/locales/{ar,fr}/`, in sentence case for
   headings.
9. **Metadata:**
   - Write `generateMetadata` with `alternates: localeAlternates(lng, path)` and
     `...socialMeta({ lng, title, description, path })` from
     `lib/storefront/seo.ts`. Never hand-roll `openGraph` / `twitter` (CLAUDE.md
     explains why).
   - Add JSON-LD through `JsonLd` where it fits.
   - Pages are indexable: do **not** add `noindex`.
10. **Check it:**
    - `/fr` and `/ar` at 375px and desktop widths.
    - RTL arrows and isolates.
    - Keyboard focus.
    - Reduced motion.
    - Run `npx tsc --noEmit`.

## Page status on `main`

| Route | State |
| --- | --- |
| `/` (`app/(storefront)/[lng]/page.tsx`) | Original Zone landing: `ZfShell` → Airzone hero (`data-oz-hero`) → `ZfCategories` → `ZfGrid` (New in) → `ZfStandards` → footer. It replaced the Collections-grid homepage of ADR-0006 and its FAQ section. |
| `/products`, `/clothes`, `/accessories` (`components/storefront/CatalogPage.tsx`) | Original Zone: `ZfShell` → `ZfCatalog`. |
| `/product/[shoeId]` | Original Zone: `ZfShell` → gallery, title and price, size picker and order form (`components/zone-final/zf-product.css`). In `OWN_CHROME`. |
| `/collection/[slug]`, `/order/[orderId]/confirm` | Still legacy Court Line under the shared `StoreNav` / `StoreFooter`. Move them to this look when they are next touched. Do not extend Court Line. |

## Legacy: Court Line

Court Line was the storefront's previous system: DM Mono throughout, a near-white
green-tinted ground, Pine Green prices and a Volt stamp, with `--sf-*` tokens under
`[data-storefront]` in `app/globals.css`. **It is superseded by Original Zone.** It
still draws the pages that have not moved yet (see the table above), plus the shared
`StoreNav` / `StoreFooter` and the shared controls that read `--sf-*` (inside
`[data-zf]` those tokens are remapped to the Original Zone palette). Do not use
Court Line for new work. Its full spec is in git history:
`git show b6e3463:DESIGN.md`.

## Admin

Everything above is the storefront. The admin (`/admin/*`) is a working tool on
shadcn's neutral tokens, and it follows one calm rule set so that colour keeps a
meaning. It was first applied to the Till (`components/admin/till/`).

- **Ink by default.** Toolbars, tabs, toggles and secondary buttons are neutral
  (`outline`/`ghost`); a selected segment is `bg-primary`. No per-button hues.
- **Green (`emerald-700`) means money in hand or the one commit action:** the price,
  the cash to take, a discount given, Confirm. Nothing decorative is green.
- **Amber (`amber-700` ink, `amber-500` borders) means owed or needs attention:**
  credit, Debt, a short size, an unpriced line, the problem blocking Confirm.
- **Red (`destructive`) is only for destroying:** throw away, void, remove. It is
  ink or a hairline, not a filled button, until the confirming question.
- **Kinds are words, not colours:** a bordered uppercase text label, muted.
- **Weights 400 and 500 only.** Hierarchy is size and space.
- **Radius ≤ 8px** (`rounded-md`); hairline `border` before any shadow; no coloured
  top-border accents on cards or dialogs.
- A destructive question restates what it destroys (items, total, who) and names
  both buttons by what they do ("Void sale" / "Keep sale"), never OK/Cancel.
