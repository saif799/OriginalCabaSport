# ADR 0014: A Till Sale is its own record, not an order

## Status
Accepted — decided with the owner in [Till sale: what one sale records](https://github.com/saif799/OriginalCabaSport/issues/27) (wayfinder map #23).

## Context
The shop is getting a till: baskets of several pieces of any Kind, a price that can be bargained at the counter, cash or credit, a receipt. Until now a shop sale was one piece with no price and no buyer (`store_sales`, `StoreSaleDialog`), while everything with lines, an amount and a buyer was an order. The orders table already has line items (`order_items`), an amount (`montant`) and a phone, so reusing it for the till — a "store" provider and a generated id — was the obvious path.

## Decision
A **Till Sale** is a record of its own, beside orders, never one of them. It holds its Sale Lines (each with its frozen List Price and the Charged Price asked), any Basket Discount, its cash and Credit Part, an optional Customer, its Sale Number within its shop day, and whether it was Voided. Its pieces leave stock through `applyMovement`'s `sale`, linked in the Movement Ledger to the Till Sale rather than to an order; a void brings them back through `cancel`, linked the same way.

An order stays what it has always been: a courier parcel whose id is the courier's tracking number, whose life is courier statuses, sync, the Delivery Record and a wilaya Tarif. None of that applies at a counter, and every one of those paths would have had to learn to skip a store row.

Today's store sale retires into it: each `store_sales` row becomes a one-line Till Sale with no price, numbered within its day; `StoreSaleDialog`, `/api/store-sales` and the table go.

## Considered Options
- **An order with provider "store" and a generated id** — one list of everything sold, and `order_items` already exists. Rejected: the order's id *is* a tracking number, and the status sync, the ready-to-ship queue, Order Edit, the Delivery Record, the Pixel/CAPI purchase and analytics' delivered-revenue rule all assume a parcel. Each would carry a "not a store row" exception forever. `order_items` has no line price either, so it would have needed the same new columns anyway.
- **Keep `store_sales` and grow it** (a price column, a quantity) — rejected: a basket, a discount, a split payment and a void are a sale with lines, not a wider single-piece row.

## Consequences
- "Rung up in the shop" in the ledger is no longer only "a `sale` with no order" (ADR-0010): a live shop sale carries its Till Sale link. The backfill's store-sale source becomes the pre-till Till Sales.
- A Till Sale never changes once rung up. A mistake is a Voided Sale (same shop day only, number kept) rung up again; after that day it is a counter return, still undecided on the map.
- Analytics has two kinds of sale to add up: delivered orders' `montant`, and Till Sales' totals. Pre-till Till Sales carry no price and still count as pieces only.
- An online order names no Customer; the Customer record belongs to the till (and to credit, #33).

## Note: Free Lines (2026-12-01)
Amended by [Till screen prototype](https://github.com/saif799/OriginalCabaSport/issues/32): a Sale Line can be a **Free Line** — a typed name and price for a piece the Till can't find. It has no item behind it, so it moves no stock and writes no ledger row; "its pieces leave stock through `applyMovement`'s `sale`" holds for every other line. A void of a sale with Free Lines puts back only the lines that have an item. The owner chose this over refusing the sale until the item is added through Add Stock, accepting that stock can drift; Free Lines stay flagged so the Owner can catch up.
