# Domain Glossary (CONTEXT.md)

Canonical terminology and concepts for the OCS Inventory & Storefront project.

## Storefront & Product Concepts

### Product (Storefront)
A public-facing item available for browsing and purchasing. Corresponds to a specific color variant of a model (a `shoes` record in the database, e.g., "Air Force 1 - Black"). A Product features its own Cloudflare R2 image gallery, pricing, and size availability. It can be browsed to only while it is Listed; its own page answers either way.

### Model
A style the shop sells, of any Kind (e.g., "Air Force 1", "Tech Fleece Hoodie", "Jordan Cap"). Groups one or more colour variants (`shoes`), each of which holds one row per size. Shoes, clothes and accessories all have exactly these three levels — Model → colour → size — so an item without a size has a single size, One Size, and an item without a colour still has one colour variant whose colour the owner names in a word ("Standard", "Multicolor"); there is no "no colour". On the storefront, switching colors navigates between products sharing the same Model. See ADR-0012.
_Avoid_: Shoe Model (the pre-clothes name, still on `shoe_models` and in code — the tables keep their `shoe` names, the language does not)

### Kind
What sort of thing a Model is: **Shoes**, **Clothes** or **Accessories** — a fixed list, one per Model, inherited by its colours and sizes. Kind is *classification*: unlike a Collection, every Model has exactly one, and it follows from what the item is. Only **Shoes** can be held by a Borrower or raise a task in the Instagram gallery queue (`/admin/gallery`); so a Model's Kind cannot leave Shoes while a Borrower holds any of it.
_Avoid_: Category, type (reserved for a future finer taxonomy such as Basketball / Running)

### Size Scale
The set of sizes a Model is sold in, picked per Model — the Model's Kind only pre-selects it (Shoes → Shoe EU, Clothes → Letters, Accessories → One Size). The scales are:
- **Shoe EU** — open: any number, halves included (31.5, 40.5, 47.5), kids' sizes too.
- **Letters** — fixed: XS, S, M, L, XL, XXL, XXXL.
- **Clothing Numbers** — fixed: the even numbers 34 to 56.
- **One Size** — fixed: the single size One Size.

Every size a Model is stocked in belongs to its Size Scale, which is what orders and filters them. A Model's Kind can change at any time; its Size Scale only while none of its sizes holds a piece (correct the stock to zero first).

The same number can mean two sizes: a Shoe EU 42 and a Clothing Numbers 42 are different sizes, so a size is only ever compared within its own scale. On the French storefront a Shoe EU size is a *pointure* and any other a *taille*; Arabic says *المقاس* for all.

### Piece
One unit of stock of one size, whatever the Kind: a pair of shoes, one hoodie, one cap. Stock, sales, returns and the Movement Ledger all count in Pieces.
_Avoid_: pair (the pre-clothes word, still in older ADRs and in code), unit, article

### One Size
The only size of a Model whose Size Scale is One Size: a cap, a bag, socks. It is a real size row holding the stock, never an absence of one. A customer never picks it: the storefront chooses it for them and offers no size step, no size chips and no size filter for it.
_Avoid_: no size, TU, unique

### Website Visibility
Whether the storefront offers a Model: **On website** or **Store only**. Set by the owner on the Model alone — every colour follows it, none has its own. A new Model's Kind pre-selects it (Shoes → On website; Clothes and Accessories → Store only), and changing a Model's Kind pre-selects it again. A Store only Model is stocked, sold at the counter, sent in courier orders the owner enters, and lent like any other; only the storefront stops listing it, and a link to one of its Products that is already out there still opens and still takes an order. Receiving stock never changes it.
_Avoid_: hidden (a Hidden Collection's link stops working; a Store only Product's does not), offline, unpublished, archived

### Archived
A Model or colour the shop no longer carries. It leaves the storefront's listings and the admin's default views, but keeps its stock, its history and a working product page; receiving stock for it un-archives it. Archived is about whether an item is still carried, Website Visibility about where a carried item is sold — the two are independent.
_Avoid_: deleted, retired, Store only

