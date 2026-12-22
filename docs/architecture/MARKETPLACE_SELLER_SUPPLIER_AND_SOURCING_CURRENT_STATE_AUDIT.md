# Marketplace Seller, Supplier Federation and Sourcing — Current-State Evidence Audit

**Status:** Source-backed audit supplement to PR #440.  
**Baseline:** `a50af24f057047a0fdc3a9e5e507fd708d39b7da`  
**Related contracts:** `MARKETPLACE_LISTING_AND_SELLER_PARTICIPATION_CONTRACT.md`; `PUBLIC_MARKETPLACE_OFFERING_PUBLICATION_BOUNDARY.md`.  
**Change class:** Documentation only. No runtime behavior, schema, migration, workflow or production configuration changed.

## 1. Why this audit matters

The Marketplace Listing contract must reuse existing Seller Network, Procurement, Discovery and authorization foundations. A superficial reading could incorrectly conclude either that Sellify has no seller participation capability, or that the existing Supplier Network and seller contextual roles already implement the full independent Marketplace Seller Center.

Neither conclusion is accurate.

The current source establishes meaningful connected-organization seller discovery, supplier participation/federation, RFQ and Procurement journeys, and contextual seller order permissions. It does not establish a complete independent external-seller onboarding and Listing publication authority or a dedicated independent Seller Center.

This audit distinguishes the implemented connected-organization capabilities from the broader target Marketplace.

## 2. Organization and seller discovery

### 2.1 Marketplace seller-organization discovery

`PHASE19.4_IMPLEMENTATION_HANDOFF.md` records Phase 19.4 as implemented. It defines a read-only provider that discovers canonical `organizations` only when the organization has public Marketplace presence through at least one currently discoverable Marketplace listing.

The implementation references:
- `backend/lib/discovery/marketplace-organization-provider.js`
- `backend/lib/discovery/index.js`
- `backend/server.js`
- `phase0/phase19.4-seller-organization-discovery-regression.mjs`

API: `GET /api/discovery/organizations`, with search, country, currency and seller filters.

The regression creates a connected tenant organization and a Catalog item with `marketplace_listed=1`, then verifies that the canonical organization is discovered and that its presence evidence is sourced from `organizations`. An organization with no discoverable Marketplace listing is excluded.

The test explicitly states that a published zero-stock listing still counts as Marketplace presence. Therefore:
- organization discovery is not a stock/availability assessment;
- it is a discovery projection, not a seller participation/onboarding lifecycle;
- it does not create supplier identity or mutate Commerce/Inventory/Payment state.

### 2.2 Supplier Network federation is a separate provider and authority

Phase 19.5 registers `supplierNetworkDiscoveryProvider` with provider ID `supplier-network` and entity type `supplier`. The regression requires buyer context and invokes the existing Phase 18 Supplier Network authority through the provider.

The test establishes:
- supplier participation is set against a supplier tenant/organization;
- a Supplier Network profile is published with visibility policy;
- supplier Catalog listings refer to canonical Catalog product IDs and supplier-specific SKU metadata;
- discovery is buyer-tenant scoped and authorization-protected;
- capacity signals can be projected with provenance and quality, including UNKNOWN when observation time is absent;
- the provider is read-only and does not mutate the source supplier profile authority.

The implementation handoff and regression distinguish `organizations` identity from `supplier_network` profile/participation evidence. Supplier Network federation is not itself proof of a separate Marketplace seller identity system. It is a supplier capability and sourcing network anchored to canonical organizations.

**Architecture implication:** reuse canonical Organization identity and the Supplier Network provider for supplier discovery and qualification/capacity evidence. Do not duplicate Supplier Network as Marketplace Seller identity. Marketplace seller participation remains a distinct governed commercial relationship and publication eligibility boundary, even when it references the same connected organization.

## 3. Procurement RFQ and supplier response are already substantial

Phase 17 establishes Procurement Demand, supplier relationships, RFQs, supplier responses, comparison, award and PO execution bridges. The Phase 17.1 implementation handoff explicitly separates Demand from later sourcing/RFQ and states that supplier identity is not owned by Procurement Demand.

