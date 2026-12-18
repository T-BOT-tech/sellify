# Marketplace Listing and Availability Contract

## Separate concepts

- **Listing publication** is Marketplace-owned. It answers whether a seller has published a proposition for discovery under its visibility and governance rules.
- **Availability** is a separate assessment owned by the relevant operational authority (for example, inventory, capacity, booking or service scheduling).
- A published Listing is not proof of stock, capacity, eligibility, feasibility or a fulfilment commitment.
- A zero or unknown stock signal must not silently unpublish a Listing.
- Discovery must preserve unknown availability as unknown; it must not coerce unknown to available or unavailable.

## Current read projection

Marketplace product search returns published Listings regardless of the legacy Catalog stock projection. Until a domain-owned availability assessment exists, it returns:
- `availability_state: UNASSESSED`
- `availability_assessed: false`
- `is_available: null` for compatibility with older response consumers.

The unified discovery provider preserves the nullable state and exposes `available: null`, not a boolean guess. Seller organization discovery counts published Listings independently of the stock projection.

## Checkout remains authoritative

Checkout performs a fresh server-side physical inventory balance check for physical products and rejects insufficient stock. Discovery visibility never authorizes a purchase or reserves inventory. Service capacity and other non-inventory feasibility checks remain separate.

## Non-goals

This change does not implement an availability engine, stock reservation, service capacity assessment, currency conversion or a cross-currency payment model.
