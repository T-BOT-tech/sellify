# Public Marketplace — Offering Publication Boundary

**Status:** Proposed, source-backed, documentation-only assessment. No runtime behavior changed.  
**Repository:** T-BOT-tech/sellify  
**Baseline:** a50af24f057047a0fdc3a9e5e507fd708d39b7da  
**Scope:** Offering Composition → Public Marketplace discovery and buyer checkout.

## Decision

An internally PUBLISHED Offering is not established as publicly published or purchasable. The inspected Offering lifecycle and Public Marketplace listing lifecycle are separate.

The Offering store supports tenant-scoped Offering records, immutable versions, component groups, required/optional/alternative selections, fixed/selectable quantities, dependencies, price treatment, component-sum/fixed-bundle pricing, and publish/suspend/retire lifecycle. Publishing updates the Offering and current published version; it does not, in the inspected Offering route/store, create a public Marketplace listing or channel-specific publication decision.

The current Marketplace buyer journey is Catalog-listing based. The listing client loads /api/marketplace/search; cart entries are keyed by listing_id; checkout groups listing entries by seller/currency and sends Catalog item/listing lines. The checkout payload does not include Offering ID, pinned version, component/group selections, or an Offering selection fingerprint.

**Disposition:** KEEP Offering Composition, Catalog, Pricing, Commerce, Payment, Inventory, Booking, Fulfillment and Logistics as distinct authorities. ADAPT existing Marketplace/channel publication mechanisms if they can represent Offering targets; otherwise BUILD the smallest reusable target-reference extension. Do not interpret Offering PUBLISHED as Marketplace availability.

## Evidence inspected

- backend/lib/offerings-store.js: getOfferingSync(), listOfferings(), publishOffering(), changeOfferingStatus().
- backend/server.js: handleOfferings() and tenant-authenticated Offering routes; public unauthenticated Marketplace search route.
- app/src/marketplace/listings.js, cart.js, checkout.js: public listing discovery, listing-keyed cart and Catalog-line checkout payload.

The Offering route requires a tenant session and Offering permissions. Marketplace search is a separate public read path. Offering publish validates Catalog freshness, supersedes the prior published version, publishes the draft version, updates the Offering lifecycle state and records audit lineage. The inspected Offering response has no channel publication or public buyer eligibility field.

This is a bounded finding, not proof that no related channel publication capability exists elsewhere in the repository. Gate A below requires a complete cross-reference before code changes.

## Authority and semantic boundaries

| Concern | Authority | Rule |
|---|---|---|
| Product/Service identity, unit, precision | Catalog | Reference canonical component IDs; do not clone identity. |
| Composition and immutable version | Offering Composition | Buyer selection must reference a specific published version. |
| Channel publication/visibility | Marketplace/channel publication | Explicit seller-scoped, channel-specific publication decision. |
| Price evaluation | Shared Pricing evaluator | Server evaluates; browser totals are previews only. |
| Accepted seller commitment | Commerce / Orders | Preserve parent Offering and selected component lineage. |
| Stock and movements | Core Inventory | Publication/listing does not prove stock or reserve stock. |
| Payment evidence/lifecycle | Payment Core | Order creation is not payment success. |
| Service execution | Service Booking / Service Operations | Service components route to service lifecycle. |
| Delivery | Fulfillment / Logistics | Physical components route to owning operational domains. |

Do not add an Offering-specific inventory, pricing, payment or fulfillment engine. Do not use a generic isMarketplaceListed flag without checking the existing channel model first.

## Required publication contract

The implementation design must determine whether existing Marketplace/channel publication records can represent an Offering target. If so, ADAPT them. If not, BUILD a minimal reusable target-reference extension.

The publication decision needs, at minimum:
- target type and canonical target ID (Offering);
- seller organization/tenant scope;
- channel identifier;
- explicit publication state and audit actor/timestamps;
- pinned Offering version or an explicit current-version policy;
- idempotency and optimistic concurrency;
- public-safe discovery projection;
- eligibility checks for seller participation, Catalog component freshness, pricing readiness and supported operational capabilities.

Offering lifecycle PUBLISHED means the definition/version is internally published. Marketplace publication means the seller explicitly makes an eligible version discoverable through a buyer channel. Neither implies real-time stock, supplier capacity, booking availability or fulfillment commitment.

Suspension, withdrawal, retirement, version supersession, seller participation suspension and Catalog component changes require explicit propagation rules. Stale/ineligible Offerings must not remain silently purchasable.

## Buyer selection and checkout

