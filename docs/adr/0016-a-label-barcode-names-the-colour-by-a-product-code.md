# ADR 0016: A Label's barcode names the colour, by a Product Code apart from its id

## Status
Accepted. Decided with the owner in [Barcode scheme: what a label encodes](https://github.com/saif799/OriginalCabaSport/issues/31) (wayfinder map #23).

## Context
The till scans a Label on every piece. Until now the colour id (`shoes.id`, 11 hex characters) "doubled as the printed barcode". [The printing research](https://github.com/saif799/OriginalCabaSport/issues/30) measured it: as CODE128 at a dependable 2 dots per bar on a 203 dpi printer, it is about 44 mm wide, wider than the 40 mm label. Shortening the id is not an option either. It is the Product's storefront link (`/product/<id>`), its JSON-LD `sku`/`mpn`, and the id Meta and Google already hold, so changing it breaks every link shared to a story or a chat.

## Decision
Each Product (a colour) gets a **Product Code**: six random digits, 100000–999999, unique. It is given when the colour is created, and the colours that already exist get one once. It never changes and is never reused, even after the colour is archived. A Label prints it as CODE128 (about 22 mm), with the digits underneath, so it can be typed when a label won't scan. It appears only on the Label and at the Till, not in the admin pages or on the storefront. The colour id keeps every job it has outside the shop.

The code names the **colour, not the size**. A scan finds the Product and the Till asks which size; a One Size item goes into the basket straight away. The Label therefore carries **no size**, and one Label fits every size of a colour.

The Label (40×35 mm) shows the store name ("Original zone" for now; the owner may drop it if it crowds the label), the Model name, the colour name, the colour's price, and the barcode with its digits. Where one size has a price of its own (20 of 487 colours today), the Label still shows the colour's price and the Till charges the size's. Every piece carries our Label. A brand's own EAN tag is never scanned.

## Considered Options
- **One code per size**: one scan is one exact item, with no size tap and no chance of a wrong tap. Rejected by the owner: a code per colour means one Label for every size of it, and the size tap is accepted.
- **Keep the colour id as the barcode**: too wide for the label at a reliable bar width, and shortening it breaks shared links.
- **EAN-13 in the in-store range (prefix 2)**: about 28 mm and the supermarket format, but 13 digits to type by hand against 6.
- **Numbers in sequence**: rejected for random digits, so a mistyped digit rarely lands on another real colour.
- **Also scan brand EAN tags**, linked to their size at Add Stock: rejected. One way of scanning, which works for pieces with no tag or an unreliable one.

## Consequences
- `shoes.id` no longer doubles as the barcode. Once this is built, the comments saying it does (CLAUDE.md, `lib/arrivals/validate.ts`, `lib/storefront/seo.ts`) need updating. The JSON-LD keeps the colour id.
- `printShoeLabels` in `lib/print.ts` (orphaned, its barcode too wide and clipped) is replaced, not revived. The new label drops the size range and adds the colour name.
- No labels from the old scheme are in the shop, so nothing has to keep scanning.
- A price change makes the Label's price wrong until it is reprinted. When labels print and from which screen is the label printing flow, still open on the map.
