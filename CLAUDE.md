# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

when reporting information to me be extremly concise and sacrafice grammar for the sake of concision.

## Commands

Package manager is **pnpm** (`pnpm-lock.yaml`, `pnpm-workspace.yaml`).

```bash
pnpm dev                 # next dev
pnpm build               # next build
pnpm start               # next start
npx tsc --noEmit         # the only real typecheck (see gotcha below)

pnpm push                # drizzle-kit push — THE schema workflow used here
pnpm studio              # drizzle-kit studio
pnpm generate            # drizzle-kit generate (rarely used; drizzle/ is stale)
pnpm migrate             # drizzle-kit migrate

npx tsx lib/seed/seedDeliveryData.ts   # one-shot seed of delivery coverage tables from the legacy root JSONs
npx tsx lib/scripts/fixR2ImageUrls.ts   # dry-run rewrite of shoe_images.url onto R2_PUBLIC_URL (--apply to write)
npx tsx lib/scripts/generateBrandImages.ts      # re-cuts the share cards and site icons; commit the output
npx tsx lib/scripts/capiSmoke.ts        # sends one test Purchase through lib/storefront/capi to Meta's Test events
npx tsx lib/scripts/backfillStockMovements.ts   # dry-run rebuild of the Movement Ledger's past (--apply to write; re-runnable)
npx tsx lib/scripts/deleteOffScaleSizes.ts      # dry-run delete of size rows off their Model's Size Scale (--apply; never touches one with stock or history)
npx tsx lib/scripts/backfillProductCodes.ts     # dry-run count of colours without a Product Code (--apply gives each one; re-runnable; after `pnpm push` + deploy)
npx tsx lib/scripts/convertStoreSales.ts      # dry-run count of old store sales (--apply turns each into a pre-till Till Sale; re-runnable; after `pnpm push` + deploy)
```

Tests are Vitest (`pnpm test` -> `vitest run`), living in `tests/` against a PGlite test DB ([tests/testDb.ts](tests/testDb.ts)). Coverage is partial: `placeOrder`, `lib/stock` (movement, history, backfill), storefront products, and a smoke test.

**Gotcha:** `next.config.mjs` sets `typescript.ignoreBuildErrors` — a green `pnpm build` proves nothing about types. Run `npx tsc --noEmit` after changes.

**Gotcha:** `drizzle/` contains a single migration from an early commit and is not maintained. Schema changes are applied with `pnpm push` against the Neon database — after editing [lib/schema.ts](lib/schema.ts), push, don't generate a migration.

## Architecture

Next.js 16 App Router + React 19, Tailwind v4, shadcn/ui (new-york, `components/ui/`), Drizzle ORM on Neon Postgres, deployed on Vercel. `vercel.json` registers a daily cron on `/api/status` (delivery status sync) and pins functions to `fra1`, next to Neon's `eu-central-1` — Vercel does not move a function toward the visitor, and the default `iad1` added a transatlantic hop per DB round-trip (check `x-vercel-id: <edge>::<fn-region>::…` on any page).

### Two apps in one Next project

Decided in [docs/adr/0001-storefront-routing-and-pricing-model.md](docs/adr/0001-storefront-routing-and-pricing-model.md):

