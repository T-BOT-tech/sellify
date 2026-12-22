# Marketplace Seller Participation and Listing Publication — Source-Verified Design

**Status:** Proposed implementation contract; runtime implementation not yet present  
**Baseline:** `main` at `a50af24f057047a0fdc3a9e5e507fd708d39b7da` (2026-12-22)  
**Tracking:** Issue #446  
**Related:** PR #440 (publication boundary), PR #441 (buyer principal), PR #443 (cross-tab buyer session), PR #445 (buyer identity linking design)

## 1. Purpose and non-negotiable boundaries

Build a first-class Public Marketplace publication capability without reducing Sellify's intended Commerce OS scope to the current Catalog-only path or Telegram distribution. The Marketplace owns seller participation and listing publication/discovery. It does not take over Catalog identity, Offering Composition, Pricing, Quote, Order, Payment, Inventory, Booking, Fulfillment, Logistics, organization membership, or Supplier Network.

A listing being published means it is discoverable under Marketplace policy. It does **not** mean the target is available, price is guaranteed, a quote is accepted, stock/capacity is reserved, or an order/payment/fulfillment exists.

Support three target kinds in the contract:
1. **Connected Catalog Product/Service** — reference the existing canonical Catalog item and owning organization/tenant.
2. **Versioned Offering** — pin an existing immutable `offering_id + version_number`; never copy its component graph into Marketplace tables.
3. **Governed external seller offer** — a Marketplace-owned, provenance-bearing external offer snapshot; do not fabricate a Sellify Catalog item or force the seller to create a Sellify Workspace.

The external target is initially a governed discovery/RFQ/handoff target unless a verified canonical Commerce adapter exists. It must not be presented as direct checkout-ready merely because it is published.

## 2. Current-main source findings

All findings below were rechecked against the baseline commit above.

### 2.1 Existing Marketplace path

- `GET /api/marketplace/search` is the public buyer discovery route.
- `searchMarketplaceListings()` currently reads `catalog_products` joined to `tenants` where `marketplace_listed = 1`. The projection is Catalog-shaped (`seller_id`, `item_id`) and returns availability as `UNASSESSED`.
- `POST /api/marketplace/checkout` delegates to the existing `createMarketplaceOrder()` integrity path. It resolves Catalog rows server-side, applies quantity contracts, groups seller orders, uses idempotency and preserves canonical Order/Inventory/Payment linkage. This path must be extended deliberately, not replaced.
- Buyer UI lives in `app/src/marketplace/listings.js` and `app/src/marketplace/checkout.js`. It renders Catalog-shaped listings and creates Catalog-item cart intent.
- The UI has cached/offline discovery snapshots; cached publication data is not authority for checkout or availability.

### 2.2 Existing canonical authorities to reuse

- Catalog Product/Service identity is represented through the existing tenant Catalog (including `catalog_products` and normalized product JSON); `item_type` distinguishes product/service.
- Offering Composition is already implemented; do not create it again:
  - Migration 86: `offerings`, `offering_versions`, `offering_component_groups`, `offering_components`, `offering_commands`.
  - `backend/lib/offerings-store.js`: tenant/organization-scoped create, draft update, draft-version creation, publish, suspend and retire commands.
  - Existing composition supports required/optional/alternative components, fixed/selectable quantities, dependency rules, CHARGEABLE/INCLUDED/DISPLAY_ONLY treatment, COMPONENT_SUM and FIXED_BUNDLE modes.
  - Published composition is immutable; commands are idempotent and use expected versions; publication checks component existence/type/unit/quantity precision freshness.
  - Existing routes are under `/tenants/:chatId/offerings`.
- Reuse the shared Pricing evaluator and existing Commerce Quote/Order APIs. Confirm the exact public Marketplace pricing profile and quote contract before connecting Offering targets to checkout.
- Payment Core, Inventory, Service Booking, Fulfillment and Logistics remain separate authorities.

### 2.3 Existing concepts that are not Marketplace seller/listing authorities

- `supplier_network_profiles` and `supplier_network_catalog_listings` belong to Supplier Network discovery/procurement. Do not reuse them as Public Marketplace Seller Participation or Listing records.
- `marketplace_seller_admin` and `marketplace_seller_staff` currently grant Marketplace order operations only. They do not grant Catalog, Pricing, Payment, Inventory, Fulfillment or Logistics access. Do not widen them implicitly.
- Telegram storefront publication/configuration is a channel adapter, not Public Marketplace seller participation or publication.

