# ADR 0018: An Arrivage can be corrected

## Status
Accepted. Supersedes Part A of `docs/plans/arrivage-corrections-and-model-reorg.md` (never built), and the old schema comment that called `arrival_items.quantity` "an immutable snapshot".

## Context
An Arrivage was write-once: only its Costs could be corrected (ADR-0017). A typo'd quantity, a forgotten size, a line for the wrong colour or an arrivage saved twice could only be patched through the stock count on Home, which fixed the stock and left the Arrivage saying something that never arrived.

The earlier plan split arrivages into *untouched*, *frozen* and *voided*, with refusals when pieces had already sold. The owner chose something simpler.

## Decision
- **Everything on an Arrivage can be corrected, at any time**: its reference and note, how many of a size it received, a line added or removed, or the whole arrivage deleted. Nothing locks it, not even pieces already sold or lent.
- **Stock moves by the difference.** Raising a line brings the extra in as an `arrival` of that arrivage. Lowering a line, removing one or deleting the arrivage takes the pieces back out as a new Stock Movement reason, **`arrival-correction`**, which floors at zero like a sale. When pieces have already left, the screen says how many could not be taken back.
- **Adding lines reuses Add Stock**, opened on the arrivage (`/admin/add-shoes?arrival=<id>`). A size already on it takes the pieces on its own line and must carry the same Cost.
- **Removing a line and deleting an arrivage are hard deletes.** The Movement Ledger keeps its rows: they lose their link to the deleted arrivage and keep a note naming it.
- **The catalog Cost is left alone** by a removal or a deletion: the last Cost paid stays what was paid; correct it through the Costs if needed. Lines added to an arrivage write the catalog Cost only for a colour whose latest arrivage it is.
- **Deleting is the Owner's alone.** Correcting is open to whoever holds the Arrivages page; adding lines needs Arrivages and Add Stock.

## Considered Options
- **Void instead of delete, frozen once anything sold** (the earlier plan). Rejected as too heavy for a shop that only needs the record to say what really arrived; the ledger already keeps the trace.
- **Correct stock only, on Home.** What was done before: the Arrivage stayed wrong, and so did its Total Cost.

## Consequences
- An Arrivage records what arrived, corrected when it was recorded wrong: no longer a snapshot nobody can touch.
- A size that a deleted arrivage created stays in the catalog at zero; nothing cleans it up.
- `arrival-correction` belongs to the **Correction** Event Family on the history page, labelled "Arrivage".
- A size that empties is flagged for the gallery like any other sale-out.
- Lines added to an arrivage take its reference and note as they are.
- The ledger backfill still rebuilds the receipt of a pre-ledger arrivage that was later corrected: only an `arrival` row with no note (the save itself) makes an arrivage the ledger's. It reads the corrected quantities, so such a receipt shows what the arrivage says now, beside the live corrections.