The buyer journey must:
1. Discover only Marketplace-published and currently eligible Offerings.
2. Read a public-safe snapshot of the published version and seller context.
3. Select required, optional and alternative component groups within server-defined cardinality.
4. Select quantities within Offering constraints and Catalog-owned unit/precision.
5. Enforce dependencies and INCLUDED / CHARGEABLE / DISPLAY_ONLY treatment.
6. Receive server-calculated price, currency and provenance.
7. Review seller, terms, selected components, price and operational expectations.
8. Submit an idempotent checkout intent referencing Offering ID, immutable version and normalized selections.
9. Revalidate publication, version, Catalog state, price and eligibility on the server.
10. Persist immutable parent Offering and component lineage in the resulting commercial order.

Do not flatten an Offering into unrelated cart lines if that loses parent identity, fixed-bundle price, included components, dependencies or seller commitment. Multi-seller grouping may remain, but seller/Offering identity and currency boundaries must remain explicit.

## Operational and identity boundaries

- Reuse the shared Pricing evaluator and server-owned inputs. Fixed-bundle and included-component semantics must be preserved; component-sum pricing must not double-charge included/display-only components.
- The current basic subtotal model does not establish promotions, taxes, fees, duties, channel charges, seller subsidies or negotiated terms. Record those as pricing-policy gaps; do not invent them in this increment.
- Do not reserve/decrement stock because an Offering was viewed or added to cart.
- On accepted checkout, route Product components to Inventory/Fulfillment policy and Service components to Booking/Service Operations. Reservation/commitment semantics must be owned and transactional in those domains.
- Payment Core remains the authority for financial evidence and transitions.
- Anonymous browsing can remain public. Define whether guest checkout may create accepted commitments. A client-supplied buyer ID is not proof of identity; guest principal creation/binding and authenticated-buyer requirements must be server-controlled and explicit. This is a policy gap to resolve, not a conclusion that the current path is necessarily exploitable.

## Implementation gates

### Gate A — complete source verification
- Cross-reference channel publication, Marketplace listing records, seller participation, discovery and Offering references across the repository.
- Trace searchMarketplaceListings() and createMarketplaceOrder() through their storage implementations.
- Inspect Order line/snapshot schemas and existing Offering-to-Order adapters.
- Map tests and CI coverage.
- Reuse existing capabilities before proposing new tables/endpoints.

### Gate B — publication contract
- Define target reference, channel, seller authorization, version pinning, lifecycle propagation, idempotency and public projection.
- Test that an internally PUBLISHED but not Marketplace-published Offering is neither discoverable nor purchasable.
- Test suspended, withdrawn, retired and stale Offering rejection.

### Gate C — buyer selection and pricing
- Add public read-only Offering discovery/detail projection.
- Build selection UI from published version groups/components.
- Validate selections and evaluate price server-side.
- Test tampering, stale versions, precision, dependencies, cardinality, currency and price changes.

### Gate D — canonical checkout and operations
- Add an idempotent Offering-aware checkout command and immutable parent/component snapshot lineage.
- Preserve multi-seller/currency boundaries.
- Reuse Commerce, Payment Core, Inventory, Booking, Fulfillment and Logistics through bounded handoffs.
- Test retries, conflicting idempotency reuse, rollback, concurrency and partial multi-seller failure semantics.

### Gate E — pilot readiness
- Deliver buyer configuration/review and seller publication journeys.
- Certify mobile accessibility, ambiguous/offline network behavior, buyer identity policy and auditability.
- Do not claim live payment-provider or operational-capacity readiness without separate evidence.

## Disposition register

| Area | Disposition | Reason |
|---|---|---|
| Offering lifecycle/version | KEEP | Existing reusable composition authority. |
| Catalog component identity | KEEP | Canonical component authority. |
| Marketplace listing/search/cart/checkout | ADAPT | Current path is Catalog-listing based. |
| Channel publication for Offerings | BUILD or ADAPT | Not established by inspected Offering lifecycle. |
| Buyer Offering selection UI | BUILD | Current cart has no component-selection contract. |
| Offering-aware checkout | BUILD or ADAPT | Current payload has no Offering/version/selections. |
| Pricing evaluator | KEEP | Shared evaluator already exists. |
| Inventory/Booking/Fulfillment/Payment | KEEP / COORDINATE | Preserve domain authorities. |
| Generic workflow engine or duplicated domain engines | REMOVE from proposal | Unnecessary and blurs authority boundaries. |

**Next action:** complete Gate A source verification before runtime implementation. This assessment does not authorize exposing every internally published Offering to public buyers.


## 2.4 Confirmed persistence-level Marketplace boundary

A follow-up inspection of `backend/lib/store-sqlite.js` confirms the public search query:

```sql
SELECT p.*, t.seller_name, t.branding_json, t.vendor_code
FROM catalog_products p
JOIN tenants t ON t.chat_id = p.chat_id
WHERE p.marketplace_listed = 1
ORDER BY p.updated_at DESC
```