### 2.4 Confirmed gaps

- No first-class Marketplace-owned Seller Participation record/lifecycle has been established in the reviewed source.
- No first-class Marketplace Listing entity/lifecycle exists in the current public discovery query; `marketplace_listed` is a legacy Catalog publication shortcut.
- Current Marketplace buyer discovery/checkout is Catalog-item based; no Offering selection/quote/checkout adapter is established.
- No independent external seller offer lifecycle is established.
- Seller onboarding, listing review/moderation, suspension/withdrawal and public publication are not a complete standalone Seller Center journey.

## 3. Domain model

### 3.1 Seller Participation

Marketplace Participation is a Marketplace-governed relationship. It is distinct from:
- an Organization or tenant;
- a tenant membership or contextual role;
- a Supplier Network profile/participation;
- a Telegram channel/storefront;
- a buyer principal.

Two participation modes:

**Connected organization**
- `participant_kind = CONNECTED_ORGANIZATION`
- References the canonical organization and tenant using a verified, unique mapping.
- Existing users and tenant memberships remain the identity/authorization source for seller operators.
- Participation status does not grant additional tenant permissions.

**Independent external seller**
- `participant_kind = EXTERNAL_SELLER`
- Has a Marketplace-owned seller profile and verification/review evidence.
- Does not require a Sellify tenant, organization, membership, Catalog or supplier profile.
- A future explicit organization connection is a reviewed linking operation, not an automatic merge.

Suggested participation states:
`DRAFT → SUBMITTED → UNDER_REVIEW → APPROVED → ACTIVE`; with governed transitions to `REJECTED`, `SUSPENDED`, `WITHDRAWN`, and where appropriate `CLOSED`.
Only Marketplace policy/operator commands approve, suspend or reinstate participation. A seller may edit its draft/profile and request withdrawal; it cannot self-approve or clear moderation.

### 3.2 Listing

Marketplace owns a stable Listing identity and publication lifecycle. Listing target is polymorphic and strongly typed:

- `target_kind = CATALOG_ITEM`: canonical `chat_id + product_id` and owning `organization_id`.
- `target_kind = OFFERING_VERSION`: canonical `offering_id + version_number`, owning `chat_id + organization_id`; only a published, eligible immutable version may be submitted.
- `target_kind = EXTERNAL_OFFER`: reference to a Marketplace-governed external offer snapshot/profile, with source, verification evidence, terms/provenance and review state. No fake Catalog row.

The Listing stores target reference and publication metadata, not a duplicate Product/Offering component tree, price engine, availability record, Quote or Order. Keep a target snapshot sufficient for audit and display; canonical target version remains authoritative.

Suggested Listing states:
`DRAFT → SUBMITTED → UNDER_REVIEW → PUBLISHED`; with `REJECTED`, `SUSPENDED`, `WITHDRAWN`, `RETIRED` transitions. Re-submission after material changes must create a new reviewable revision or explicit resubmission version; do not silently rewrite an already published historical snapshot.

A Listing should carry:
- stable id and seller participation id;
- target kind/reference and source owner scope;
- submitted/published revision and target version pin;
- channel/market scope and discoverability policy;
- moderation decision, reason and actor;
- eligibility/freshness status and reason codes;
- created/updated/published/withdrawn timestamps;
- optimistic row/revision version;
- idempotent command records and audit lineage.

Do not store a client-supplied `seller_id` as proof of seller ownership.

## 4. Eligibility and freshness

Publication validation must be a pure assessment: it must not reserve inventory, create a booking, request a commitment, accept a quote, or create an order.

At minimum:
- Seller Participation is APPROVED/ACTIVE and not suspended/withdrawn.
- Connected target exists in the exact mapped tenant/organization and is owned by that seller participation.
- Catalog item exists and is in an allowed Catalog lifecycle state; item type is supported.
- Offering target exists in the exact tenant/organization, the pinned version is PUBLISHED and remains the relevant immutable version; every component passes the existing Offering freshness contract.
- External offer profile/snapshot has required evidence, source provenance and review approval.
- Marketplace policy and requested channel/market scope permit publication.
- Required content, category, media, legal/compliance fields and seller disclosure pass policy.

Eligibility dimensions remain separate:
- Listing publication state;
- Catalog/Offering target validity and freshness;
- commercial price/terms state;
- channel eligibility;
- operational availability/feasibility;
- authorization;
- commitment/confirmation;
- fulfillment/execution.

