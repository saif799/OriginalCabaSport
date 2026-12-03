# ADR 0017: A sale freezes the last Cost paid

## Status
Accepted. Decided with the owner in [Cost price: recording what an item cost](https://github.com/saif799/OriginalCabaSport/issues/34) (wayfinder map #23).

## Context
Profit needs what each sold piece cost the shop. Nothing records it today. The same colour arrives at different costs: 73 of the 236 colours received through an arrivage since July 2026 came in more than one. So "what did this sold piece cost?" has the usual three answers: the last cost paid, a weighted average, or first in, first out by arrivage. A supplier's bill (#35) also needs each arrivage's total.

## Decision
- **Cost is kept in two places.** Each Arrivage line keeps the **Arrivage Cost** typed on it: once per colour, with a different cost allowed for any size. It is optional and can be corrected later. The catalog keeps a current **Cost** at the three levels price uses (ADR-0002): size, then colour, then Model, first one set wins. The catalog Cost pre-fills the next Arrivage line.
- **The catalog Cost is the last Cost paid.** Saving an Arrivage line with a cost writes it to the colour, and to any size given its own cost. Correcting the colour's latest Arrivage corrects the catalog too. It can also be typed on Products. A blank line leaves the catalog as it was.
- **Every sold line freezes the catalog Cost at the moment of sale, as its Sold Cost.** A Till Sale's line freezes it at Confirm. An online order's line freezes it when the order is placed, and again when an Order Edit changes that line. A Borrower's sale does the same. Nothing is recomputed later.
- **No cost is unknown, never guessed.** A line sold with no cost keeps none for good. Its revenue counts, but it is left out of profit and shown as "no cost". Nothing is backfilled: the 307 pieces in stock when this was decided start with no cost, and 76 of them are older than any arrivage. The 54 past arrivages start blank and can be filled in.
- **Cost is the purchase price alone**, in whole DZD. Transport, customs and travel are expenses (still fog on the map).

## Considered Options
- **Weighted average.** On every arrivage, the catalog Cost would become the average of the stock on hand and the new pieces. It is truer when costs move, but it is a number nobody typed, and a Cost typed on Products would fight it.
- **First in, first out.** Each sale would carry the cost of the oldest arrivage still in stock. It is exact, but every piece would have to be traced to its arrivage through sales, returns, Borrowers and corrections, and part of the stock has no arrivage at all.
- **The catalog changed by hand only.** The arrivage would keep its cost and never touch the catalog. Rejected: every new cost would be typed twice.
- **Cost read live when profit is worked out.** Rejected: fixing a cost would rewrite past months.
- **Cost on the arrivage only, or on the catalog only.** The owner chose both. The arrivage gives the record and the supplier total. The catalog gives the pre-fill, and a Cost for stock that never came through an arrivage.

## Consequences
- **Profit reads wrong on old stock after a price change.** Say 3 pieces were bought at 6 000 and an arrivage brings more at 7 000. Each old piece sold afterwards shows 1 000 less profit than it really made. Accepted for simplicity.
- **Changing the method later cannot fix the past.** Sold Costs are frozen, and the link from a piece to its arrivage that FIFO would need is never recorded.
- Correcting an older Arrivage changes only that Arrivage's Total Cost, never the catalog and never a sale.
- A Sold Cost goes on every sold line: the Till's Sale Lines and `order_items`, which today holds no price either. A Free Line has none.
- A piece that comes back (cancel, retour, a void, an Échange's Returned Piece) takes its Sold Cost back with it. Lending, a return from a Borrower and a correction carry no Cost, so a lost piece shows in History, never in profit.
- Who sees Cost is in the note on ADR-0015.