### Listed
A Product the storefront offers to browsing: its Model is On website, neither it nor its Model is Archived, and it is priced, in stock and has at least one photograph. Only Listed Products appear in their Kind's Catalog, search, the Model filter, a Collection, the sitemap and what the site tells AI assistants. Being unlisted removes discovery, never the page: an unlisted Product's own link still opens and still takes an order, and nothing asks search engines to forget it. The automatic reasons (unpriced, out of stock, no photograph) lift themselves when the thing is fixed; the owner's (Store only, Archived) only when the owner changes them.
_Avoid_: live (the older, narrower check — priced and in stock; a Collection that reaches the homepage is still "live" in the editor), visible, published

### Shoe Image Gallery (`shoe_images`)
The ordered set of photographs belonging to a specific color variant (`shoeId`). One row is one photograph and, since ADR-0008, one R2 object; the sizes a customer is served are derived from it on read.
- **Primary Image (`isPrimary`)**: The designated hero thumbnail image used in product catalog cards and preview cards across the storefront.
- **Sort Order (`sortOrder`)**: Integer sequence determining the display order of thumbnails inside the product page carousel.

### Rendition *(historical)*
One stored size of a photograph. Between ADR-0007 and ADR-0008, every uploaded photograph was kept as three stored Renditions (400/800/1600) and the uploaded file was discarded; the storefront served whichever fitted the space it was drawn in.

**Nothing writes Renditions any more.** ADR-0008 stores one object and resizes on read, because the write-time pipeline needed sharp in the deployed runtime and sharp could not be deployed. The term survives for two reasons: 116 rows still have a Rendition set in the bucket, and the `_400`/`_1600` siblings of those rows are recorded nowhere, so a **delete** must still expand the stored key to find them (`allRenditionKeys`). Use the term only about those rows. A new upload has an object, not Renditions.

### Already Small (`ALREADY_SMALL_BYTES`, 300 KB)
The line below which the browser does not re-encode before uploading: a downscale there would spend a generation of quality to save upstream bytes nobody would notice. An *upstream* line, about what leaves the phone — not a judgement about what a customer is finally served, which is Vercel's optimizer's call at read time (ADR-0008).

The **Quality Budget** (`QUALITY_BUDGET_BYTES`, 50 KB) was its write-time counterpart under ADR-0007, deciding which of several server encodes to store. There is no server encode now, and the term is retired.

### Variant Pricing
The monetary price of an item in Algerian Dinars (DZD / DA), resolved through three levels (see ADR-0002, superseding ADR-0001 §3):
- **Base Price (`shoeModels.basePrice`)**: The model's default price. Root of the resolution chain.
- **Compare-At Price (`shoeModels.compareAtPrice`)**: The model's original/list price, shown with strikethrough formatting during sales.
- **Price Override (`shoes.priceOverride` / `shoes.compareAtPriceOverride`)**: Optional colour-level overrides of the model's price/compare-at price.
- **Size Price Override (`shoeInventory.priceOverride`)**: An optional size-specific price adjustment that overrides the colour's price for particular sizes (e.g., rare or oversized pieces).
- Resolution order (highest priority first): size override → colour override → model base price. First non-null wins (`resolveProductPrice` / `resolveCompareAtPrice` in `lib/helpers.ts`).

### Out-of-Stock Size Guard
Mechanism disabling selection and submission for size variants whose `quantity` in `shoe_inventory` equals 0. Out-of-stock sizes display strikethrough styling and disabled interaction state.

### Collection
An admin-curated, ordered set of Products presented on the storefront as one browsable destination — "Suggestions", "Offres", "Ja Morant". A Collection is **curation, not classification**: its members are hand-picked one by one, a Product can belong to several Collections at once, and nothing about a Product determines which Collection it lands in. It carries a title, an optional subtitle, an image, and a Collection Slug. Collections are the homepage's only navigational content — the homepage is a grid of Collection cards, not a list of products (see ADR-0006).

A Model's Kind, or a future finer taxonomy on Model (Basketball / Running), is *classification* and a different concept — do not call it a Collection.

### Collection Slug
The stable, human-readable public identifier a Collection is addressed by (`/collection/ja-morant`). Derived from the title when the Collection is created, then treated as fixed: changing it breaks every link already shared, so it is only editable through a deliberate unlock. Renaming a Collection's title does not change its Slug.

