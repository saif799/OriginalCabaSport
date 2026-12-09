# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

**Storefront customers — hoopers first.** The core audience is Algeria's basketball community: players and sneaker fans, usually on a phone, often arriving from Instagram or a Meta ad, deciding on one pair and wary of fakes. A growing second audience is general sportswear buyers (clothes and accessories are now sold too). They read Arabic first, French second.

**Admin users — the Owner and the shop's Employees**, on both phone and PC.
- The **Owner** (password) runs everything: stock, arrivals, orders, Borrowers, analytics, Collections, settings, Employees.
- **Employees** (6-digit PIN) reach only the pages the Owner ticks; the Till (`/admin/till`) is the main one — selling at the counter, finding a Product by its Product Code (Label barcode) or name, recording a Customer and their Debt.

## Product Purpose

One Next.js app with two surfaces for Original Caba Sport (OCS), an Algerian shop selling authentic basketball shoes, plus clothes and accessories:

- **Storefront** (`/`, `/ar`, `/fr`): lets a customer browse Listed Products by Kind and Collection and order cash-on-delivery, delivered in 24–48h to all 58 wilayas. Success: a confident order from a phone, with no doubt about authenticity.
- **Admin** (`/admin/*`): the shop's whole operating system — stock that is always right (every movement through one ledger), courier orders synced from DHD/Yalidine, counter sales at the Till, Customers and their Debt, Borrowers, the Instagram gallery queue. Success: staff do the day's work fast and the numbers can be trusted.

## Positioning

100% authentic basketball shoes in Algeria, from a real shop with a public track record — not an anonymous Instagram reseller. Authenticity is the claim every surface serves.

## Operating Context

- Storefront traffic is mobile, Arabic-led (routing default `ar`, RTL), French complete as fallback. Shared via WhatsApp and Instagram; share cards are built for WhatsApp's scraper.
- Payment is cash on delivery; WhatsApp is the customer contact channel.
- Admin is used both at the shop counter (Till, Labels with barcodes, possibly a scanner) and on the go from a phone. Admin is English, LTR.
- Couriers: DHD (default, Ecotrack) and Yalidine; a daily cron syncs delivery statuses.
- Shop day and PIN Sessions follow Algiers time.

## Capabilities and Constraints

- Prices are integer DZD (DA), resolved size → colour → Model.
- Domain vocabulary is fixed in [CONTEXT.md](CONTEXT.md) (Model, Kind, Piece, Listed, Collection, Till Sale, Debt, Borrower…); screens use it, tables keep legacy `shoe` names.
- An unlisted Product's page still opens and takes orders; only discovery is removed.
- Employees never reach Settings or Analytics.
- Decisions are recorded in `docs/adr/`; read the relevant ADR before changing an area.

## Brand Commitments

- Name: **Original Caba Sport**, short wordmark **OCS**; written together as "Original Caba Sport (OCS)".
- Tagline (fr): "Chaussures de basketball 100% authentiques en Algérie".
- Bilingual storefront prose lives in `app/i18n/locales/{ar,fr}/`, never hardcoded French.
- The storefront's visual system is recorded in [DESIGN.md](DESIGN.md) ("Original Zone", locked; it supersedes "Court Line"). Read it before any storefront UI work.

## Evidence on Hand

Confirmed to exist (assets not yet in the repo; ask before using specifics):
- The shop's **Instagram account** and posting history / following.
- A **physical shop** customers can visit (address not recorded here).
- **Real customer reviews and photos.**

Also in repo: real product photography (R2 gallery), hero photograph and share cards (`public/og/`). Do not fabricate review text, counts, follower numbers, ratings or press.

## Product Principles

1. **Authenticity is shown, not shouted** — real shop, real photos, real customers carry the claim.
2. **Phone-first, Arabic-first** on the storefront; French must never break.
3. **Stock truth over convenience** — every Piece accounted for; screens never imply a number the ledger doesn't hold.
4. **Fast at the counter** — Till and frequent admin tasks optimised for repetition on phone and PC.
5. **One rule, one place** — storefront and admin read the same rules (Listed, pricing, Basket maths) so they cannot disagree.

## Accessibility & Inclusion

- Storefront must work fully in RTL (Arabic) and LTR (French).
- No formal standard set beyond that; DESIGN.md holds AA contrast as a floor.
