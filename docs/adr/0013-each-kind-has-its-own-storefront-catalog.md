# ADR 0013: Each Kind has its own storefront Catalog; `/products` stays the shoes one

## Status
Accepted — decided with the owner in [Clothes on the storefront](https://github.com/saif799/OriginalCabaSport/issues/26) (wayfinder map #23).

## Context
Some clothes and accessories now go online beside shoes (ADR-0012 gave every Model a Kind and a Size Scale; Website Visibility decides which ones are Listed). The storefront had one catalog page, `/products`, whose size filter is a single row of numbers. Clothing Numbers (34–56) collide with shoe sizes — a pair of trousers in 42 is not a shoe in 42 — and Letters and One Size are not numbers at all. The homepage is Collections only (ADR-0006), so the catalog is where browsing happens.

## Decision
Kinds never share a Catalog. `/products` keeps its URL and becomes the **Shoes** Catalog; Clothes and Accessories get their own pages at `/clothes` and `/accessories`, with the same filters, search and sort, each scoped to its Kind. The header names each Kind's Catalog and shows a link only while that Catalog has a Listed Product; an empty one still opens with an empty state, like an Empty Collection. Product pages stay at `/product/<id>` for every Kind, so a Kind change moves a Product between Catalogs without breaking its link. A Collection may still mix Kinds — it is curation, not classification.

The site-level pitch stays "authentic basketball shoes"; only product-level text names the item's own Kind.

## Considered Options
- **One mixed catalog with no Kind on the storefront** — first chosen by the owner, then dropped once the size filter came up: putting every Kind's sizes in one place was judged confusing.
- **One catalog with Kind chips (`?kind=`)**, with or without Kind links in the header: rejected with the same reasoning — one page, one size filter, three Kinds.
- **Renaming `/products` to `/shoes`**: not taken — the URL is already in ads, bios and search results, and the site stays shoes-led.

## Consequences
- `/products` is shoes only although its name says "products". There is no page listing every Kind; search on one Catalog links to matches in the others rather than showing them.
- `/clothes` and `/accessories` are public URLs once shared, held to the same "a shared link keeps resolving" rule as Collection Slugs.
- A size filter only ever compares sizes within one Size Scale, in one section per scale the Catalog uses; One Size is never a filter choice.
