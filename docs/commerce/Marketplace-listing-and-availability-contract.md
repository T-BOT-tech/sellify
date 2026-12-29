# Marketplace Listing and Availability Contract

## Separate concepts

- **Listing publication** is Marketplace-owned. It answers whether a seller has published a proposition for discovery under its visibility and governance rules.
- **Availability** is a separate assessment owned by the relevant operational authority (for example, inventory, capacity, booking or service scheduling).
- A published Listing is not proof of stock, capacity, eligibility, feasibility or a fulfilment commitment.
- A zero or unknown stock signal must not silently unpublish a Listing.
- Discovery must preserve unknown availability as unknown; it must not coerce unknown to available or unavailable.

## Current runtime behavior — verified on main

The current `commerce.marketplace` discovery provider calls `searchMarketplaceListings()`. On current main, that function reads `catalog_products` joined to `tenants`, filters by `catalog_products.marketplace_listed = 1`, and synthesizes a result identifier from the tenant and Catalog product identifiers.

The current main branch does **not** yet use a Marketplace-owned `marketplace_listings` table as the public discovery source. Seller Participation / Listing persistence and Listing-backed publication remain unmerged implementation work; a submitted or pending Listing is not itself public publication.

For the existing legacy Catalog projection, discovery returns:
- `availability_state: UNASSESSED`
- `availability_assessed: false`
- `is_available: null` for compatibility with older response consumers.

The unified discovery provider preserves nullable availability and exposes `available: null`, not a boolean guess. A zero stock value does not remove the Catalog item from discovery. These are current runtime properties, not evidence that a Marketplace Listing lifecycle has already shipped.

## Target governed Listing projection

The intended target is a Marketplace-owned Listing projection exposed through the **existing** `commerce.marketplace` discovery provider. It must not create a parallel search, ranking or indexing authority.

The target projection must:
- Include only approved, public, currently eligible governed Listings.
- Resolve Catalog items, immutable published Offering versions and governed external-offer snapshots through their respective canonical owners/adapters.
- Keep publication separate from availability, price validity, quote acceptance, order creation, payment, booking and fulfilment.
- Preserve the existing discovery result contract and nullable availability semantics where no authoritative assessment exists.
- Revalidate current commercial and operational facts at checkout or the relevant downstream command.

### Legacy compatibility and governance takeover

Until a Catalog target is explicitly taken over by governed Listing publication, its legacy `marketplace_listed` behavior remains unchanged.

Takeover must be explicit and audited per target. After takeover, the governed Listing becomes the sole publication source for that target:
- Only an eligible public `PUBLISHED` Listing is discoverable.
- `DRAFT`, `PENDING_REVIEW`, `REJECTED`, `SUSPENDED`, `WITHDRAWN` and `RETIRED` states suppress legacy fallback.
- A missing Listing row, stale target, transient read failure or unavailable dependency must not silently resurrect legacy visibility or imply approval.
- Rollback to legacy publication is a separate explicit, audited operation; it is never inferred from missing data or a failed read.
- Legacy Catalog flags must not be silently bulk-converted into approved governed Listings.

## Checkout remains authoritative

Checkout performs a fresh server-side physical inventory balance check for physical products and rejects insufficient stock. Discovery visibility never authorizes a purchase or reserves inventory. Service capacity and other non-inventory feasibility checks remain separate.

A Listing-backed projection must not reserve inventory or capacity, create a Quote or Order, authorize a Payment, or initiate Fulfillment or Logistics. Those actions remain with their canonical authorities and commands.

## Non-goals

This contract does not implement an availability engine, stock reservation, service capacity assessment, currency conversion or a cross-currency payment model. The target governed Listing projection described above is an architecture contract, not a claim that the runtime implementation is already present.