A target change that invalidates a published Listing must not silently leave it appearing as purchase-ready. The Marketplace projection should move it to a non-discoverable or explicitly stale state according to policy, while retaining its audit/history. Revalidation must be repeatable and safe.

## 5. API command/query contract (proposed)

All seller commands are authenticated and authorized server-side. All commands accept an idempotency key and expected revision where state mutation is involved. Authorization is evaluated against the seller participation and target scope, not a client-supplied seller or organization id.

Initial command/query families:

- `GET /api/marketplace/seller/participation` — seller's own participation.
- `POST /api/marketplace/seller/participation` — request connected participation or begin external seller application; server resolves connected organization from authenticated context.
- `PATCH /api/marketplace/seller/participation/:id` — permitted profile/draft edits only.
- `POST /api/marketplace/seller/participation/:id/submit` — submit for review.
- `GET /api/marketplace/seller/listings` — own listings and review/freshness status.
- `POST /api/marketplace/seller/listings` — create draft against a typed target.
- `PATCH /api/marketplace/seller/listings/:id` — update permitted draft/revision fields.
- `POST /api/marketplace/seller/listings/:id/submit` — submit revision.
- `POST /api/marketplace/seller/listings/:id/withdraw` — seller-requested withdrawal.
- Operator-only review/approve/reject/suspend/reinstate commands with reason, expected revision and audit.
- Public `GET /api/marketplace/search` evolves into a Listing-backed projection while preserving a deliberate compatibility adapter for existing Catalog clients.

These are proposed routes, not claims that they exist. Exact route naming should follow current API conventions and be reconciled with current UI callers before implementation.

## 6. Authorization and governance

- Add Marketplace-specific permissions for participation and listing commands; keep seller order permissions unchanged.
- Connected sellers: resolve membership, organization, tenant and location scope from the authenticated server session. Do not accept client authority claims.
- External sellers: use a separately authenticated Marketplace seller principal with constrained Marketplace-only scope. Do not create a tenant membership just to authorize Marketplace participation.
- Operator moderation: explicit operator capability, reason, immutable audit event, idempotency and concurrency checks.
- Public discovery is anonymous and read-only; it cannot activate seller participation, approve a listing or mutate target state.
- Cross-tenant target references, mismatched owner ids and stale target versions fail closed.
- Preserve privacy boundaries: do not expose private seller contact, review notes or evidence through public listing projections.

## 7. Buyer discovery and commercial handoff

Keep the current Catalog checkout regression path intact while evolving the public projection.

- Catalog Product/Service Listing: resolve canonical target server-side; preserve existing quantity precision and cart snapshot checks. A service listing is not appointment availability.
- Offering Listing: buyer selects a valid published Offering version and component choices. Resolve and validate choices against the pinned Offering version. Evaluate price using the shared Pricing evaluator and the existing supported Offering price semantics. Create a canonical Quote or Order through the established Commerce contract; do not create Marketplace-specific order/payment tables or bypass payment/inventory/booking authorities.
- External Offer Listing: initially present as `REQUEST_QUOTE` / `CONTACT_SELLER` / governed external handoff only, with explicit status and source disclosure. Do not claim direct checkout, guaranteed price, or stock unless a canonical integration is proven.
- A Marketplace Listing is not an Offer acceptance, Quote, Order, Payment or Fulfillment. Preserve separate authority and lifecycle.

## 8. Persistence and migration design gates

The exact schema is conditional on the Wave 0 store map and must be implemented additively. Candidate Marketplace-owned records:
- `marketplace_seller_participations`
- `marketplace_external_seller_profiles` (only if not safely co-located as a typed profile in participation)
- `marketplace_listings`
- `marketplace_listing_revisions` (or equivalent immutable revision snapshots)
- `marketplace_listing_commands`
- review/moderation decision records if existing audit primitives do not provide the required queryable history.

Before adding tables, verify whether existing Marketplace-owned audit/command abstractions can satisfy these needs. Do not add a table for every conceptual noun. Use explicit foreign keys and partial unique constraints for connected seller mapping; use a CHECK constraint for target kind; avoid unsafe cross-table FK assumptions where SQLite cannot express them. Enforce ownership and target-kind validation in transactional store commands as well as constraints.

No migration should rewrite legacy `marketplace_listed` data automatically. Build an explicit, reversible compatibility projection/dual-read plan and compare counts and results before switching public discovery. Historical orders and order snapshots remain unchanged.

## 9. Required regression matrix

