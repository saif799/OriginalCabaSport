# ADR 0012: Every Kind shares the shoe catalog shape; the tables keep their shoe names

## Status
Accepted — decided with the owner in [Catalog model for clothes and items without size or colour](https://github.com/saif799/OriginalCabaSport/issues/24) (wayfinder map #23). Where it calls the colour id the printed barcode, [ADR-0016](0016-a-label-barcode-names-the-colour-by-a-product-code.md) supersedes it.

## Context
The shop is adding clothes and accessories beside shoes. Some have no size (caps, bags, socks) and some have no colour. The catalog is Model (`shoe_models`) → colour variant (`shoes`, whose id is the printed barcode) → size (`shoe_inventory`, which holds the stock), and everything downstream points at `shoe_inventory.id`: orders, store sales, arrivages, the Borrower ledger, the gallery queue and the Movement Ledger (ADR-0004, ADR-0010).

## Decision
1. **One shape for every Kind.** Clothes and accessories are Models → colour variants → sizes exactly like shoes. An item without a size has one size row, **One Size**; an item without a colour has one colour variant named in a word ("Standard"). Nothing downstream learns that there is more than one kind of thing.
2. **Kind** (Shoes / Clothes / Accessories) is a fixed field on the Model. It can change at any time, except away from Shoes while a Borrower holds any of the Model.
3. **Size Scale** is picked per Model, pre-selected by Kind: Shoe EU (open, any number with halves), Letters (XS–XXXL, fixed), Clothing Numbers (even 34–56, fixed), One Size. It can change only while none of the Model's sizes holds a piece — "after that, correct the stock to zero first", in the owner's words. Sizes left at zero from the old scale keep their spelling (their history keeps the rows), and Add Stock no longer offers them. Sizes stay text; the scale is what orders and filters them.
4. **Borrowers and the Instagram gallery queue are Shoes only.** This narrows ADR-0003's Storage Location to Shoes; a Borrower is still a location, not a sale.
5. **Pricing is unchanged** — ADR-0002's size → colour → model resolution holds for every Kind.
6. **The rename stops at the language.** `CONTEXT.md` and the admin screens say Model, Piece, "Add Stock"; the tables (`shoe_models`, `shoes`, `shoe_inventory`, `lended_shoes`) and code identifiers keep their shoe names.

## Considered Options
- **A separate, flatter structure for accessories** (one stock count, no size rows): rejected — every stock path (`applyMovement`, orders, the ledger, labels) would have to handle two kinds of stock unit.
- **Free-text sizes for clothes**: rejected — typos split a size ("XL" / "xl") and nothing sorts or filters reliably. Shoe EU stays open only because halves and kids' sizes are real and numeric.
- **Renaming tables and code** (`shoes` → `variants`, …): rejected — a large change touching nearly every file, for no benefit to the owner. A reader meeting a hoodie in the `shoes` table should read this ADR, not "fix" it.

## Consequences
- The four existing size rows written as ranges ("41/42", "40/46/44", "43/44.5", "45/45.5" — zero stock, no orders, no history) are deleted when Size Scales land (`lib/scripts/deleteOffScaleSizes.ts`); every existing Model becomes Kind Shoes, scale Shoe EU. Deleting a size row sits outside `applyMovement` (ADR-0004), which is safe only because the script deletes nothing that holds stock or that any order, sale, arrivage, ledger, Borrower or gallery row points at.
- The storefront's numeric size filter (35.5–51.5) and its shoe wording ("Pointure", pairs) are not covered here — they belong to the clothes-on-the-storefront work.