The returned listing projection is derived from Catalog Product/Service rows. It explicitly returns `is_available: null`, `availability_state: 'UNASSESSED'`, and `availability_assessed: false`. This is important: Marketplace listing visibility is not a stock or availability assertion.

The Offering schema migration (Phase 22 / migration 86) defines `offerings.status` as DRAFT/PUBLISHED/SUSPENDED/RETIRED and stores current published/draft version pointers. The inspected Offering schema does not include a channel identifier or Marketplace publication state. This strengthens the conclusion that the two publication concepts are currently distinct in the inspected persistence model.

The canonical storage function signature is `createMarketplaceOrder({ buyer_id, buyer_identity, customer_name, customer_phone, items, service_delivery, idempotency_key })`. Its input contract is item-line based; no Offering/version/component-selection parameter is present. The client and server signatures therefore agree on the current Catalog-line checkout boundary.

This evidence is stronger than UI-only inspection, but still bounded to the inspected current-main storage schema and route. Complete repository-wide cross-reference remains a Gate A task.


## 2.5 Existing seller channel configuration is not a listing-publication authority

A repository-wide path/name and source check found existing cross-channel work that must be reused rather than overlooked:

- `app/src/platform/seller-channel-storefront-contract.js` defines a generic channel vocabulary (`web`, `pwa`, `telegram`, `native_android`, `native_ios`, `embedded`, `partner`) and channel configuration statuses (`DRAFT`, `CONFIGURED`, `VERIFIED`, `PUBLISHED`, `PAUSED`, `UNPUBLISHED`). It explicitly says channel configuration does not own transactions, inventory, payments, fulfillment, identity, events or analytics.
- `app/src/platform/cross-channel-consistency-contract.js` defines one-business-truth/many-experiences invariants and identifies checkout/order as Commerce-owned, inventory as Inventory-owned, payment as Payments-owned, and fulfillment/logistics as their own authorities.
- `docs/FUX-55-SELLER-STOREFRONT-CHANNEL-AUTHORITY.md` documents the canonical seller channel settings path and Telegram verification/publication boundary.
- However, the current `backend/server.js` `handleSellerStorefrontChannelsGet()` builds its channel list only from `getTelegramStorefrontConfig(chatId)`. The concrete persisted/configured seller channel currently evidenced by this handler is Telegram. The generic channel vocabulary is a reusable contract, not proof that all channel types have persisted operational implementations.
- The Telegram `PUBLISHED` state gates that seller's Telegram storefront and Telegram checkout capability. It does not publish individual Catalog items or Offering targets into the Public Marketplace.

Therefore, reuse the seller-channel configuration and consistency contracts for channel readiness/capability declarations where applicable, but do not treat them as a generic per-target Marketplace Listing record or as evidence that an Offering is listed. Marketplace target publication remains a distinct responsibility to verify/design.

## 2.6 Existing Marketplace order persistence and snapshot lineage

The current Marketplace checkout store already persists a multi-seller purchase group and seller-specific order records:

- `marketplace_orders` stores the buyer-facing group, buyer identity, totals/status, tracking-token hash and idempotency key.
- `marketplace_seller_orders` links each seller-specific order to the buyer-facing group, seller tenant, organization, currency and subtotal.
- `marketplace_fulfillments`, `marketplace_inventory_reservations`, `marketplace_payment_allocations` and `marketplace_settlements` are existing Marketplace operational/financial projections and coordination records. Their existence does not remove the authority of the relevant canonical domains.
- The actual seller order item snapshots are embedded in the seller order's `order_json` through `insertOrder()`. Each current line snapshot includes Catalog item ID/type, name, server-resolved unit/quantity precision/quantity units, price, line total, currency and category. The seller order snapshot also records the buyer identity and Marketplace group ID.
- No separate `marketplace_order_items` table was found in the inspected schema; do not propose one without a demonstrated query/authority need.

The checkout command is idempotent: it hashes normalized buyer, customer, item and service-delivery intent; an identical replay returns the stored response, while conflicting reuse rejects. The transaction writes the buyer group, seller order snapshots and related Marketplace records together.

**Implication for Offering-aware checkout:** extend the existing seller order snapshot/lineage deliberately. Preserve parent Offering ID, immutable Offering version and normalized selected-component snapshot in the accepted seller order lineage. Do not build a parallel buyer-group/order persistence system or assume that simply exploding an Offering into Catalog lines preserves its commercial identity.


## 2.7 Important correction: current Catalog publication is a legacy flag, not a standalone Marketplace Listing record