### Incomplete Collection
A Collection with no image. It cannot be rendered — the homepage card *is* the image — so it never reaches the storefront at all, and is flagged as such in admin. This is a draft state, not an error: it is what a Collection looks like between being created and having its photo uploaded.

### Hidden Collection
A Collection whose visibility has been switched off by the owner. It is absent from the homepage grid **and** its Slug stops resolving. Hidden means hidden — an intentionally parked Collection is not something to keep serving.

### Empty Collection
A Collection none of whose picks is currently Listed — unpriced, out of stock, photoless, archived or Store only — so nothing remains to show. The picks themselves stay in it and return the moment their Product is Listed again. Distinct from Hidden: nobody switched the Collection off, its contents stopped qualifying. Its card drops out of the homepage grid, but **its Slug keeps resolving**, showing an empty state and a route back to the catalog — a link shared to a story outlives the stock it pointed at.

### Catalog
The storefront's browsable list of one Kind's Listed Products, on a page of its own: the **Shoes** Catalog at `/products`, the **Clothes** Catalog at `/clothes`, the **Accessories** Catalog at `/accessories`. Kinds never share a Catalog — a Collection is the only place they can sit side by side, because a Collection is curation. A Catalog with nothing Listed still opens, showing an empty state and a route to the Shoes Catalog, but its link leaves the navigation and the sitemap until something is Listed again. A Product's own page does not belong to a Catalog's URL, so it keeps its link when its Model changes Kind. See ADR-0013.
_Avoid_: category page, shop, "all products" (no page lists every Kind)

### Storefront Filtering Tool
How a Catalog is narrowed; every part works inside the one Catalog it sits on:
- **Model Filter**: by one or more of that Catalog's Models.
- **Size Filter**: by size, in one section per Size Scale the Catalog's Listed Products use (*Pointure* for Shoe EU, *Taille* for Letters, *Taille numéro* for Clothing Numbers). A size matches only within its own scale; One Size is never offered, so a Catalog of One Size items has no Size Filter. The quick size bar above the grid offers the same sections.
- **Price Filter**: by minimum and maximum resolved price (DZD).
- **Product Search**: instant text search over the Catalog's model and colour names. When another Kind's Catalog also has matches, the results say so and link there.

### Storefront Checkout
The public direct-purchase workflow allowing a customer to select an available size, enter contact and delivery details, and place an order. Restricted strictly to the DHD delivery provider with automated DHD wilaya/commune fee calculation.

### Order Confirmation
The post-checkout summary view presented to the customer upon successful order placement, displaying the unique order ID/reference, ordered item summary, delivery address, and total cost breakdown.

## Stock & Location

### Physical Quantity (`shoeInventory.quantity`)
Total units of one size-variant owned, wherever they physically sit — at the store or with a Borrower. This is what is sellable, and what the storefront, the admin listing and the Shoe Image Gallery flags all read. See ADR-0003.

### Storage Location
Where a Piece physically sits: the store itself, or a Borrower — and a Borrower holds Shoes only. A Borrower holding stock has not bought it — Physical Quantity is unaffected by where a Piece sits.

### Store-Held Stock
Physical Quantity minus everything currently at a Borrower (`storeHeldStock` / `storeHeldStockSql` in `lib/stock/availability.ts`). Governs what can be handed to a Borrower and what `/admin/rebalance` chases. **Never** governs sellability — that's Physical Quantity's job alone. See ADR-0003.

### Holdings
The units of one size-variant currently at one Borrower's location, computed live as `SUM(lended_shoes.quantity)` for that borrower+variant. `lended_shoes` is an append-only ledger of *where a piece sits*, not a stored balance — lending inserts `+n`, returning inserts `-n`, and a borrower-placed sale inserts `-1`.