The Phase 17.6 PO bridge regression exercises:
1. two supplier organizations with active supplier participation;
2. buyer-supplier relationships;
3. a Procurement Demand moved to sourcing;
4. an RFQ sent to suppliers;
5. supplier responses submitted with quantities, prices and lead times;
6. comparison and split award;
7. separate seller-specific Purchase Orders from the split award;
8. idempotency/duplicate PO rejection.

The regression explicitly rejects a single PO for a split award and creates one PO per awarded supplier organization. This preserves supplier and commercial boundaries.

The Phase 17.7 receiving regression extends the chain through approved PO and receipt. It verifies:
- Procurement-award PO is not a customer sale and does not create customer receivables;
- receipt requires an idempotency key;
- service items cannot create physical inventory receipts;
- canonical product type wins over conflicting legacy type;
- posted receipts create Inventory movement effects;
- identical retries do not duplicate movement;
- conflicting idempotency reuse and over-receipt reject;
- multi-line receipt movement and POSTED transition are atomic under injected failure.

### 3.1 RFQ capacity evidence snapshot

Phase 21.20 adds a further important control: when a Procurement RFQ is created, the backend snapshots matching buyer-visible Supplier Network capacity declarations. Client-supplied capacity evidence is ignored; private supplier evidence is excluded; snapshots remain immutable after supplier declarations change; idempotent RFQ replay returns the original snapshot.

Capacity declarations are explicitly not independently verified supply commitments. The test distinguishes SELF_REPORTED from UNKNOWN and checks freshness separately.

### 3.2 What this does and does not prove for Marketplace

These are real reusable sourcing capabilities, not placeholders. They should be retained and composed where the commercial context matches.

However, Procurement RFQ is a buyer-organization procurement workflow. It is not automatically the same as a public Marketplace RFQ journey:
- Procurement Demand and supplier relationship scopes are organization/tenant-bound.
- RFQ supplier responses and awards use Supplier Network/Procurement authorities.
- Procurement Award produces Purchase Orders, not a Marketplace buyer group or seller Commerce Order by implication.
- The tests do not establish public anonymous-buyer RFQ intake, public Listing-to-RFQ conversion, independent external seller principals, or a public Seller Center.
- A Marketplace sourcing journey must decide whether to adapt the Procurement RFQ capability or coordinate it through a bounded adapter, preserving its existing authorization and PO semantics. It must not silently treat a Procurement PO as a seller Commerce Order.

The target architecture should support both:
1. business procurement workflows that culminate in supplier Purchase Orders and receiving; and
2. Marketplace buyer/seller negotiation that culminates in canonical Commerce Quote→Order.

They may share discovery, supplier evidence, messaging and negotiation primitives where proven, but their transaction authorities and downstream commitments remain distinct.

## 4. Marketplace seller contextual roles

The central authorization policy defines `marketplace_seller_admin` and `marketplace_seller_staff`. The FUX-6 regression assigns these roles through `assignMembershipContextualRole` to a connected tenant membership, with organization or resource scope such as `marketplace:<organization_id>`.

The tested permissions are limited to:
- `marketplace_orders:view`
- `marketplace_orders:update`
- `locations:view`

The regression explicitly denies unrelated payment, inventory, fulfillment and logistics permissions. The existing canonical buyer role remains the buyer role.

The role catalogue describes the target Marketplace family (Seller Admin, Seller Staff, Buyer) as listings and buyer/seller workflows, but the executable contextual roles are documented as seller-side Marketplace order operations. Role-family metadata is not proof of all listed capabilities being implemented.

**Implication:** connected seller order operations have a real contextual authorization foundation. It does not establish:
- an independent external seller principal or onboarding authority;
- external seller membership without a Sellify tenant;
- full per-Listing create/edit/submit/moderate/publish permissions;
- a dedicated Seller Center product experience;
- seller fees, commission, settlement or dispute workflows.

Do not broaden the current seller roles to unrelated domain permissions. Add Marketplace publication permissions only when the Listing authority, scope model, audit and UI journey are designed and tested.

## 5. Current seller participation and identity disposition

