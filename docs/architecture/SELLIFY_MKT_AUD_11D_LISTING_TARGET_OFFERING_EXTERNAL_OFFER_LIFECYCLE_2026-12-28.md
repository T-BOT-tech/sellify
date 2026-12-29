# MKT-AUD-11D — Marketplace Listing Targets, Offering Publication and External-Offer Lifecycle Audit

**Date:** 2026-12-28  
**Repository:** `T-BOT-tech/sellify`  
**Audited base:** `main` at `56ce6332571670af1a42bc9bf952aa28dac81014`  
**Audit type:** Source-backed architecture and implementation evidence audit  
**Status:** Completed focused source review; implementation and runtime certification not performed  
**Scope:** Catalog-backed Listing targets, immutable Offering-version publication, external seller offer snapshots, Listing lifecycle, public discovery and downstream commercial actions  
**Related work:** Issue [#446](https://github.com/T-BOT-tech/sellify/issues/446), documentation PR [#440](https://github.com/T-BOT-tech/sellify/pull/440), draft runtime PRs [#450](https://github.com/T-BOT-tech/sellify/pull/450) and [#451](https://github.com/T-BOT-tech/sellify/pull/451), projection correction [#493](https://github.com/T-BOT-tech/sellify/pull/493)

---

## 1. Executive conclusion

Sellify already has a real, versioned Offering Composition capability. It also has a working public Marketplace discovery path for Catalog Product/Service records. These are useful foundations, but they are not yet connected by a Marketplace-owned, typed Listing publication capability.

The central finding is:

> **One Marketplace Listing capability must publish governed references to different commercial source types without becoming the authority for those sources.**

The target model must support at least three distinct target kinds:

1. `CATALOG_ITEM` — a canonical Catalog Product or Service.
2. `OFFERING_VERSION` — one immutable, published Offering version.
3. `EXTERNAL_OFFER_SNAPSHOT` — an immutable, provenance-bearing snapshot of an offer whose canonical source remains outside Sellify.

These are not three separate Listing systems. They are typed adapters into one Marketplace-owned participation, publication, moderation, visibility and discovery capability.

Marketplace must own seller participation, Listing identity, target binding, publication decisions, public-safe projection and moderation. It must not take over Catalog identity, Offering composition, external seller records, Pricing, availability, Quote/Order acceptance, Payment, Inventory, Booking, Fulfillment or Logistics.

The current implementation does not yet provide this complete model. The next work is therefore a bounded extension of existing authorities and the existing discovery provider—not a second Catalog, a second Offering engine, a second search engine or a universal workflow platform.

**No runtime, schema, migration, authentication, production or deployment change is authorized by this audit.** This document records evidence and implementation-ready tasks only.

## 2. Strategic alignment and governing distinctions

The governing Sellify Part 2 baseline distinguishes:

- Product/Service identity from an Offering proposition.
- An Offering proposition from its Marketplace Listing.
- A Listing from availability or operational capacity.
- Availability from feasibility.
- Feasibility from authorization.
- Authorization from commitment.
- Quote from accepted Order.
- Order from Payment and Fulfillment.

It also establishes that Marketplace is a public commercial destination and network interface, not merely a seller Catalog; that public browsing should not require a Workspace account; and that seller participation, publication and operational readiness are separate decisions.

The Commercial Architecture Refinement v1.1 adds the complementary rule: a composed proposition may involve several canonical components and operational lifecycles, but composition must not take ownership away from the domains responsible for those lifecycles.

This audit applies the governing rule:

**One governed capability, many purpose-built experiences, multiple interoperable channels, and one consistent source of commercial truth.**

The Marketplace Listing is the publication boundary. It is not a new commercial source of truth.

## 3. Evidence baseline and method

### 3.1 Exact source baseline

Repository source inspected against `main` at:

`56ce6332571670af1a42bc9bf952aa28dac81014`

The baseline was checked against the current-main Offering contract, Offering store, SQLite store, commercial-core evidence audit, related regression source and the current Marketplace design/runtime work.

### 3.2 Primary source evidence

| Evidence | What it establishes |
|---|---|
| [`docs/SELLIFY_OFFERING_COMPOSITION_CONTRACT_v1.0.md`](https://github.com/T-BOT-tech/sellify/blob/56ce6332571670af1a42bc9bf952aa28dac81014/docs/SELLIFY_OFFERING_COMPOSITION_CONTRACT_v1.0.md) | Current Offering semantics, version lifecycle, Catalog freshness, permissions, API routes and explicit non-responsibilities. |
| [`backend/lib/offerings-store.js`](https://github.com/T-BOT-tech/sellify/blob/56ce6332571670af1a42bc9bf952aa28dac81014/backend/lib/offerings-store.js) | Persisted Offering behavior, immutable published versions, publication freshness check, version supersession, suspension and retirement. |
| [`backend/lib/store-sqlite.js`](https://github.com/T-BOT-tech/sellify/blob/56ce6332571670af1a42bc9bf952aa28dac81014/backend/lib/store-sqlite.js) | Current public discovery query and its Catalog-flag source. |
| [Commercial Core Current-main Wave 0 audit](https://github.com/T-BOT-tech/sellify/blob/56ce6332571670af1a42bc9bf952aa28dac81014/docs/architecture/SELLIFY_COMMERCIAL_CORE_CURRENT_MAIN_WAVE0_EVIDENCE_AUDIT.md) | Current Catalog, Offering, Pricing, Quote, Order, Payment and operational authority map; public Offering-selection gap. |
| [`phase0/offering-composition-regression.mjs`](https://github.com/T-BOT-tech/sellify/blob/56ce6332571670af1a42bc9bf952aa28dac81014/phase0/offering-composition-regression.mjs) | Existing Offering HTTP/SQLite regression coverage. |
| [`phase0/first-experience-service-catalog-contract-regression.mjs`](https://github.com/T-BOT-tech/sellify/blob/56ce6332571670af1a42bc9bf952aa28dac81014/phase0/first-experience-service-catalog-contract-regression.mjs) | Catalog Product/Service behavior and Marketplace discovery compatibility for a service Catalog item. |
| [Issue #446](https://github.com/T-BOT-tech/sellify/issues/446) | Canonical Seller Participation and typed Listing target foundation contract, governance takeover and required acceptance matrix. |
| [PR #440](https://github.com/T-BOT-tech/sellify/pull/440) | Earlier source-backed Marketplace Offering publication boundary audit; draft and unmerged. |
| [PR #451](https://github.com/T-BOT-tech/sellify/pull/451) | Connected-organization, Catalog-backed seller participation and Listing draft/submission runtime proposal; draft and unmerged. |
| [PR #493](https://github.com/T-BOT-tech/sellify/pull/493) | Documentation correction distinguishing the current legacy discovery projection from target governed Listing projection; draft and unmerged. |

### 3.3 Verification limits

This audit inspected source and existing regression definitions. It did not execute the test suites, run a browser journey, create a hosted preview, test a live external seller integration, or certify production behavior. Existing regression files are evidence of intended assertions, not proof that this audit reran them.

The Marketplace-wide interactive preview and complete buyer journey remain separate verification work.

## 4. Current-state findings

### MKT-11D-01 — Offering Composition is implemented, but its publication scope is internal to the Offering capability

**Status:** Implemented within the current Offering contract.

The current implementation provides:

- Tenant- and organization-scoped Offering records.
- Immutable version records.
- Product/Service Catalog-referenced components.
- Required, optional and alternative selection semantics.
- Alternative-group cardinality.
- Fixed or selectable quantities with Catalog precision.
- Component dependencies.
- `CHARGEABLE`, `INCLUDED` and `DISPLAY_ONLY` price-treatment metadata.
- `COMPONENT_SUM` and `FIXED_BUNDLE` pricing modes.
- Draft editing with expected-version checks.
- Publication with current Catalog freshness validation.
- New draft revisions from a published version.
- Suspension and retirement.
- Idempotency, audit and server-side permission checks.

The publication command validates the draft and current Catalog references, marks the version `PUBLISHED`, and supersedes the previous published version. Published component/group records are protected against in-place mutation.

The current persisted Offering lifecycle includes `DRAFT`, `PUBLISHED`, `SUSPENDED` and `RETIRED`; version records also distinguish superseded versions. The contract explicitly says an `UNDER_REVIEW` Offering state is not implemented and must not be added without a real review authority.

**Important boundary:** Offering publication does not publish a Marketplace Listing. It does not create a Quote, Order, Payment, Inventory movement, Booking, resource allocation, Fulfillment or Logistics assignment.

**Disposition:** KEEP. Reuse the existing Offering ID and immutable version identity. Do not copy the component graph into Marketplace or create a Marketplace-specific Offering model.

### MKT-11D-02 — Public Marketplace discovery remains Catalog-flag-backed on current main

**Status:** Implemented legacy discovery path; governed Listing persistence is not established on this audited main baseline.

The current `searchMarketplaceListings()` function in `backend/lib/store-sqlite.js` selects `catalog_products` joined to `tenants`, filters on `catalog_products.marketplace_listed = 1`, and synthesizes a listing ID from the tenant and Catalog product IDs.

The projection returns Catalog-derived product/service information and explicitly returns:

- `is_available: null`
- `availability_state: 'UNASSESSED'`
- `availability_assessed: false`

This is an important existing safety property: publication visibility does not silently become a stock or service-capacity claim.

The function is the current `commerce.marketplace` discovery seam. The target Listing implementation should evolve this provider and its `searchMarketplaceListings()` adapter rather than add a parallel search/index engine.

**Disposition:** KEEP legacy compatibility during transition; ADAPT the existing provider to governed Listing projections after explicit per-target takeover. Do not bulk-convert legacy flags into approved Listings.

### MKT-11D-03 — Public Offering discovery and selection are not established

**Status:** Missing from the current public Marketplace checkout path; existing Offering-aware B2B Quote path is implemented.

The current commercial-core audit records that B2B Quote creation can accept Catalog lines and Offering selections and preserve Offering/version/component and pricing snapshots. It also records that the public Marketplace checkout path consumes Catalog listing items rather than Offering component selections.

Therefore:
- A published Offering is not automatically publicly discoverable.
- A Marketplace Listing targeting an Offering must be a separate publication decision.
- A public Listing must not imply that the buyer can already select all Offering components, receive an evaluated price, create a Quote or purchase the composition through the current public checkout.
- A Listing may be discoverable with a truthful action such as request information or request a quote only when that action is actually connected and supported.
- Direct purchase must remain disabled until the public buyer journey can resolve the pinned Offering version, component choices, server-authoritative pricing, accepted commercial snapshot and downstream domain requirements end to end.

**Disposition:** BUILD a typed Offering target adapter and public buyer selection path over the existing Offering and Commerce contracts. Do not duplicate Offering validation or Pricing.

### MKT-11D-04 — External seller offer snapshots are not a current canonical Marketplace target implementation

**Status:** Target architecture only; no complete current-main runtime was established in this review.

An independent seller or external provider may own an offer in its own system. Sellify must not force that seller into a Workspace tenant or create a fake Catalog Product/Service merely to make the offer searchable.

The Marketplace needs a governed snapshot boundary that can preserve:
- Which seller or external participant supplied the offer.
- Which external system or source record it represents.
- Who is authoritative for the source data.
- The source revision or version, where supplied.
- When Sellify captured the snapshot.
- Its validity or expiry, where supplied.
- Which fields may be shown publicly.
- Which commercial actions are supported: inquiry, sourcing response, quote handoff or a separately verified direct transaction path.

An external snapshot is not the external system's canonical record. It is a Marketplace-held, immutable discovery/publication representation with provenance.

**Disposition:** BUILD only after the typed Listing and external-participant contracts are agreed. Do not fabricate Catalog records or claim external price/availability authority.

### MKT-11D-05 — Current Listing work is not yet the complete target model

**Status:** Design and partial runtime proposals; not merged/complete on current main.

Issue #446 defines the intended typed targets:
- `CATALOG_ITEM`
- `OFFERING_VERSION`
- `EXTERNAL_OFFER_SNAPSHOT`

PR #451 adds a connected-organization Catalog-backed draft/submission slice. Its own description excludes public approval/publication and says a separate Network Operations reviewer authority and published projection remain future work. It does not implement all target kinds. It is stacked on buyer-principal work and a migration sequence that must be reconciled against the current accepted main and the migration-105 reservation in Issue #446.

PR #440 and PR #493 are documentation proposals, not runtime implementation. They must not be represented as shipped features.

**Disposition:** Do not merge #450 or #451 unchanged. Use their evidence selectively after resolving migration ancestry, permissions, target polymorphism and the identity/platform-authority pause boundary.

## 5. Target architecture: one Listing capability, three typed target adapters

### 5.1 Responsibility model

| Responsibility | Canonical owner |
|---|---|
| Product/Service identity and descriptive Catalog truth | Catalog |
| Offering proposition and immutable composition version | Offering Composition |
| External source offer and its source-of-truth lifecycle | External seller/provider system |
| Seller participation and verified Marketplace relationship | Marketplace |
| Listing identity, target binding, submission, publication, withdrawal, suspension and moderation | Marketplace |
| Public discovery/search projection | Existing `commerce.marketplace` provider, evolved as the single entry point |
| Contextual price evaluation | Shared Pricing evaluator and its canonical inputs |
| Quote, acceptance, Order and accepted commercial snapshot | Commerce |
| Payment, refund, reconciliation and settlement | Payment Core |
| Stock, booking, asset/rental, fulfillment and delivery commitments | Their respective operational domains |
| Partner access, delegated scopes and external delivery state | Integration/relationship contracts and the relevant partner authority |

Marketplace owns the publication decision, not every fact shown in the Listing.

### 5.2 Typed target contract

A Listing must bind to exactly one typed target. A generic unvalidated `target_id` is insufficient.

| Target kind | Required binding | Source validation | Key rule |
|---|---|---|---|
| `CATALOG_ITEM` | Canonical tenant + Catalog item identity | Resolve current Product/Service, owner and source revision | Never copy or recreate Catalog identity. |
| `OFFERING_VERSION` | Offering identity + immutable published version identity | Resolve version and verify parent Offering owner, tenant/org and eligible published status | Pin a specific version; never point at a mutable draft or “latest” pointer. |
| `EXTERNAL_OFFER_SNAPSHOT` | Marketplace-owned immutable snapshot/revision identity | Verify participant ownership, source provenance, validity and supported action mode | Preserve external authority; never create a fake Catalog item. |

The normalized target-reference design in Issue #446 is the preferred direction because it gives each target kind a real typed reference where possible, allows the Offering target to reuse the migration-86 version identity, and avoids a wide row of unrelated nullable polymorphic columns.

The Listing should point to a target-reference record. It should not copy Offering components or create duplicate Catalog/Offering identities.

### 5.3 Listing publication snapshot

The Listing needs a stable record of what was actually approved and published, distinct from the live target source.

A published Listing revision should preserve at least:
- Target kind and immutable target identity/revision.
- Seller participation identity and participant kind.
- Public-safe title, description and presentation fields approved for that revision.
- Publication scope/visibility and channel policy.
- Source revision/fingerprint and the time it was checked.
- Publication decision/provenance and relevant audit lineage.
- Supported buyer action modes.
- Any displayed price evidence as a non-authoritative, time/context-bound presentation value.

This is a publication snapshot, not a second Catalog or Offering. A changed source must create a new Listing revision or require explicit revalidation/resubmission; it must not silently rewrite the historical public representation.

### 5.4 External snapshot provenance

An external offer snapshot should preserve, where available:
- `source_system` or source adapter identity.
- `source_record_ref` and `source_revision`.
- Source issuer/authority and seller ownership mapping.
- `captured_at`, `valid_until` or source expiry.
- Content hash or equivalent integrity reference.
- Public-safe normalized fields and their provenance.
- Commercial-action capability and its constraints.
- Withdrawal, expiry and refresh lineage.

Missing provenance, unknown validity or failed refresh must remain explicit. A stale external snapshot must not be silently represented as current. Private integration credentials, private seller contacts, identity evidence and moderation notes must never enter the public projection.

## 6. Lifecycle reconciliation

### 6.1 Keep the lifecycles separate

The following are distinct state machines or decisions:

1. Seller Participation eligibility.
2. Source target lifecycle (Catalog item, Offering version or external source).
3. Listing draft/submission/review/publication/withdrawal/suspension/retirement.
4. Channel distribution and visibility.
5. Price evaluation and commercial eligibility.
6. Availability and feasibility.
7. Buyer Quote/Order acceptance.
8. Payment and operational execution.

One state must not be inferred from another.

### 6.2 Offering-version lifecycle effects

The following behavior is recommended for the Listing adapter:

| Offering event | Marketplace Listing effect |
|---|---|
| Offering draft created or edited | No change to an existing Listing. A draft is not a publishable Listing target. |
| Offering version published | Seller may request a new Listing revision targeting that exact version. Marketplace publication remains a separate decision. |
| A newer Offering version supersedes the pinned version | Do not silently retarget the Listing. Mark its target as requiring revalidation/update; suppress commercial actions until the seller submits a new Listing revision and the required checks pass. |
| Offering suspended | Immediately suppress purchase/quote actions and remove the Listing from public discovery unless an explicit, reviewed policy permits a non-transactional historical display. Default behavior is fail-closed. |
| Offering retired | Treat the target as ineligible for new commercial action and remove it from active discovery. Preserve historical Listing and transaction evidence. |
| Catalog component becomes stale or changes type/unit/precision | Offering publication freshness must fail as currently implemented; a new valid Offering version is required before a new Listing revision can be approved. |

The Marketplace must not change the Offering status or publish a new Offering version on the seller's behalf.

A Marketplace moderator may suspend a Listing under Marketplace policy without suspending or rewriting the underlying Offering. Conversely, the Offering owner may suspend the Offering, which makes its Listing target ineligible even if the Listing's own moderation status has not changed.

### 6.3 Catalog target lifecycle effects

For Catalog targets:
- Resolve the canonical item on every seller command and at the required discovery/action validation points.
- Preserve the source identity and source revision/fingerprint associated with the Listing revision.
- Treat deletion, ownership mismatch, Product/Service type mismatch or invalid source as ineligible.
- Define which descriptive changes require a new Listing revision and which may be safely reflected by an approved projection update.
- Never let a price display snapshot authorize checkout.
- Revalidate price, seller authority, item state and any relevant operational facts at the commercial action boundary.

Catalog publication compatibility must use the explicit per-target governance takeover defined in Issue #446 and corrected by PR #493.

### 6.4 External snapshot lifecycle effects

For external targets:
- A source refresh creates a new immutable snapshot revision; it does not overwrite the snapshot already published.
- A source withdrawal, expiry, ownership change or invalid provenance makes the target ineligible.
- A changed external revision requires the Listing's configured revalidation/resubmission policy.
- A failed provider read is not proof that the offer remains valid.
- If the source cannot provide authoritative availability or price, show unknown or request-only behavior rather than inventing certainty.
- A direct transaction requires an explicit delegated quote/order contract, idempotency and reconciliation semantics. A link or API key alone is not seller authority.

### 6.5 Legacy governance takeover

For Catalog targets, preserve the transition contract from Issue #446 and PR #493:

1. Before takeover, current legacy Catalog-flag behavior remains the compatibility source.
2. An explicit, audited per-target takeover selects governed Listing state as the publication authority.
3. After takeover, only an eligible governed public Listing is discoverable.
4. Pending, rejected, suspended, withdrawn, retired, stale or otherwise non-public governed state suppresses legacy fallback.
5. A missing Listing row, stale target, failed read or transient dependency failure must never silently restore legacy visibility.
6. Rollback is an explicit, audited operation with reason and policy; never infer rollback from missing data or an error.
7. Do not bulk-convert legacy flags into approved Listings.

Offering and external snapshot targets do not inherit legacy Catalog visibility. They require their own explicit governed Listing publication.

## 7. Buyer action eligibility: discovery is not transaction readiness

A Listing target must declare the buyer actions it can safely support. These are not interchangeable.

| Target | Discover | Request information | Request Quote / sourcing | Direct purchase |
|---|---|---|---|---|
| Catalog Product/Service | When governed/legacy visibility policy permits | When seller contact/action policy permits | When the canonical Quote path supports the item and seller | Only through the existing server-authoritative checkout path after current validation |
| Offering version | When a governed Listing pins an eligible published version | When permitted | When the buyer UI can configure the version and the Quote path can snapshot selected components and price | Not established in the current public Marketplace path; defer until the full Offering-aware buyer and operational journey is verified |
| External offer snapshot | When provenance, seller participation and visibility checks pass | Usually the earliest safe action | Only with a governed supplier/seller response and explicit Commerce Quote handoff | Only when external authority, delegated scope, pricing, acceptance, idempotency and recovery contracts are verified |

A public Listing must not promise a commercial action that the channel cannot complete.

For Offering-based checkout, the full path must preserve:
- Exact Offering version.
- Selected component keys and quantities.
- Canonical Catalog identity and freshness.
- Server-authoritative Pricing result and provenance.
- Accepted Quote/Order commercial snapshot.
- Component-to-operational-domain references and partial outcomes.

For external offers, Sellify must preserve the source system's authority and explicitly reconcile unknown outcomes. A Marketplace discovery snapshot alone is not a purchasable contract.

## 8. Rentals, subscriptions, bundles and outcome propositions

The target architecture should not exclude rentals, subscriptions, recurring services, bundles or outcome-based propositions. However, the current Offering implementation must not be overclaimed.

Current Offering components reference tenant Catalog Products/Services and support bounded selection, quantity, dependency and pricing-treatment semantics. They do not, by themselves, implement:
- Rental asset custody, time-bounded reservation, return or maintenance.
- Subscription billing cadence, entitlement, renewal, pause, cancellation or usage metering.
- Service capacity, booking or resource commitment.
- Multi-party sourcing or partner execution.
- Outcome evidence and milestone acceptance.

The Listing may publish an eligible Offering version that references these capabilities only after the required domain-specific contracts and action modes are established. Offering Composition may describe the commercial proposition; the relevant operational/recurring domain retains its own lifecycle and authority.

Do not add rental/subscription fields to every Listing or turn Offering Composition into a universal workflow engine. Use typed domain references/adapters only where real scenarios justify them.

## 9. Reuse and leverage opportunities

### LVR-11D-01 — One typed target adapter boundary

**Opportunity:** A single Listing capability can publish Catalog, Offering and external offer targets through typed adapters.

**Leverage:** Reuse across independent sellers, connected sellers, public Marketplace, Seller Center, partner distribution and future channels. Avoid three competing Listing engines.

### LVR-11D-02 — Reuse immutable Offering versions

**Opportunity:** Bind Listing to an existing Offering version ID.

**Leverage:** No duplicate component graph, no second versioning system, and stable historical publication. Existing Offering freshness and version protections remain authoritative.

### LVR-11D-03 — External participation without Workspace migration

**Opportunity:** External sellers can publish governed snapshots without a fake tenant or Catalog record.

**Leverage:** Lower onboarding friction, preserve external source ownership, and allow independent sellers to participate before adopting Sellify Workspace.

### LVR-11D-04 — One discovery provider, multiple target adapters

**Opportunity:** Evolve the current `commerce.marketplace` provider and `searchMarketplaceListings()` seam.

**Leverage:** Existing search consumers, filtering, result semantics and buyer experiences can be migrated incrementally without a parallel search engine.

### LVR-11D-05 — One commercial truth, multiple distribution channels

**Opportunity:** Reuse a governed Listing and its target across public web, responsive mobile, embedded storefronts and partner distribution, subject to each channel's scopes and action support.

**Leverage:** A seller should not need to create a separate product, Offering or seller identity for every channel. Channel-specific presentation does not become a new canonical commercial record.

### LVR-11D-06 — Better commercial conversion without false readiness

**Opportunity:** Offerings and external snapshots can expand Marketplace discovery and sourcing while keeping action eligibility explicit.

**Leverage:** New revenue paths can be introduced progressively: discover → inquire → source/quote → direct transaction, instead of claiming direct checkout before the full path exists.

### LVR-11D-07 — Preserve operational-domain composability

**Opportunity:** An Offering can represent a coherent proposition while component-level commitments remain with Inventory, Booking, Rental/Asset, Fulfillment, Logistics or external providers.

**Leverage:** Bundles, services, rentals and outcome-based commerce can expand without duplicating operational engines.

## 10. Architecture and data invariants

These invariants should become contract and regression tests before runtime activation:

1. Every Listing has exactly one valid typed target.
2. Target type and reference shape must agree; invalid mixed target fields are rejected.
3. A connected seller's target must belong to its verified organization/tenant.
4. An external seller target must not require a Sellify Workspace tenant or fabricated Catalog item.
5. An Offering target must reference an immutable published version and its canonical owner.
6. A draft or superseded Offering version cannot be silently treated as the current eligible target.
7. A new Offering version never silently changes an existing published Listing target.
8. External snapshots are immutable by revision and preserve source provenance/validity.
9. Source changes, expiry, withdrawal, stale reads and ownership mismatch never become success.
10. Marketplace moderation and Offering suspension remain separate authorities.
11. Seller submission is not review approval; participation approval is not Listing publication.
12. Listing publication is not availability, feasibility, authorization, commitment, Quote, Order, Payment or Fulfillment.
13. Availability remains nullable/`UNASSESSED` unless an authoritative domain provides a current assessment.
14. Public projection is an allowlist; it excludes private contacts, identity evidence, internal notes, moderation metadata and credentials.
15. Price shown in discovery is not trusted checkout input; commercial action re-evaluates through canonical Pricing/Commerce.
16. Listing reads and publication do not create or mutate Inventory, Booking, Quote, Order, Payment, Fulfillment or Logistics records.
17. Idempotency, expected versions, audit append and mutation must be atomic.
18. Projection invalidation and cache behavior must not resurrect withdrawn, rejected, suspended or stale targets.
19. Legacy Catalog visibility changes only through explicit, audited per-target takeover or rollback.
20. Historical Listing revisions and accepted commercial snapshots remain stable.

## 11. Required regression and preview matrix

| Area | Required cases |
|---|---|
| Catalog target | Product and Service; wrong tenant; missing/deleted item; type change; source revision change; legacy-only visibility; takeover; rollback |
| Offering target | Published version; draft rejected; wrong tenant/org; wrong Offering owner; superseded version; new version published; Offering suspended; Offering retired; stale component Catalog reference |
| External target | Valid source snapshot; unknown source; missing provenance; expired snapshot; source withdrawal; changed revision; source read timeout; seller ownership change; no fake Catalog/tenant |
| Listing lifecycle | Draft, submit, pending review, approval/rejection after authority gate, publication, withdrawal, suspension, retirement, resubmission, expected-version conflict |
| Governance | Missing Listing row after takeover; duplicate legacy/governed target; non-public state suppresses fallback; failed provider read; explicit rollback only |
| Security | Cross-tenant isolation; participant/target ownership; delegated partner scope; no self-review; revoked/suspended participant; public projection privacy allowlist |
| Reliability | Idempotent replay; changed payload under same key; concurrent submit/review; audit failure rollback; projection invalidation; backup/restore; repeated initialization |
| Commerce boundary | Price re-evaluation; availability unknown; Quote ≠ Order; Payment unchanged; no inventory/capacity reservation; component-level partial outcomes |
| UI/experience | Public Marketplace discovery; Seller Center draft/preview/submit; review UI only after trusted authority; responsive Android viewport; offline pending vs server-accepted states |
| End-to-end | Catalog direct path; Offering configure → Quote → acceptance → Order; external inquiry/Proposal → explicit Quote handoff; channel continuity and recovery |

### Preview evidence levels

The preview must be labelled accurately:
1. Static mockup.
2. Interactive visual prototype.
3. Source-connected frontend.
4. End-to-end working preview with isolated test data.
5. Production-validated journey.

Target level is 4 where feasible. A working screenshot or local static frontend is not an end-to-end preview. The complete buyer and seller journeys must be exercised in a phone-accessible environment, including failure and retry paths.

## 12. Prioritized implementation-ready task inventory

These tasks are bounded recommendations, not implementation authorization.

### MKT-TGT-01 — Finalize target and source-lifecycle contract

**Outcome:** One accepted contract for all three target kinds, source freshness, Listing revision behavior, supported buyer actions and Offering version transitions.

**Evidence:** This audit; Issue #446; Offering Composition contract; current Listing and Offering code.

**Work:** Add the Offering lifecycle effects and external snapshot provenance/expiry rules to the canonical Listing contract. Confirm Catalog descriptive-change behavior and public action eligibility.

**Non-goals:** No runtime code, schema, reviewer command or public activation.

**Acceptance:** Every target kind has an unambiguous owner, immutable binding, freshness rule, failure behavior and supported action matrix; all lifecycle events have deterministic Listing consequences.

**Dependency:** None beyond confirming current main and existing Issue #446 decisions.

### MKT-TGT-02 — Reconcile migration and branch ancestry

**Outcome:** One safe implementation base for the canonical Listing model.

**Work:** Recheck exact main and migration ledger; reconcile #450/#451 ancestry; preserve the migration-105 reservation in Issue #446; do not import buyer-principal migration 105 from paused #441/#451 or create competing migration 106 implementations.

**Acceptance:** One ordered migration plan; no duplicate migration number; fresh DB, DB-at-104, legacy marker recovery, restore and repeated initialization are specified and tested before merge.

**Dependency:** MKT-TGT-01 and current-main re-verification.

### MKT-TGT-03 — Build the typed Listing target-reference foundation

**Outcome:** One Marketplace-owned Listing/target model with real typed target bindings.

**Work:** Implement connected/external seller participant shapes, typed target references, Listing identity/revisions, idempotent seller draft/submission and audit using existing authority contracts.

**Non-goals:** No Catalog/Offering duplication; no public reviewer authority; no authentication-provider resumption.

**Acceptance:** All three target shapes are representable; invalid mixed references fail; tenant/participant ownership is enforced; immutable source references and Listing revisions survive restart/restore.

**Dependency:** MKT-TGT-01, MKT-TGT-02 and trusted seller actor context.

### MKT-TGT-04 — Implement the Offering-version target adapter

**Outcome:** Marketplace can validate and bind a Listing to one immutable published Offering version.

**Work:** Verify Offering owner, tenant/org, version status, Catalog freshness and source revision; prevent draft/superseded targets; enforce revalidation on new versions; suppress actions when suspended/retired.

**Acceptance:** No copied component graph; target remains pinned; source lifecycle transitions produce the defined Listing readiness/action behavior; all cross-tenant and stale-version cases pass.

**Dependency:** MKT-TGT-03 and MKT-TGT-01.

### MKT-TGT-05 — Implement the external-offer snapshot adapter

**Outcome:** Independent/external sellers can supply a governed offer snapshot without a fake Sellify tenant or Catalog record.

**Work:** Define source adapter contract, seller ownership mapping, provenance, revision, validity, withdrawal, public-safe projection and inquiry/Quote handoff eligibility.

**Acceptance:** Snapshot is immutable; new source revision is explicit; expired/withdrawn/unknown sources cannot be represented as current; private integration and seller data never leak.

**Dependency:** MKT-TGT-03; verified external seller participation and integration contracts.

### MKT-TGT-06 — Evolve the existing discovery provider

**Outcome:** One discovery entry point returns legacy or governed Listing projections according to explicit per-target takeover.

**Work:** Extend `commerce.marketplace` / `searchMarketplaceListings()`; apply target validation, public policy, deduplication, channel visibility and cache invalidation.

**Acceptance:** Legacy behavior remains before takeover; only eligible published Listing appears after takeover; missing rows/read failures/non-public states never fall back; availability remains unknown unless authoritatively assessed.

**Dependency:** MKT-TGT-03 through MKT-TGT-05 and Issue #446 takeover contract.

### MKT-TGT-07 — Establish trusted Marketplace review/publication authority

**Outcome:** Reviewer and publication decisions are made by a trusted, scoped platform authority.

**Hard gate:** This remains deferred. Authentication/OIDC and platform-authority work is paused under the current project boundary. Do not add spoofable actor IDs, static reviewer allowlists, tenant-role substitutes or reviewer commands as a workaround.

**Acceptance:** Separate authority is explicitly designed and authorized; reviewer scope, separation of duties, audit and revocation are tested before public governed publication is enabled.

### MKT-TGT-08 — Deliver source-connected Seller Center and buyer Marketplace journeys

**Outcome:** Sellers can prepare, preview and submit Listing revisions; buyers can discover and take only supported actions.

**Work:** Build separate purpose-designed experiences over shared Listing/Offering contracts. Use hybrid UI: stable shell, reactive controls, local-first drafts where appropriate, workflow state for submission/review, and server-authoritative final states.

**Acceptance:** Android-responsive, accessible, source-connected preview with isolated data; offline pending vs accepted states explicit; seller and buyer journeys recover safely from timeout, stale data and retries.

**Dependency:** MKT-TGT-03 through MKT-TGT-07 as applicable.

### MKT-TGT-09 — Enable Offering-aware and external commercial actions

**Outcome:** Buyers can configure an Offering or initiate a governed external seller handoff without bypassing Pricing, Commerce or operational domains.

**Work:** Connect Offering component selection to shared Pricing and Quote/Order snapshots; connect external proposals/inquiries to explicit Commerce Quote handoff; represent component-level operational progress.

**Acceptance:** No client-trusted totals; immutable accepted snapshots; idempotent handoff; explicit pending/unknown/rejected states; no false availability, payment or fulfillment success.

**Dependency:** MKT-TGT-04, MKT-TGT-05, MKT-TGT-08 and existing Commerce/operational contracts.

## 13. Readiness and gate assessment

| Gate | Result | Reason |
|---|---|---|
| Source evidence for Offering and legacy discovery | **Passed for this focused scope** | Current source and contracts were inspected at the recorded baseline. |
| Complete typed Listing target model | **Not passed** | Current main lacks the complete runtime; target contract exists in Issue #446. |
| External offer source lifecycle | **Not passed** | No complete current-main external-offer snapshot runtime established. |
| Trusted review/publication authority | **Deferred / blocked** | Platform authority and identity work remain separately gated. |
| Public Offering buyer journey | **Not passed** | Public Marketplace path does not yet configure/select Offerings end to end. |
| Mobile end-to-end preview | **Not verified** | No phone-accessible full-stack preview was exercised in this audit. |
| Implementation readiness (Gate C) | **Not passed** | Migration/branch ancestry, authority and complete buyer action contracts remain unresolved. |

The focused source audit is complete enough to establish the next bounded design and engineering tasks. It does not mean the wider Marketplace audit or implementation readiness gates are complete.

## 14. Explicit non-goals and stop conditions

Do not:
- Create a second Catalog, Offering, Pricing, Quote, Order, Payment, Inventory, Booking, Fulfillment or Logistics authority.
- Make every internally published Offering automatically public.
- Treat a Listing as proof of availability, feasibility, authorization, commitment or transaction acceptance.
- Fabricate Catalog records or Sellify tenants for external sellers.
- Merge #450/#451 unchanged or create competing migration 105/106 lineages.
- Resume paused OIDC/provider/session work.
- Add reviewer commands before trusted platform authority is authorized.
- Introduce a second Marketplace search engine or universal workflow/event platform.
- Build rental/subscription lifecycle logic into Listing or generic Offering records without the relevant domain contracts.
- Claim public Offering checkout, external direct purchase, mobile preview or production readiness without end-to-end evidence.

Stop implementation if target ownership, seller authority, source freshness, publication policy, migration lineage or buyer action semantics are unresolved.

## 15. Final disposition

| Area | Disposition |
|---|---|
| Current Catalog identity | KEEP |
| Current Offering Composition and immutable versions | KEEP |
| Existing shared Pricing, Quote, Commerce and Payment authorities | KEEP |
| Current legacy Catalog-flag discovery | KEEP temporarily as explicit compatibility behavior |
| Existing `commerce.marketplace` provider | REUSE and evolve |
| Marketplace Listing | BUILD as one Marketplace-owned publication capability |
| Typed Catalog target adapter | ADAPT existing Catalog target |
| Offering-version target adapter | BUILD over existing immutable Offering versions |
| External offer snapshot adapter | BUILD without fabricating Catalog/tenant identity |
| Marketplace review/publication authority | DEFER until separately authorized |
| Public Offering configuration and purchase journey | BUILD only after full commercial and operational contracts are verified |
| Rental/subscription/outcome-specific execution | REUSE relevant domain authorities; extend only where evidence requires |

**Governing conclusion:** Sellify should publish propositions without taking ownership away from the domains and participants that create them. One Listing capability, three typed source adapters, immutable publication evidence, explicit buyer-action eligibility and one shared discovery provider create the leverage needed for connected sellers, independent sellers, external partners and future channels—without duplicating commercial truth.

---

## Appendix A — Source hashes recorded during this audit

| Source | Blob SHA |
|---|---|
| `docs/SELLIFY_OFFERING_COMPOSITION_CONTRACT_v1.0.md` | `10bcbd75c6d7376a0a40484d7c7ad30fd42caddb` |
| `backend/lib/offerings-store.js` | `513899cf6ad286ec658b01f19f42ef08b5b98808` |
| `backend/lib/store-sqlite.js` | `d605e67c52c571b1a574c13c9a633c35fde16dfa` |
| `phase0/offering-composition-regression.mjs` | `68471f3acf62b2730d5b0704191e47744673c1ce` |
| `phase0/first-experience-service-catalog-contract-regression.mjs` | `074ff345de78215725848566a8179ce6b04dde89` |
| `docs/architecture/SELLIFY_COMMERCIAL_CORE_CURRENT_MAIN_WAVE0_EVIDENCE_AUDIT.md` | `8ab2c8996882f033eee4f1f1192ba8714ca62791` |

**Audit change classification:** Documentation only. No application code, database schema, migration, permission, authentication, workflow, test or production behavior was changed by this audit.