### Arrivage
One delivery of stock from a supplier, recorded at once through Add Stock: lines, each a colour with how many Pieces of each size came in, any Kinds mixed. What arrived is kept as it arrived, whatever the stock does afterwards; each line can also carry its Arrivage Cost. An Arrivage recorded wrongly can be corrected at any time (an **Arrivage Correction**, ADR-0018).
_Avoid_: shipment, batch, delivery (a courier parcel's journey), arrival (the Stock Movement an Arrivage makes)

### Arrivage Correction
Changing an Arrivage after it was saved, because it was recorded wrongly: its reference or note, how many of a size it received, a line added or removed, or the whole Arrivage deleted (the Owner only). Stock moves by the difference: more comes in as an `arrival`, less goes back out as an `arrival-correction`, which stops at zero when Pieces have already left. A removed line or deleted Arrivage is gone; its Movement Ledger rows stay with a note naming it. See ADR-0018.

### Stock Movement
Any change to Physical Quantity or Storage Location, always carrying a reason (`sale`, `borrower-sale`, `cancel`, `retour`, `echange-return`, `arrival`, `arrival-correction`, `lend`, `return`, or `correction`). `echange-return` is an Échange's Returned Piece coming back once the swap is confirmed — the same effect as `retour`, attributed to the Échange rather than to the order that sold the piece. The single owner of every Stock Movement is `applyMovement` in `lib/stock/movement.ts` — see ADR-0004.

### Movement Ledger (`stock_movements`)
The record of every Stock Movement: one row per size touched, written by `applyMovement` in the same transaction as the movement itself. The rows of one movement share a group, and that group is the **event** someone did — one arrivage, one order, one lend. It keeps who did it (the Owner or an Employee), what was asked for beside what actually happened, and the Physical Quantity on either side. Events from before Employees existed name nobody.

The ledger **records, it never decides**: no quantity is read from it. Physical Quantity and Holdings stay where they were (see ADR-0010).
_Avoid_: audit log (it is about pieces, not about who clicked what), stock log.

### Reconstructed Movement
A Movement Ledger row for something that happened before the ledger existed, rebuilt by the one-shot backfill from arrivages, orders, store sales, decided Échanges and the Borrower ledger. It has no stock level, and its day may be all that is known of when. A past order that came back has a Reconstructed sale and **no** reversal — nothing dated it — so its order's current status is what says the pieces returned.

### Event Family
How the stock history groups the ten movement reasons for a reader, by what happened to the pieces: **Arrived** (`arrival`), **Sold** (`sale`, `borrower-sale`), **Came back** (`retour`, `echange-return`), **Cancel** (`cancel`), **Lent** (`lend`), **Back from borrower** (`return`), **Correction** (`correction`, `arrival-correction`). One family is one colour on `/admin/history` and one chip in its filter. "Sold" is gross: a piece sold and returned counts once in Sold and once in Came back; a piece sold and cancelled counts once in Sold and once in Cancel.

### Échange
An order (`type = 2`) that sends a customer a replacement for a piece they already received, and collects that piece in the same courier visit. Every Échange is started from, and linked to, exactly one Original Order, and returns some or all of its pieces — each piece of an Original Order can be exchanged at most once (to swap again, start from the Échange). Only DHD carries Échanges.

Its montant is the **price difference** (new minus returned), never the full price: the customer already paid the Original Order. A cheaper swap has a montant of `0` and any refund happens outside the app. A delivered Échange is a delivered order like any other — it counts towards revenue and the Delivery Record.

The Échanges placed before Original Orders existed are **Legacy Échanges**: unlinked, their stock reconciled by hand — the status sync corrects their status but never moves their stock. Do not conflate an Échange's stock effect with a `retour` when reading order-status code (see ADR-0009).

### Original Order
The delivered order whose piece the customer is giving back in an Échange. **It stays delivered**: an Échange swaps a piece inside a sale that happened, it does not undo it — so the Original Order keeps its revenue and still counts as "arrived" in the customer's Delivery Record. It only carries a link to the Échange that replaced its piece.
_Avoid_: previous order, old order.

### Outgoing Piece / Returned Piece
The two sides of an Échange. The **Outgoing Piece** is the replacement sent to the customer; the **Returned Piece** is the one they hand back to the livreur. The Returned Piece re-enters Physical Quantity at the moment the swap is confirmed, the same way an ordinary retour does — not when it physically reaches the store.
_Avoid_: incoming piece (it reads as the Outgoing Piece from the customer's side); Outgoing / Returned Pair (the pre-clothes names, still in ADR-0009 and in code).

### Exchange Legs
DHD records one Échange as two parcels. The **Return Leg** is the Échange's own tracking: once the swap happens, DHD switches it to a return status, because from then on it carries the Returned Piece back. The **Delivery Leg** is the same tracking suffixed `-EXCH`, created at the swap and marked delivered. A return status on the Return Leg therefore does **not** mean the Outgoing Piece came back — only the absence of a Delivery Leg says that.

### Refused Échange
An Échange whose customer refused the Outgoing Piece: the Return Leg goes to a return status and no Delivery Leg ever appears. It is an ordinary retour of the Outgoing Piece, and the Original Order is untouched — the customer kept the piece they had.

## Delivery & Coverage

### Delivery Mode
How a parcel reaches the customer: **home** (*à domicile* — the courier delivers to the address) or **desk** (*bureau* — the customer collects from a Stop Desk). Carried on the wire and in `ordersTable.stop_desk` as `0` = home, `1` = desk. Every order has exactly one Delivery Mode.

### Stop Desk
A courier-operated pickup office. Whether one serves a given Commune is a property of the Commune, not of the order — a Commune with no Stop Desk cannot take a `desk` order at all. Only a small minority of Communes have one.

### Coverage
The set of Communes a given Delivery Provider serves in a Wilaya, together with which Delivery Modes each Commune supports and at what price. Coverage is per-provider: the same Commune may be served by one courier and not another, and the couriers do not agree on Commune spellings. A Commune supporting *no* mode is not offerable and is never shown to a customer.

### Tarif
A Delivery Provider's price for one Delivery Mode, in integer DZD. **A desk Tarif of `0` means the mode is unavailable, never that it is free** — the two Wilayas priced that way are exactly the two containing no Stop Desk at all. A `0` Tarif and an unsupported mode are the same statement.

### Delivery Record
How every past order sharing one customer's phone number actually ended, read on the ready-to-ship queue to answer a single question: is this parcel worth sending? It counts only the two outcomes that cost money — a parcel that arrived, and a parcel that came back — and is a live reading of the order history, never a stored score.

Two exclusions are deliberate. A **Cancel does not count**: it was stopped before the parcel ever reached a courier, so it cost nothing, and counting it would condemn most repeat customers for something that never shipped. The **second phone number does not count**: it is the courier's fallback line, not the customer's identity, and two people sharing a household number would inherit each other's record. Orders still in flight have not resolved into anything and count as neither — which is also why the order being judged never counts towards its own record.

Customers are matched on their **Canonical Phone**: two orders belong to the same customer exactly when that value is equal.

### Canonical Phone
The single spelling an Algerian phone number is stored in — its national form, leading zero included: `0555605770`. `0555 60 57 70`, `+213555605770` and `555605770` are the same Canonical Phone; `021345678` is a landline's.

It exists because a phone number is the only identity an online buyer has here — an order names no Customer record — so "the same customer" has to be decidable by comparing two strings. Every order is stored canonically at the moment it is placed, and the number handed to the courier is the same one, so what was dialled and what was matched can never disagree.

Malformed numbers are canonicalised, never repaired: a number with too few digits keeps its own identity rather than being rounded into a valid-looking one that would attach one customer's history to another.

### Record State
The four verdicts a Delivery Record resolves to, read top-down so that the worst applicable one wins:
- **Poor** — more parcels came back than arrived.
- **Mixed** — as many came back as arrived, and at least one came back.
- **Clean** — more arrived than came back.
- **Unknown** — nothing has resolved either way. Distinct from a good record: a customer whose only past orders were cancelled or are still in flight has a history, but none of it says whether their parcels arrive. Unknown is shown as nothing at all, never as a verdict.

### Wilaya / Commune
The two administrative levels an Algerian delivery address resolves to: the Wilaya (province, numbered 1–58) and the Commune within it. A Delivery Provider need not cover every Wilaya. Fees are quoted per Wilaya by both couriers; Stop Desk availability varies per Commune.

## Order Lifecycle & Management

### Order Edit
Updating details on an order that was entered erroneously. Permitted **strictly while in the Ready to Ship (`prete a expedier`) status**, before courier pickup or processing. For standard orders, this encompasses customer contact, delivery address, delivery mode, and line items (products, sizes, and quantities). If line items change, Physical Quantity is updated atomically (cancelling old lines and selling new lines in a single transaction). For Échanges (`type = 2`) and Borrower-placed orders, line items are locked to maintain return linkage and borrower stock integrity, permitting only contact and address corrections. Changes are pushed to DHD via its update API prior to local commit.

### Manual Status Override
An intentional, out-of-band status change initiated by an administrator in the admin dashboard. Designed as an operational escape hatch to resolve orders stuck due to external courier discrepancies or parcels deleted directly on courier platforms. Moving an order forward into a terminal state (such as `Cancel` or `Retour`) applies the corresponding stock restoration movements under confirmation, and permanently removes the order from future courier sync polls. Backward transitions from terminal states are prohibited to safeguard stock integrity.

### Degraded Courier Cancellation
The cancellation of an order where the courier's cancellation API is invoked, but if the parcel is already missing or deleted on the courier side (e.g. 404 Not Found), local cancellation and stock restoration proceed normally rather than failing. Prevents orders from becoming indefinitely stuck when parcels were already purged on external provider systems.

## Shop Counter

### Till
The dashboard page where the shop's counter work is done: ringing up and voiding Till Sales, looking up any item's sizes, counts and price (and its Cost, for whoever may see Cost), taking credit repayments, closing the cash drawer and printing labels. It is one page of the dashboard like any other, given to an Employee through Page Access.
_Avoid_: POS, caisse (in the code and screens), register

### Till Sale
One sale rung up at the shop's till: a basket of one or more Sale Lines, one total and one receipt, paid in cash, on credit, or part of each. It is not an order — an order is a courier parcel, identified by its tracking number — and the pieces it takes out of stock are sold as its own, not as an order's. A rung-up Till Sale never changes: a mistake is a Voided Sale rung up again. The one-piece store sales made before the till existed are Till Sales too: one line each, with no price. It keeps what was paid in cash, never the cash handed over or the change given back.

A Till Sale is identified by its **Sale Number** — its place in the order its shop day's sales were rung up, read with that day's date ("sale 12 of 30/11/2026"). A number is never reused within its day; a Voided Sale keeps its own.
_Avoid_: store sale (the pre-till one-piece sale), order, ticket (the printed receipt, not the sale), transaction

### Seller
Whoever rang up a Till Sale — the Owner or an Employee — named on it for good. Whoever voids it, closes the drawer or takes a repayment is named on that record the same way.
_Avoid_: cashier, vendeur, user

### Sale Line
One size on a Till Sale and how many Pieces of it, carrying its **List Price** — the resolved price at the moment of sale (ADR-0002), frozen there — beside the **Charged Price** actually asked, and its Sold Cost. Anyone at the till may change the Charged Price; the List Price never moves, so every discount stays visible. A size has one line per sale: scanning it again adds a Piece to that line. A line can instead be a Free Line.
_Avoid_: item, row

### Free Line
A Sale Line with no item behind it, for a piece the Till can't find (no Label, a code that finds nothing, a name search that finds nothing): a typed name and a Charged Price, with no List Price, no Cost and no size, and how many Pieces. It moves no stock. Anyone at the till may ring one up; it stays flagged on its Till Sale so the Owner can add the missing item through Add Stock.
_Avoid_: misc, other item, unlisted item (Listed is the storefront rule)

### Basket Discount
An amount taken off a Till Sale's total on top of any line's price change — "both for 14 000". A Till Sale's total is its Charged Prices summed, minus its Basket Discount. At the Till it is typed as the total to ask, and the discount is what that takes off; a line added afterwards keeps the discount and adds its own price.
_Avoid_: remise (in the code and screens), rebate

### Basket
The Sale Lines being rung up at the Till, before Confirm. Until it is confirmed nothing is recorded and no stock moves; on Confirm it becomes a Till Sale and takes its Sale Number. Cancelling a Basket throws it away and records nothing — it is neither a Voided Sale (which undoes a confirmed Till Sale) nor an order's Cancel.
_Avoid_: cart, draft sale, order

### Paused Basket
A Basket set aside so the Till can serve someone else, then resumed. Every Till sees the shop's Paused Baskets, whoever paused them, and any of them can be resumed or cancelled; one left at midnight is thrown away with its shop day. It is still not a Till Sale: no Sale Number, no stock moved. Whoever confirms it is its Seller.
_Avoid_: held sale, parked order, draft

### Credit Part
The share of a Till Sale's total the buyer takes away without paying, owed from that moment by the sale's Customer; the rest is paid in cash. A Till Sale with a Credit Part must name its Customer. Cash and credit are the only ways a Till Sale is paid — the till takes no card or transfer.
_Avoid_: unpaid, balance (a Customer's whole debt, not one sale's share of it)

### Customer
A person the shop keeps a record of, picked or added at the till: optional on a Till Sale paid wholly in cash, required on one with a Credit Part. A Customer has a name and a phone, both required, and may carry a free note. The phone is a Canonical Phone and no two Customers share one, so a Customer is found by their number. Name, phone and note can be corrected; a Customer is never deleted, so their sales keep their name. Someone who owes the shop money is a Customer with a debt, not a different kind of record. An online order names no Customer — its buyer is known only by Canonical Phone — but the online orders sharing a Customer's phone are shown beside them, matched afresh each time and never linked.
_Avoid_: client, credit client (as a separate record), Borrower (holds stock without buying it)

### Debt
What a Customer owes the shop: the Credit Parts of their Till Sales, minus their Repayments, leaving out anything voided. It is always worked out from those records, never stored or typed, so a wrong debt is put right by voiding or adding a record, never by editing a number. A debt starts only at a Credit Part: what was owed on paper before the till stays on paper. A debt has no ceiling — the till shows it when the Customer is picked, and never refuses credit. It has no due date, so it is never overdue, and it is never written off: it stays owed until it is repaid.
_Avoid_: balance (as a stored figure), credit (the way a sale is paid, not what is owed)

### Repayment
Cash a Customer hands over at the till to lower their Debt. It goes into that day's drawer, like a Till Sale's cash. It pays the Debt as a whole, never one sale, so no Till Sale is ever "paid off" on its own. It is never more than the Debt: the shop never holds money for a Customer, and a Debt never goes below zero. A Repayment prints nothing. A Customer who hands over more than a sale costs can have the rest taken as a Repayment in the same step, recorded as its own Repayment beside the sale.

A Repayment is never edited. A wrong one is voided by the Owner alone, on any day: it stays on record marked Voided, and the Debt goes back up by its amount.
_Avoid_: payment (a Till Sale's cash), installment, versement (in the code and screens)

### Customer Statement
A Customer's Debt shown as its history: every Till Sale with a Credit Part and every Repayment, voided ones included and marked, each with the Debt after it. It is read on screen only — never printed or sent.
_Avoid_: account, relevé (in the code and screens)

### Voided Sale
A Till Sale undone at the counter on the shop day it was made: it stays on record marked Voided, keeps its Sale Number, and every piece goes back to stock — and its Credit Part, if any, is no longer owed. After that day, a piece handed back is a counter return, not a void.
_Avoid_: deleted sale, cancelled (Cancel is an order status), refund

### Receipt
The paper a buyer can be handed for one Till Sale. It names the shop, with the address and phone the Owner sets, gives the Sale Number with its date and time, and lists each Sale Line by its Model and size (a Free Line by its typed name) at its Charged Price. It never shows a line's List Price, the Seller, or the Customer's Debt, and a Repayment has no receipt.
_Avoid_: ticket, reçu (in the code and screens), invoice, facture

### Product Code
Six random digits that name one Product (a colour) at the counter, scanned from its Label or typed at the Till. A Product gets its code when it is created, and the code never changes and is never reused. It names a colour, not a size: after a scan the Till asks the size, except for a One Size item. It never leaves the shop. The Product's web link keeps its own id. See ADR-0016.
_Avoid_: barcode (the printed bars, not the number), SKU, colour id (the Product's link id)

### Label
The sticker on every piece in the shop, whatever its Kind. It shows the store name, the Model and colour, the Product's price, and its Product Code as a barcode with the digits underneath. It carries no size, so one Label fits every size of a Product. Where one size has its own price, the Till charges that price and the sticker shows the Product's. A brand's own tag is never scanned. A Product with no price gets a Label without one.

Labels are printed one per Piece, in batches, by anyone who works the Till. A batch is a few Products, each with how many Labels to print. It starts at the Pieces in stock, or the Pieces an Arrivage received when the batch is made from that Arrivage. The shop keeps no record of what was printed. So after a price change, the Labels already stuck on pieces show the old price until someone reprints them.
_Avoid_: tag (a brand's own tag), étiquette (in the code and screens)

## Access

### Owner
The one person with every access. Signed in with the admin password, the Owner reaches every page; Settings and Analytics are the Owner's alone. The Owner also has a PIN, which opens only the Till, so the shop's shared PC never carries the Owner's full access.
_Avoid_: admin (the dashboard's name, not a person), user

### Employee
A person the Owner adds by name to work in the dashboard, signed in with their own PIN and reaching only their Page Access. Disabled, never deleted: a disabled Employee's past sales and movements keep their name.
_Avoid_: staff, cashier, user, Borrower (holds stock, never signs in)

### PIN
Six digits that alone say who is signing in — the Owner or one Employee — so no two people share one. A PIN session ends at logout or at midnight, whichever comes first.
_Avoid_: password (the Owner's full-access secret), code

### Page Access
The dashboard pages the Owner has ticked for one Employee. A ticked page brings everything on it, actions and the API calls behind them included; a new Employee starts with the Till alone. Settings and Analytics can never be ticked, and anything not tied to a page is the Owner's. One action is never brought by its page: voiding a Repayment stays the Owner's.
_Avoid_: role, permission, rights

### Session
The state of being signed in, as someone: the Owner by password (every page), the Owner by PIN (the Till only), or an Employee by PIN (their Page Access). Disabling an Employee or changing their Page Access applies on their next action, everywhere they are signed in.
_Avoid_: admin session (there is no longer only one kind), login

### Admin Surface
Everything that requires a Session: the `/admin` dashboard and every API route except the Public API Surface. Closed by default — a route is part of the Admin Surface unless it has been explicitly named public, and the Owner's alone unless it belongs to a page an Employee can be given.

### Public API Surface
The short, explicitly enumerated set of API requests a customer's browser is allowed to make without a Session: submitting a checkout, looking up delivery Coverage, and the auth routes. Membership is per **request** (path *and* method), not per path — the same path can be public for one method and part of the Admin Surface for another.

## Money

### Cost
What the shop paid its supplier for one Piece, in whole DZD: the purchase price alone, never transport, customs or travel. The catalog keeps one Cost per size, resolved like price — the size's own, else the colour's, else the Model's — and it is the **last** Cost paid: saving an Arrivage line with a Cost makes it the colour's (and a size's, where that size was given its own); it can also be typed on Products. A size with no Cost at any level has **no cost**, and nothing guesses one. The Owner sees Cost, and so does an Employee whose Page Access includes Products, Add Stock or Arrivages: on those pages and in the Till's lookup. See ADR-0017.
_Avoid_: cost price, buy price, purchase price, landed cost, prix d'achat (in the code and screens)

### Arrivage Cost
The Cost per Piece typed on one Arrivage line: once for the colour, pre-filled with its current Cost, and changed for any size that cost differently. It may be left blank: those Pieces get no cost and the catalog keeps its own. It stays with the Arrivage but can be corrected there later, and correcting a colour's latest Arrivage corrects the catalog's Cost too. An Arrivage's **Total Cost** is its Pieces times their Arrivage Cost; with any line blank it is incomplete. Arrivages from before Cost existed start blank.
_Avoid_: purchase price, invoice amount

### Sold Cost
The Cost a sold line carries, frozen at the moment of sale: on a Sale Line when its Till Sale is rung up, on an online order's line when the order is placed (and again on a line an Order Edit changes), a Borrower's sale included. Changing a Cost afterwards never changes it, so past profit never moves. A line sold with no cost — a Free Line, or an item nobody had given a Cost yet — keeps none for good: its revenue counts, and it is left out of profit. A piece that comes back (cancel, retour, a void, an Échange's Returned Piece) takes its Sold Cost back with it. Lending, a return from a Borrower and a correction carry no Cost, so a lost piece shows in the stock history, never in profit.
_Avoid_: COGS, margin (what was charged minus the Sold Cost, not the cost itself)