| Capability | Current evidence | Disposition |
|---|---|---|
| Canonical seller organization identity | Existing `organizations` / tenant authority | KEEP |
| Public seller-organization discovery | Phase 19.4 read-only provider, Marketplace-presence gated | KEEP / ADAPT |
| Supplier participation | Existing Supplier Network participation anchored to organization | KEEP |
| Supplier profile, catalog, qualification, capacity, trust and performance | Phase 18 Supplier Network capabilities and projections | KEEP |
| Buyer-supplier relationship | Procurement relationship authority | KEEP |
| Procurement RFQ, responses, comparison, award and PO | Existing Procurement authority and regressions | KEEP |
| Connected Marketplace seller order roles | Contextual membership roles with narrow permissions | KEEP |
| Independent Marketplace seller identity/participation | Not established by inspected evidence | BUILD / ADAPT |
| Marketplace-owned per-target Listing record/lifecycle | Current Catalog boolean is legacy publication shortcut | BUILD / ADAPT |
| Independent Seller Center/Portal | Not established by inspected evidence | BUILD |
| Governed external seller API | Not established by inspected evidence | BUILD |
| Public Marketplace RFQ → Commerce Quote → accepted seller Order | Not established by inspected evidence | BUILD / ADAPT |

## 6. Required boundary refinements to the target contract

1. **Do not create a second organization identity.** Connected seller and supplier records must resolve to canonical Organization IDs.
2. **Do not equate Supplier participation with Marketplace seller participation.** A supplier may be discoverable for procurement without having a public Marketplace Listing; a Marketplace seller may not be a supplier in the Procurement sense.
3. **Do not equate Marketplace organization discovery with seller onboarding.** Phase 19.4 only discovers organizations with Marketplace presence.
4. **Do not equate Procurement RFQ with Marketplace RFQ.** Reuse the sourcing foundation where appropriate, but retain separate transaction outcomes and authorization scopes.
5. **Do not treat a declared capacity signal as a confirmed supply commitment.** Preserve its quality, observation time, validity, visibility and immutable RFQ snapshot.
6. **Do not treat Marketplace contextual roles as a Seller Center.** They currently prove narrow connected-organization order permissions.
7. **Do not force external sellers into tenants.** Introduce governed external seller identity/mapping and scoped principals without fabricating an Organization or Catalog record.
8. **Do not add Listing publication permissions to the existing seller roles before defining Listing ownership, target scope, moderation and audit.**

## 7. Recommended implementation work packages after contract review

### WP-MKT-01 — Seller participation and identity adapter
- Connected organization mapping with explicit authorization and audit.
- External seller profile and governed identity/principal model.
- Verification, restricted scope, suspension, appeal and offboarding.
- No duplicate user/organization or Supplier Network identity.

### WP-MKT-02 — Marketplace Listing authority
- Target-polymorphic Listing references.
- Compatibility adapter for `marketplace_listed`.
- Listing lifecycle, channel/market scope, moderation, version pinning and public projection.
- Listing-specific permissions and idempotent commands.

### WP-MKT-03 — Seller experiences
- Connected-seller Marketplace management capability within Workspace.
- Independent Seller Center/Portal.
- Governed API with seller-scoped identity, audit, idempotency and reconciliation.
- Seller Order operations remain distinct from listing management.

### WP-MKT-04 — Public sourcing and transaction adapters
- Public Marketplace RFQ intake and seller response journey.
- Reuse Procurement/Supplier Network components only where authority and transaction semantics match.
- Public buyer principal and seller principal rules.
- Negotiated Marketplace proposal to canonical Commerce Quote→Order adapter.
- Separate Procurement RFQ→Award→PO path remains intact.

### WP-MKT-05 — Certification
- Cross-seller and cross-tenant isolation.
- External seller onboarding and suspension.
- Listing moderation and stale target/version handling.
- Procurement vs Marketplace RFQ separation.
- Capacity evidence provenance and staleness.
- Idempotency, retries, partial multi-seller outcomes and audit.
- Existing Procurement, Supplier Network, Marketplace and Payment regressions remain green.

## 8. Evidence limitations

This audit inspected the named Phase 17, 19, 21 and authorization handoff/regression artifacts at the recorded baseline. It does not claim that every current server route, migration, UI screen, API response or test in the entire repository has been exhaustively traced. Runtime execution of the cited regression scripts was not performed as part of this documentation-only audit; their recorded source assertions and handoff status are evidence of test design/results, not a new test run in this session.

No production seller onboarding, external API, Listing migration or Marketplace RFQ feature is authorized or implemented by this document.
