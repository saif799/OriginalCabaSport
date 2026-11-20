# ADR 0011: Order Editing in Pre-Shipment State, Courier Graceful Cancellation, and Manual Status Overrides

## Status
Accepted

## Context
Previously, orders were strictly immutable once placed. If an administrator entered a customer typo (wrong address, phone, wilaya) or selected the wrong shoe variant or size, the only recourse was to cancel the order and recreate it from scratch.

Furthermore, order cancellation was tightly coupled to courier confirmation (`provider.deleteOrder(orderId)` had to succeed). When staff deleted a parcel directly from the carrier's dashboard (e.g. DHD), subsequent cancellation in our system would fail with an error because DHD returned 404/failure for an already deleted parcel. This left the order permanently stuck in an active state with its inventory un-restored.

Lastly, order status progression was governed exclusively by automated provider synchronization (`GET /api/status`). If an external parcel was deleted or desynchronized, operators had no escape hatch to correct or advance the order's state.

## Decision
- **Order Editing strictly in `prete a expedier` (Ready to Ship)**:
  - Orders can only be edited while their status is `prete a expedier`, before the courier picks up or validates the shipment.
  - Updates are pushed to DHD via `POST /api/v1/update/order` prior to committing local database changes.
  - For standard orders, customer details, delivery location, and line items (products, sizes, quantities) are editable. Changing line items performs atomic stock movements (cancelling previous items and selling newly selected items) inside a single transaction.
  - For Échanges (`type = 2`) and Borrower orders (`borrowerId IS NOT NULL`), line-item edits are disabled to protect return linkages and borrower ledger integrity; only customer contact and address fields may be edited.
- **Graceful Courier Cancellation**:
  - `deleteOrder` on DHD treats 404 / already-deleted responses as successful cancellations so that local cancellation and stock restoration proceed cleanly.
- **Manual Status Override**:
  - Operators can manually override an order's status via a dedicated admin action.
  - Advancing to terminal statuses (`Cancel` or `Retour`) restores inventory with an explicit confirmation step and removes the order from future sync polls. Backward transitions from terminal statuses are blocked to protect inventory ledger integrity.

## Considered Options
- **Allowing edits on in-flight orders**: Rejected because couriers validate parcels upon pickup; mutating products or locations mid-transit creates irreversible desynchronization with physical parcels.
- **Decoupling tracking number from order primary key**: Considered to allow re-assigning tracking numbers when parcels were recreated externally. Deferred/rejected because providing pre-shipment edits and degraded cancellation eliminates the root need to re-key orders.
- **Bypassing courier sync on manual override via special flag**: Rejected in favor of existing behavior where terminal statuses (`Cancel`, `Retour`, `Livré`) are naturally omitted from in-flight sync targets.

## Consequences
- Operators can correct typographical and sizing mistakes in the pre-shipment queue without deleting and re-entering orders.
- Deleted parcels on carrier dashboards no longer lock orders in our database.
- Inventory quantities stay consistent across line item modifications and manual state advances.