1. Connected seller can create and manage only its own participation/listings.
2. Cross-tenant, cross-organization and mismatched seller-target references fail closed.
3. External seller can participate without tenant/organization creation; external profile cannot impersonate connected tenant.
4. Seller cannot approve itself, edit moderation decisions, or access private review evidence.
5. Only supported target kinds accepted; malformed or mismatched typed references rejected.
6. Offering version must be published, pinned, immutable and fresh; stale component returns stable reason codes.
7. Catalog Product/Service lifecycle and target type are rechecked at submission and publication.
8. Duplicate idempotent commands replay; changed payload under same key conflicts.
9. Concurrent updates with stale expected version conflict; no lost update.
10. Listing publication never mutates stock, booking capacity, payment, Quote, Order or fulfillment.
11. Withdrawal/suspension immediately removes or gates public projection without deleting history.
12. Public search never exposes seller-private data and cannot mutate state.
13. Existing Catalog checkout, buyer principal, pricing, payment, inventory and supplier regressions remain green.
14. Listing target updates and revalidation cannot rewrite accepted order/quote snapshots.

## 10. Delivery sequence

### Slice A — Seller Participation + Catalog Listing (connected sellers)
Implement additive schema, transactional store commands, scoped authorization, seller UI, operator review and public Listing-backed discovery for connected Catalog Product/Service targets. Preserve legacy discovery via compatibility projection during rollout.

### Slice B — Offering Listing
Connect Listings to existing immutable Offering versions; add buyer Offering detail/selection and canonical Pricing/Commerce handoff. Do not duplicate Offering Composition or pricing.

### Slice C — Independent external seller
Add external seller principal/profile, review/evidence workflow and governed external-offer snapshots. Default commercial path is RFQ/handoff until a verified integration exists.

### Slice D — governance and operational hardening
Revalidation/index lifecycle, moderation operations, reporting, localization, multi-market policy, seller analytics and deeper cross-network journeys.

Each slice is end-to-end and independently tested. No schema-only release or inert UI.

## 11. Safety and acceptance

- No production deployment, production migration, destructive operation or PR merge without explicit approval.
- Keep all work in reviewable PRs and preserve current buyer, seller order, Supplier Network, Procurement and Commerce authorities.
- Exact-head CI and targeted runtime/browser/API regressions are required.
- This document is a source-verified implementation contract, not a certification that any new runtime behavior exists.


## 12. Fit within the complete Sellify product family

This implementation track is a bounded foundation, not a reduction of the Sellify destination to Listings or direct checkout. The superseding Part 2 baseline defines independent product experiences over shared Commerce OS authorities:

- **Public Marketplace:** discovery, broad search, seller/supplier discovery, product and service detail, direct commerce, sourcing, RFQs, negotiation, buyer relationships, trust, saved activity and buyer account/activity.
- **Seller Center:** independent seller entry and onboarding, organization linking where applicable, verification/trust, seller home, Catalog and Offering access through canonical authorities, listing composition/publication, order operations, RFQ/proposal/negotiation management, customers/messages, reporting, staff/permissions and integration.
- **Supplier and Partner experiences:** independent participation and task-specific journeys; supplier/procurement identities remain distinct from Marketplace seller participation.
- **Network Operations:** participation review, verification, moderation, policy, disputes, evidence and oversight.
- **Workspace:** remains independently useful without Marketplace participation; Marketplace participation does not force full Workspace adoption.
- **Embedded/distributed commerce:** web/PWA, POS, partner/API and future channels call the same canonical commerce operations; Telegram is one adapter, not the architecture.

Search must be broader than product search. It must distinguish products, services, sellers, supplier capabilities, offers and sourcing opportunities. Requirement-first discovery is a first-class network opportunity: a buyer can submit a structured demand when matching supply is absent, and the platform can invite eligible suppliers under explicit visibility and sourcing rules. Do not invent supply or silently convert a sourcing request into a Listing.

The Listing/Seller Participation slices in this document are prerequisites and shared infrastructure for these experiences. They do not replace or close the remaining Marketplace, Buyer Workspace, sourcing, negotiation, seller relationship, supplier, partner, moderation/disputes, reporting or embedded-commerce journeys.

## 13. Scope preservation and progressive delivery rule