The seller Catalog editor `app/src/products/catalog.js` exposes a “List on Marketplace” checkbox. It writes `marketplace_listed` as part of the Catalog product update. The Catalog persistence schema stores `catalog_products.marketplace_listed` as an integer column, and `searchMarketplaceListings()` selects directly from that Catalog table.

This is an implemented seller-controlled publication switch for connected Catalog items, but it is not evidence of a separate Marketplace-owned Listing entity with its own lifecycle, moderation, channel eligibility, seller participation, offer terms or independent seller mapping.

This creates a deliberate distinction between:
- **Current behavior:** a connected seller's Catalog row is included in public Marketplace discovery when its `marketplace_listed` flag is true.
- **Target architecture:** a Marketplace Listing is a Marketplace-owned publication/presentation record referencing a canonical Product/Service or Offer, with seller participation, channel scope, terms, governance and lifecycle. Product/Offer identity and commercial/operational authorities remain elsewhere.

Do not expand the legacy Catalog boolean to Offerings as a quick shortcut. The appropriate long-term design is a reusable Marketplace Listing target-reference model that can represent connected Catalog products/services, versioned Offerings, and governed external seller submissions without copying canonical business identity or forcing independent sellers to create a Sellify tenant. Existing Catalog flag behavior should be preserved during migration/adaptation until a tested compatibility path exists.

The existing `docs/commerce/Marketplace-listing-and-availability-contract.md` correctly states that Listing publication and availability are separate and Marketplace-owned; the current Catalog boolean implementation is a legacy implementation shortcut that does not yet fully express that target boundary.


## 2.8 Strategic scope guard: the Listing target must not be Offering-only or Sellify-tenant-only

The current repository implementation is narrower than the established Marketplace target architecture. Current public search joins `catalog_products` to `tenants`, so the evidenced source is a Sellify-connected tenant Catalog. The existing seller channel handler currently projects Telegram configuration. The current seller channel settings UI is not an independent Seller Center/Portal.

The strategic Marketplace architecture establishes a broader target:
- public multi-seller discovery plus B2B sourcing;
- both Sellify-connected businesses and independent external sellers;
- direct purchase and negotiated/RFQ transactions;
- a separate Public Marketplace frontend;
- a focused Seller Center/Portal and governed API path for independent sellers;
- canonical Product/Service identity where connected, and governed external seller mappings where not connected;
- Listing as Marketplace-owned publication/presentation, distinct from Offer, Product/Service, Availability, Quote and Order.

Accordingly, the future Marketplace Listing contract must be target-polymorphic and seller-participation aware. At minimum it must be capable of referencing:
1. a connected canonical Catalog Product/Service;
2. a versioned internal Offering;
3. a governed external seller offer/listing whose source identity is not a Sellify tenant Catalog row.

These are not three separate commerce engines. They are different seller/target adapters into one Marketplace publication and discovery boundary, with shared seller governance, public projection and policy. Negotiated/RFQ offers should converge on the existing Commerce Quote/Order authorities rather than be forced into direct checkout.

Do not let this Offering work package become a reason to narrow Marketplace to bundles or connected Catalog sellers. This PR addresses one high-value buyer/seller path and records the reusable listing boundary that the wider Marketplace requires.


## 2.9 Current direct-checkout price and operational behavior to preserve/validate

The current Marketplace checkout implementation performs useful server-side operational validation that an Offering-aware extension must not bypass:

- For physical Product lines it reads the canonical Inventory movement balance at the seller's default location, rejects insufficient quantity, and appends a canonical `SALE` movement through `appendInventoryMovementInTransaction()` in the checkout transaction. The legacy Catalog stock value is updated as a compatibility projection.
- Service lines do not consume physical stock.
- The seller order snapshot records item identity/type, name, Catalog price, quantity units/precision, unit, line total, currency and category.
- Marketplace payment allocations begin `UNPAID`; Marketplace settlement coordination begins `PENDING`. Existing Payment Core integration and regressions must remain the financial authority.

A separate pricing review is required before implementing Offering checkout: current direct Marketplace checkout sets each line price from `catalog_products.price_minor` and marks the line assessment `VERIFIED` with source `MARKETPLACE_CATALOG`. This is a server-resolved Catalog base-price check, not evidence that the shared `backend/lib/pricing-evaluator.js` has a Marketplace profile or that customer/channel-specific commercial terms are evaluated in this path.

For Offering checkout, do not simply trust component Catalog base prices or reuse the current Marketplace `VERIFIED` label as proof of full Offering price evaluation. Define and test the appropriate server-side Pricing context, including fixed-bundle versus component-sum pricing, included/display-only treatment, currency and provenance. Whether the existing evaluator can be safely adapted for a Marketplace profile is a source-backed design decision for the contract phase; do not create a second pricing engine.