- **`app/(storefront)/`** — public customer store at `/`. Landing, the three Catalogs, product page, Collection page, checkout, order confirmation. `/` is the Original Zone landing (`ZfShell` + Airzone hero, categories, New in, standards strip) and the Catalogs render `ZfCatalog` through `components/storefront/CatalogPage.tsx`; `StoreChrome` (`OWN_CHROME`) keeps the shared `StoreNav`/`StoreFooter` off those routes because `ZfShell` draws its own. Checkout is restricted to the DHD provider and creates orders with the ready-to-ship `statusId` (whose row is named `prete a expedier` — with spaces; the underscored form is a courier `external_statuses` value, not the internal name). Storefront-only helpers live in `lib/storefront/` and `components/storefront/`.
- **`app/admin/(admin)/`** — internal inventory dashboard under `/admin/*` (products, add-shoes, arrivals, history, orders, customers, analytics, gallery, borrowers, rebalance, settings, `borrowers/[lenderId]` borrower detail). The route list lives in [components/admin/AdminSidebar.tsx](components/admin/AdminSidebar.tsx), and every page renders through the shared shell in [components/admin/AdminPage.tsx](components/admin/AdminPage.tsx).
- **`app/api/`** — REST routes used by client components of both apps. Admin-only mutations (product/model edits, image management, the Collections CMS) are namespaced under `app/api/admin/`; everything else is shared.
- [proxy.ts](proxy.ts) (Next 16's renamed `middleware.ts`) does two jobs: it gates the admin surface, then routes storefront locales. It tags storefront requests with the locale header the root layout reads for `lang`/`dir`; `/admin` is left untagged and stays `lang="en"` LTR.

### Storefront design

**Read [DESIGN.md](DESIGN.md) before touching anything under `app/(storefront)/`, `components/storefront/`, `components/zone/` or `components/zone-final/`.** The storefront look ("Original Zone") is locked: `DEFAULT_LOOK` in [components/zone-final/review.ts](components/zone-final/review.ts), tokens in the `[data-oz]` block of `app/globals.css` and in `components/zone-final/zone-final.css`. New pages go inside `ZfShell`, get added to `OWN_CHROME` in `components/storefront/StoreChrome.tsx`, and use `--oz-*`/`--zf-*` tokens, never raw hex. To change the look, change DESIGN.md first, then the code. The look switch and the prototype routes (`/home`, `/zone-alt*`, `/zone-03`, `/hero-airzone`, `/zone-final`, `/products-final`) live only on the `zone-final-look-switch` branch: don't bring them back to `main` unless the owner asks.

### Auth

`/admin/*` and every `/api/*` route **except an explicit allowlist** require a Session: the **Owner** (password: every page; PIN: the Till only, `/admin/till`) or an **Employee** (6-digit PIN: the pages the Owner ticks, never Settings or Analytics) — [ADR-0015](docs/adr/0015-employees-sign-in-by-pin-to-the-pages-the-owner-ticks.md), which supersedes part of [ADR-0005](docs/adr/0005-admin-auth-is-a-single-password-signed-cookie.md).

- [lib/auth/session.ts](lib/auth/session.ts) — HMAC-signed stateless cookie naming who signed in and how; PIN Sessions end at Algiers midnight. Also `hashPin` (keyed on `AUTH_SECRET`, so rotating it voids every PIN). Edge-safe (Web Crypto only, no Node built-ins) because `proxy.ts` imports it.
- [lib/auth/pages.ts](lib/auth/pages.ts) — **the** page map: which Page Access opens each `/admin` path and each API path *and method*. Unmapped = Owner only, so a new page or route needs an entry before an Employee can reach it.
- [lib/auth/employees.ts](lib/auth/employees.ts) — the only writer of `employees`, and the only code touching `access_pins` (the history read joins `employees` for names). Employees are disabled, never deleted.
- [lib/auth/protected.ts](lib/auth/protected.ts) — **the** allowlist, and it defaults closed: a new `/api` route is protected the moment it exists. Membership is per path *and method* — `/api/order` is public for `POST` (storefront checkout; the route itself guards any dashboard order posted there) and admin-only for `GET`/`DELETE`.
- [lib/auth/guard.ts](lib/auth/guard.ts) — `requireAdmin(request)` for route handlers (401 / 403), `requireAdminPage("<page>" | "owner")` for pages, `currentActor()` for who to name. The proxy only knows who signed the cookie; the guards read the person's **current** row, so disabling or re-ticking applies on their next request. **Every `page.tsx` calls `requireAdminPage` itself** (a layout is not re-rendered on client navigation; a client page needs a server `page.tsx` wrapper) — [tests/auth/everyRouteIsGuarded.test.ts](tests/auth/everyRouteIsGuarded.test.ts) enforces both. Don't remove either layer as "redundant".
- `GET /api/status` is the one route with two credentials (cron bearer *or* a Session holding Orders), because the Vercel cron and the admin sync button both call it.
- Requires `ADMIN_PASSWORD`, `AUTH_SECRET`, and `CRON_SECRET` — see `.env.example`.

**Gotcha:** the `matcher` in `proxy.ts` is load-bearing for security. It used to exclude `admin|api`; narrowing it again kills the gate silently. [tests/auth/proxyGate.test.ts](tests/auth/proxyGate.test.ts) replays the real regex to catch that.

Server components read `db` directly; client components `fetch` the `/api/*` routes. Writes call `revalidatePath`.

### Database access: two drivers on purpose

[lib/db.ts](lib/db.ts) exports both because neon-http has no transaction support:

- `db` — neon-http, default for all reads and non-atomic writes.
- `txClient()` — lazily-created WebSocket `Pool` client, the only way to get `.transaction()`.
- `Executor = typeof db | Tx` — helpers that must work both standalone and inside a caller's transaction take an `exec: Executor = db` parameter (see `flagNotifier`). The two drivers have slightly different static types, so such helpers narrow with `exec as typeof db`.

Any write that touches stock **and** another table (order rows, lend rows, notifier flags) must run inside `txClient().transaction()`.

### Data model ([lib/schema.ts](lib/schema.ts))

`shoeModels` (a style, e.g. "Air Force 1", carries `basePrice`/`compareAtPrice`) → `shoes` (a **color variant**, `varchar` PK that is its storefront link and Meta/Google id — never printed; carries optional `priceOverride`/`compareAtPriceOverride`) → `shoeInventory` (one row per **size**, holds `quantity` and optional `priceOverride`). `shoeInventory.id` is the unit of stock everything else points at. Pricing lives on the model since [ADR-0002](docs/adr/0002-model-level-pricing.md); see Pricing & money below.

**Clothes and accessories use the same three tables** ([ADR-0012](docs/adr/0012-every-kind-shares-the-shoe-catalog-shape.md)) — a hoodie is a `shoe_models` row; tables and identifiers keep their shoe names, only screens say Model / Piece / "Add Stock". `shoeModels.kind` (Shoes / Clothes / Accessories) and `shoeModels.sizeScale` (Shoe EU open-numeric, Letters, Clothing Numbers, One Size) live in [lib/catalog/kinds.ts](lib/catalog/kinds.ts) (pure, client-safe: `parseSize`, `compareSizes`, `canBeLent`, `raisesGalleryTasks`); the change rules (Kind can't leave Shoes while a Borrower holds any; scale can't change while any size holds a piece) in [lib/catalog/models.ts](lib/catalog/models.ts). `saveArrival` refuses a size off its Model's scale and files it under the scale's spelling ("xl" → "XL"). Sort sizes with `compareSizes`, never `Number(a) - Number(b)` — it orders letters wrongly.

**Website Visibility and Listed** (issue #25, `CONTEXT.md`): `shoeModels.websiteVisibility` (On website / Store only) is set on the Model only, independent of `archived` — an arrivage un-archives, never changes it. A Product is **Listed** when its Model is On website, neither level is archived, and it is priced, in stock and photographed; the rule is `unlistedReasons` in [lib/catalog/listing.ts](lib/catalog/listing.ts) (pure, client-safe), which both the storefront reads in `lib/storefront/products.ts` and the admin badges use, so they cannot disagree. Only Listed Products reach the catalog, search, Model filter, Collections, sitemap and `llms.txt`; `getStorefrontProductDetail` deliberately skips the rule, so every unlisted Product's page still opens and takes orders, and nothing is ever `noindex`ed. `getAdminCatalog()` is the admin read: every Product with its reasons.

**Product Code and Label** ([ADR-0016](docs/adr/0016-a-label-barcode-names-the-colour-by-a-product-code.md)): `shoes.productCode` — six random digits, unique, set by `saveArrival` with the colour's row ([lib/catalog/productCode.ts](lib/catalog/productCode.ts)), never updated; null only on an older colour the backfill hasn't reached. It names the colour, not the size, and goes to the Label and the Till only: never spread a whole `shoes` row into a response. [lib/labels/label.ts](lib/labels/label.ts) draws the 40×35 mm Label as a PDF (`labelFor`, `renderLabels`); the Labels page (`/admin/till/labels`, part of the Till, issue #48) prints a batch through [lib/labels/batch.ts](lib/labels/batch.ts) and `POST /api/till/labels` into Chrome's print dialog, recording nothing. The size is one constant until the owner measures a sticker.

- **Till Sales** ([ADR-0014](docs/adr/0014-a-till-sale-is-its-own-record-not-an-order.md), issue #45) — `till_sales` + `till_sale_lines` (a size, or a **Free Line**: a typed name, no size, no stock) + `paused_baskets`, written only by [lib/till/](lib/till/). `confirmTillSale` runs in one transaction: re-runs the pure Basket maths ([lib/till/basket.ts](lib/till/basket.ts), shared with the screen so they cannot disagree), freezes each line's List Price **server-side at Confirm** (the client sends `shownListPrice`; a changed price on an untouched line is refused 409 with the fresh ones), takes the next Sale Number for the Algiers shop day under an advisory lock, and sells through `applyMovement({ reason: "sale", tillSaleId })`. `id` is minted by the screen, so a repeated Confirm returns the first sale. Stock at 0 never refuses a sale; `oversold` comes back for the toast. `voidTillSale` marks the sale (today's only, once) and returns item lines through `cancel`; Free Lines move nothing. `till_sale_id` on `stock_movements` is the ledger link (never together with `order_id`). Pre-till sales (`pre_till`) are converted old store sales: one line, no prices, no Seller. Money columns are null on them. The screen is [components/admin/till/](components/admin/till/); lookup by Product Code or name is [lib/till/lookup.ts](lib/till/lookup.ts) (no cost, no holdings). `store_sales` is still defined, read only by `lib/till/convertStoreSales.ts` (`npx tsx lib/scripts/convertStoreSales.ts --apply`, after `pnpm push` + deploy); dropping it is a follow-up commit. Analytics count Pieces of non-voided Till Sale item lines (`STORE_PIECES` in `lib/analytics.ts`); the Store sales tab on `/admin/orders` lists Till Sales.
- **`customers`** — people the shop chose to record (issue #43): name, `canonicalPhone` (unique), optional note; never deleted. Written only by [lib/customers/customers.ts](lib/customers/customers.ts) (`addCustomer`/`updateCustomer` refuse a phone another Customer holds with a `PhoneTaken` carrying them → routes answer 409). Online orders are **never linked**: `getOnlineOrdersForCustomer` matches `orders.telephone` live by Canonical Phone, and checkout never creates a Customer. `/admin/customers` is the grantable `customers` page; the picker (`components/customers/CustomerPicker.tsx`) is what the Till opens. Needs `pnpm push` for the table.
- **Debt and `repayments`** (issue #44) — a Customer's Debt is **never stored**: it is the Credit Parts of their non-voided Till Sales minus their non-voided Repayments, floored at zero, worked out by [lib/customers/credit.ts](lib/customers/credit.ts) (`getDebts`, one grouped read for many). That file is the only writer of `repayments`: `takeRepayment` (idempotent on the screen-minted id, locks the Customer's row, refuses above the Debt; `RepaymentRefused` carries the Debt), `voidRepayment` (Owner only, any day, keeps the row), `getCustomerStatement`. A Repayment links to no Till Sale, even one taken in the same step as an all-cash sale (`repayment` on `confirmTillSale`'s draft, same transaction). `POST /api/customers/<id>/repayments` opens to `till` only; `POST /api/repayments/<id>/void` is deliberately absent from the page map, so only the Owner's password reaches it.
- **`ordersTable`** — PK is the **delivery provider's tracking number**, not a generated id. `provider` says which company shipped it; `statusId` FKs `status_groups_table` (note the misspelled export `stautsGroupsTable`); `borrowerId` is set when a borrower placed the sale from their own held stock.
- **`status_groups_table`** — maps our internal status names to arrays of `external_statuses` strings returned by providers. Status ids are resolved from names (and back) through [lib/orders/status.ts](lib/orders/status.ts), the single place they're defined; `ordersTable.statusId` still carries a hardcoded default. The legacy `ordersTable.status` varchar column that used to duplicate `statusId` has been dropped (issue #9).
- **`borrower` / `LendedShoes`** — an append-only signed ledger, not a balance. Lending inserts `+n`, returning inserts a row, and a borrower-placed order inserts `-1`. Holdings are always `SUM(quantity)`. Owner↔borrower rebalancing is computed live in `GET /api/rebalance` — there is no stored table.
- **`arrivals` / `arrivalItems`** — an "arrivage" (received shipment). `arrivalItems.quantity` is an immutable snapshot of what arrived, deliberately not kept in sync with live `shoeInventory.quantity`.
- **`stock_movements`** — the Movement Ledger ([ADR-0010](docs/adr/0010-stock-movements-are-recorded-in-a-ledger.md)): one row per size per `applyMovement` call, `groupId` tying a call's rows into one event. It records, it never decides — no quantity is read from it. `actorKind`/`actorEmployeeId` name who made it (both null: a customer's checkout, the cron sync, or a row older than Employees). `reconstructed` rows are the backfill's reading of the past and carry no before/after. Read it through [lib/stock/history.ts](lib/stock/history.ts) (`getMovementHistory`, `getHistorySummary`), which is what `/admin/history` renders; the nine reasons group into Event Families in [lib/stock/eventFamily.ts](lib/stock/eventFamily.ts).
- **`shoeImages`** — R2 gallery per color variant; `isPrimary` is the catalog thumbnail, `sortOrder` the carousel order.
- **`storefrontCollections` / `storefrontCollectionItems`** — the Collections CMS ([ADR-0006](docs/adr/0006-collections-replace-homepage-rails.md)): a hand-picked, ordered set of colour variants with an image, a `slug` and a page at `/[lng]/collection/<slug>`. The homepage no longer shows them: the Original Zone landing replaced ADR-0006's Collections grid and its FAQ section, so Collection pages still serve at their slugs but nothing on `/` links to them (`getVisibleCollections()`, `CollectionCard`, `FaqSection` and `components/storefront/Hero.tsx` are currently unused). Read them through [lib/storefront/collections.ts](lib/storefront/collections.ts) — `getVisibleCollections()` for a grid, `getCollectionBySlug()` for the page. `imageUrl` is always derived server-side from `imageKey` (the R2 object key), the same rule as `shoeImages`. Three separate not-showing states, deliberately not one flag: *Incomplete* (no image) never renders, *Hidden* (`isVisible = false`) 404s its route, *Empty* (no live pick) drops out of `getVisibleCollections()` but keeps serving its URL.
- **`ImageNotifierTable`** — a work queue for "add/remove this variant's photo from the Instagram gallery", consumed by `/admin/gallery` (the route was called `/admin/notifier` until issue #15; the API is still `/api/notifier/*`).
- **Delivery coverage tables** (`dhd_wilayas`, `dhd_communes`, `dhd_tarifs`, `yalidine_wilayas`, `yalidine_communes`) — the DB replacement for the root-level `communes.json`, `tarifs.json`, `yalidinCommunes_withExpressDesk.json`. Read them through [lib/delivery/coverageData.ts](lib/delivery/coverageData.ts), never re-import the JSONs. (`wilayas.json` is still imported for wilaya display names in analytics and the orders table.)

### Stock invariants

[lib/stock/movement.ts](lib/stock/movement.ts) exports `applyMovement`, the single entry point for every Stock Movement — no route, server action, or script writes `shoeInventory.quantity`, `LendedShoes`, `ImageNotifierTable`, or `stock_movements` directly (see [ADR-0004](docs/adr/0004-all-stock-movement-goes-through-lib-stock.md)). Every call also writes its Movement Ledger rows in the same transaction (ADR-0010). It takes a discriminated union with a required `actor` (pass `currentActor()` from routes, `null` when nobody), keyed on `reason` (`sale`, `borrower-sale`, `cancel`, `retour`, `echange-return`, `arrival`, `lend`, `return`, `correction`) and an optional `exec` to enlist in a caller's transaction.

1. Selling decrements **one unit per distinct `shoeInventory.id`**, floored at zero; cancel/retour adds it back exactly.
2. Only **Shoes** reach a Borrower: `lend` and `borrower-sale` of any other Kind throw `MovementRefused` (ADR-0012). A borrower-placed order also inserts a `-1` `LendedShoes` row (and `+1` on cancel/retour), so the borrower's holdings drop while the owner's store count is untouched. `lend`/`return` move `LendedShoes` only — they never touch `shoeInventory.quantity` (a Borrower is a Storage Location, not a sale — see [ADR-0003](docs/adr/0003-borrower-ledger-is-a-location-ledger.md)).
3. The gallery notifier (folded into the same module) fires **only for Shoes, and only when Physical Quantity (`shoeInventory.quantity`) crosses the zero boundary** — `"remove"` when stock just hit 0, `"restock"` when it was 0 before the increment. Never key a gallery decision off Store-Held Stock (`lib/stock/availability.ts`); that governs lending, not sellability.
4. A size an arrivage creates is inserted at zero and filled by the same `arrival` movement, marked `created`: it gets its ledger row and **no** gallery flag.

### Delivery providers

[lib/delivery/](lib/delivery/) abstracts the shipping companies behind `DeliveryProvider` (`createOrder` / `deleteOrder` / `fetchStatuses`). Route handlers call `getProvider(order.provider)` and never talk to a courier API directly.

- **DHD (Ecotrack)** — `platform.dhd-dz.com/api/v1`, default provider. `fetchStatuses` walks every page of `get/orders` (40 a page), which only lists parcels DHD still considers active, then asks `get/trackings/info` (≤100 per call) for our in-flight orders that listing no longer carries. The two answer in different vocabularies — `get/orders` in snake_case (`livré_non_encaissé`), `trackings/info` in coarser French labels (`Livre non encaissé`, `Retours prêts`) — and both must be in `status_groups_table.external_statuses`; an unmapped label leaves the order where it is and is logged by the sync. Undecided Échanges are in flight too: their Return Leg has to be seen returning before they can be resolved (ADR-0009).
- **Yalidine** — built on [lib/Yalidin/parcel.ts](lib/Yalidin/parcel.ts); needs Yalidine's own commune spelling + `stopdeskId`, resolved from `yalidine_communes`. Parts of it are still unverified against the live API (see [PAGES-TO-CHECK.md](PAGES-TO-CHECK.md)); `YALIDINE_FROM_WILAYA` sets the origin.
- `GET /api/status` fans out to every provider, tolerates individual provider failures, and only updates orders whose id already exists in our table (parcels created manually in a courier dashboard are ignored).
- **Échanges (`type = 2`, DHD only) are not synced like other orders** ([ADR-0009](docs/adr/0009-echange-resolved-from-both-dhd-exchange-legs.md)). An Échange's own tracking goes to a *return* status the moment the swap succeeds, so the generic path never applies a return status — or the `retour` movement — to one; `resolveEchanges` in [lib/orders/echange.ts](lib/orders/echange.ts) decides it from the `<tracking>-EXCH` Delivery Leg instead (delivered → `Livre` + `echange-return` of the Returned Pairs; absent 24h after the return was first seen → refused, plain `retour` of the Outgoing Pairs). Once decided (`orders.echange_resolved_at`), its own tracking never writes its status again. An Échange is started only from its Original Order's "Échanger" row action, which links the lines it takes back in `echange_returns`; `placeOrder` refuses `type = 2`. Legacy Échanges (no link) get statuses, never stock movements.
- Coverage data is refreshed from `/admin/settings` via `POST /api/settings/sync/{dhd,yalidine}`.

### Pricing & money

Prices are **integer DZD**, resolved 3 levels root-to-leaf via `resolveProductPrice`/`resolveCompareAtPrice` in [lib/helpers.ts](lib/helpers.ts): `shoeInventory.priceOverride` (size) → `shoes.priceOverride` (color) → `shoeModels.basePrice` (model), first non-null wins ([ADR-0002](docs/adr/0002-model-level-pricing.md), which superseded the older variant-level scheme). An unpriced Product (a stocked size resolving to `<= 0`) is not Listed — see Website Visibility and Listed above. `ordersTable.montant` is a `varchar` (provider-shaped) and is cast to numeric in SQL for analytics. Display helpers (`formatDA`, `formatCompact`, chart palette) live in [lib/format.ts](lib/format.ts). Analytics revenue = `SUM(montant)` of **delivered** orders only; store sales (Till Sales) carry no revenue here and are counted as units.

### Image uploads (Cloudflare R2)

[lib/r2.ts](lib/r2.ts) uses the S3 SDK against `<accountId>.r2.cloudflarestorage.com`.

Uploads are stored as **one R2 object** and resized on read by Vercel's image optimizer ([ADR-0008](docs/adr/0008-images-are-resized-on-read-by-vercel.md), which superseded the write-time pipeline of [ADR-0007](docs/adr/0007-uploaded-images-are-transformed-at-write-time.md) because sharp could not be deployed to Vercel from pnpm). `next/image` reaches it through a `remotePatterns` entry built from `R2_PUBLIC_URL`; there is no custom loader and no image processing in the deployed runtime. The browser still downscales to 2000px before posting ([lib/images/downscale.ts](lib/images/downscale.ts)) — that was never for `next/image`'s benefit, it protects mobile upstream and keeps the request under Vercel's 4.5 MB body limit — and since nothing re-encodes downstream, `CLIENT_MAX_EDGE` is now the ceiling on what the storefront can serve and `CLIENT_WEBP_QUALITY` the only quality setting in the path. It skips its own downscale for a file under `ALREADY_SMALL_BYTES` (300 KB) that needs no resize. `POST /api/r2/presigned-url` is the fallback for a browser that cannot downscale; since ADR-0008 it stores the same shape of object as the normal path.

sharp is a **devDependency**, not a runtime one: [lib/scripts/generateBrandImages.ts](lib/scripts/generateBrandImages.ts) still draws the share cards with it locally. **Gotcha:** `lib/images/renditions.ts` cannot be deleted. 116 rows written under ADR-0007 store a key ending `_800.webp` that has an `_400` and `_1600` sibling in the bucket which no column records, so `allRenditionKeys` is what a delete expands to find them — dropping it leaks two orphans per delete for that half of the gallery. It must stay total over all three generations of key (pre-ADR-0007 single objects, ADR-0007 trios, and everything since), which is what [tests/images/renditions.test.ts](tests/images/renditions.test.ts) pins down. A delete goes through `deleteImage` in [lib/images/transform.ts](lib/images/transform.ts). The S3 endpoint is confined to authenticated calls (put/delete/presign) — it cannot serve public GETs. Browser-facing URLs are built by `buildR2PublicUrl(key)` from **`R2_PUBLIC_URL`** (a custom domain bound to the bucket, or `https://pub-<hash>.r2.dev`), which throws rather than falling back if it is unset or still points at `.r2.cloudflarestorage.com`. `POST /api/admin/images` derives the stored `url` from the key server-side and ignores any client-supplied url, so the R2 object key in `shoeImages.cloudflareImageId` is the single source of truth. After changing `R2_PUBLIC_URL`, rewrite existing rows with `npx tsx lib/scripts/fixR2ImageUrls.ts --apply`.

### Metadata and share cards

Titles, descriptions and JSON-LD are per-locale and already thorough; the helpers are in [lib/storefront/seo.ts](lib/storefront/seo.ts) and the prose lives in `app/i18n/locales/{ar,fr}/`, never as a French constant in the helper.

- **`socialMeta()` is how a storefront page declares its `openGraph`/`twitter` pair** — don't hand-roll one. Next *replaces* those blocks rather than merging them, so a page that writes its own `openGraph.title` silently drops the root layout's `type` and `siteName`, and a page that writes no `twitter` block inherits the root's French one onto `/ar`. Both failures are invisible in the browser.
- **The share cards are static files**, `public/og/og-{fr,ar}.jpg`, cut from the hero photograph by `lib/scripts/generateBrandImages.ts` along with `app/icon.png` / `app/apple-icon.png`. They are JPEG, not webp, and generated ahead of time rather than by an `opengraph-image.tsx` route, because the scraper that matters here is WhatsApp's. For the same reason `socialMeta()` **appends** the brand card after a product's own webp photographs instead of choosing between them: a scraper takes the first og:image it can decode, so the shoe wins where webp works and the JPEG catches the rest.
- The type in those cards is drawn by librsvg through sharp using **system fonts** (Impact standing in for Anton, Segoe UI/Tahoma for Arabic) and is baked into the pixels — no font ships. Regenerating on a machine without them silently changes the artwork.

## Known rough edges

- **`revalidatePath` targets must use the `/admin/...` paths.** Every call was repointed after the admin dashboard moved out of `/`; a bare `revalidatePath("/")` now refreshes the *storefront*, not the inventory listing. Storefront pages read the database directly in Server Components (there is no catalog API — the `/api/products*` routes were deleted in issue #19), so they need no revalidation — admin pages do.
- `PAGES-TO-CHECK.md`, `storefront_plan.md`, and `yalidinplan.md` predate the move and name some routes that no longer exist (e.g. `/admin/inventory`; the real edit page is `/admin/products/[shoeId]/edit`).
- [ADR-0001](docs/adr/0001-storefront-routing-and-pricing-model.md) §1 (data-driven hero) and §3 (variant-level pricing) are superseded by [ADR-0002](docs/adr/0002-model-level-pricing.md) — the hero is the hardcoded Airzone hero (`components/zone-final/airzone/`), and pricing resolution is the 3-level scheme in Pricing & money above, not ADR-0001's `priceOverride → basePrice → 0`.
- `lib/dhdHelpers/` and `lib/Yalidin/*.ts` (other than `parcel.ts`) are one-off `npx tsx` data-munging scripts, not app code.

## Environment

`.env` at the repo root: `DATABASE_URL` (Neon), `NEXT_PUBLIC_DHD_API_KEY`, `YALIDINE_API_ID` / `YALIDINE_API_ID_TOKEN` / `YALIDINE_API_ID_URL` / `YALIDINE_FROM_WILAYA`, `R2_ACCOUNT_ID` / `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` / `R2_BUCKET_NAME` / `R2_PUBLIC_URL` (legacy `NEXT_PUBLIC_R2_PUBLIC_URL` is still read as a fallback), `NEXT_PUBLIC_BASE_URL`, `NEXT_PUBLIC_WHATSAPP_NUMBER`, `FB_PIXEL_ID`, `GA_MEASUREMENT_ID`, `CONVERSION_API_ACCESS_TOKEN` (+ optional `META_CAPI_TEST_EVENT_CODE`), plus the auth trio `ADMIN_PASSWORD` / `AUTH_SECRET` / `CRON_SECRET`. See [.env.example](.env.example) for the full list. `NEXT_PUBLIC_BASE_URL` now feeds SEO canonicals only — the storefront reads the database directly and has no catalog API to fetch.

`FB_PIXEL_ID` and `GA_MEASUREMENT_ID` are deliberately **not** `NEXT_PUBLIC_` and deliberately not editable fields on `/admin/settings` — `/admin` has no authentication, so a DB-backed tracking id would be a public write endpoint for anyone to repoint the storefront's tracking. They are read in [app/(storefront)/layout.tsx](<app/(storefront)/layout.tsx>) and passed down; unset means no tracking script renders at all. See the header comment on [components/storefront/PurchaseTracker.tsx](components/storefront/PurchaseTracker.tsx) for why Meta's revenue figure will not match `/admin/analytics`.

### Meta reporting: two halves of one event

The Pixel reports from the browser ([lib/storefront/pixel.ts](lib/storefront/pixel.ts) is the one place `window.fbq` is touched) and the Conversions API reports the same Purchase from the server ([lib/storefront/capi.ts](lib/storefront/capi.ts)), because ad blockers remove the browser half in a way that is not random — it skews toward the segments delivery is being trained on.

**The deduplication contract is load-bearing.** Both halves send `event_id = ordersTable.id` (the courier's tracking number) with `event_name = "Purchase"`; Meta keeps the first arrival and drops the second for 48h. Send a different id, or omit it, and every storefront order is counted twice — which silently doubles reported ROAS. `value` must agree too, since which half lands first is a race, so both read it from [lib/storefront/purchaseContents.ts](lib/storefront/purchaseContents.ts) rather than resolving prices themselves.

- The server half fires from `POST /api/order` inside `after()`, and **only when `draft.source === "storefront"`** — an order typed into an admin form did not come from an ad.
- `value` is merchandise only, never `ordersTable.montant`: that carries the DHD tarif, which swings by wilaya and would have Meta bid on how far away a customer lives.
- `capi.ts` swallows every failure and no-ops when `FB_PIXEL_ID` or `CONVERSION_API_ACCESS_TOKEN` is unset. An order must never fail because Meta returned a 500.
- `_fbp` / `_fbc` are first-party cookies the pixel drops on our own domain, so the route reads them straight off the request — they are the strongest match signal and are sent unhashed. The phone is hashed, built on `phoneKey` so it yields the same `213…` string the browser hashes.
- `META_CAPI_TEST_EVENT_CODE` routes events to Events Manager > Test events instead of live data. Must be empty in production.

## Working conventions (from AGENTS.md)

- **Issues and specs live in GitHub Issues**, driven by the `gh` CLI — see [docs/agents/issue-tracker.md](docs/agents/issue-tracker.md) and the label vocabulary in [docs/agents/triage-labels.md](docs/agents/triage-labels.md).
- **[CONTEXT.md](CONTEXT.md) is the domain glossary** and `docs/adr/` holds accepted decisions. Read the ADRs covering an area before changing it, use the glossary's exact terms in issues/tests/proposals, and if a change contradicts an ADR say so explicitly rather than silently overriding it.
- **`docs/perf/` holds dated performance baselines** — measured numbers for the storefront, each with the method needed to re-run it. They are diagnoses, not decisions: nothing there is binding, and a stale one is just an old measurement. Newest first: [after-parallel-reads-2026-09-09.md](docs/perf/after-parallel-reads-2026-09-09.md), [baseline-2026-09-08.md](docs/perf/baseline-2026-09-08.md).