The full target scope remains fixed; implementation sequencing is a delivery mechanism, not a product-scope cut. For each capability:
1. Preserve the complete target contract and the commercial opportunity it enables.
2. Reuse existing canonical authorities wherever they satisfy the invariant.
3. Deliver an end-to-end usable vertical slice rather than schema-only scaffolding.
4. Represent not-yet-integrated adapters honestly as pending, request-quote, or governed handoff states.
5. Never claim a capability is complete because a screen, route, table or green CI exists in isolation.
6. Keep R1/R2 free of AI/agent runtime dependency; intelligence-ready data and contracts may be prepared without activating an agent runtime.


## 14. Existing capability leverage and integration opportunities

A current-`main` source review identified reusable infrastructure that should materially reduce duplicate implementation while expanding the commercial opportunity:

### 14.1 Discovery engine as the shared distribution layer

Sellify already has the Phase 19 discovery foundation: provider registry, Marketplace/Product discovery, seller-organization discovery, Supplier Network federation, market-context normalization, deterministic matching, explainable ranking, opportunity modeling and a unified discovery API (Phases 19.2–19.12). Relevant current source includes:

- `backend/lib/discovery/marketplace-product-provider.js`
- `backend/lib/discovery/marketplace-organization-provider.js`
- the discovery provider registry and `/api/discovery` handlers in `backend/server.js`

New Listing publication should feed the existing Marketplace/Product provider through a bounded projection or provider adapter. Do not create a second search index, ranking engine, matching engine or opportunity engine. The provider must preserve Listing provenance, target type, publication version, seller identity and evidence so search results can explain why an offer matched.

**Opportunity:** combine product/service discovery with seller profiles, supplier capability evidence and buyer requirement intent. When direct supply is absent, the existing opportunity/requirement-first path can route the buyer into a structured sourcing request rather than fabricate a product result.

### 14.2 Reuse canonical commercial and operational authorities

- **Catalog:** `catalog_products` remains Product/Service identity and canonical descriptor authority.
- **Offering Composition:** migration 86 and `backend/lib/offerings-store.js` already provide versioned, immutable Offering composition. Listing references a published Offering version; it does not clone its component graph.
- **Pricing:** use `backend/lib/pricing-evaluator.js` and existing price contracts. Listing display data is indicative/contextual; Quote and accepted commercial snapshots remain separately owned.
- **Commerce:** preserve the existing Marketplace checkout and seller-specific Order path for supported Catalog Product/Service lines. Do not create a second order model.
- **Payment and Settlement:** Payment Core remains authoritative; a Listing publication or Order creation does not imply payment completion.
- **Inventory, Booking, Fulfillment and Logistics:** retain their existing operational ownership. Listing publication is not a stock reservation, service booking, capacity commitment or delivery promise.

### 14.3 Reuse Supplier Network evidence without merging identities

The existing Supplier Network capabilities—profiles, capabilities, capacity, qualification, service areas, commercial declarations and federation—can enrich discovery when visibility and freshness rules permit. They must not be repurposed as Marketplace Seller Participation identity, seller publication approval or proof of operational availability. A Supplier Network participant may also be a Marketplace seller, but that relationship must be explicit and independently governed.

### 14.4 Reuse platform reliability patterns

The runtime should follow existing repository patterns rather than introduce new infrastructure:

- `BEGIN IMMEDIATE` transactional commands and expected-version optimistic concurrency.
- Idempotency command records with request fingerprints and conflict detection.
- Append-only audit events using the existing audit helper/hash-chain.
- Existing authorization and tenant-membership boundaries, extended with narrow Marketplace permissions.
- Existing Node 24/SQLite deployment model; no new service, queue vendor, search vendor or subscription is required for the first slice.
- Existing Phase 0 regression harness and CI gates, extended with adversarial Listing lifecycle and discovery-projection tests.

### 14.5 Commercial opportunity expansion without scope dilution

The same typed Listing contract should support, in sequence:

1. Connected Catalog Product/Service listings with direct checkout only where the existing canonical path supports it.
2. Immutable Offering-version listings for bundles, packages, service combinations and configurable propositions.
3. Governed independent external seller offers, with RFQ/handoff until a trusted Commerce integration is available.
4. Buyer requirement-first sourcing and supplier invitation using existing demand, Procurement and discovery capabilities, while keeping Marketplace RFQ/Quote distinct from Procurement RFQ/Award/PO.
5. Multi-channel distribution through web/PWA, POS, partner/API and future adapters; channel publication must not become a new seller or commerce authority.

This is an efficiency and capability leverage strategy, not a reason to reduce the full product destination. Each integration must be demonstrated end-to-end and must preserve the domain boundaries above.
