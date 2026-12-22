# Marketplace Listing and Seller Participation Contract

**Status:** Proposed target-state contract; source-backed constraints and explicit open decisions.  
**Repository baseline:** `a50af24f057047a0fdc3a9e5e507fd708d39b7da`  
**Related work:** PR #440 — Public Marketplace Offering publication boundary.  
**Change class:** Documentation only. No runtime behavior, schema, migration, workflow, or production configuration changed.

## 1. Purpose and strategic boundary

Sellify Marketplace is an open, hybrid commerce and sourcing network powered by Sellify Commerce OS. It supports public discovery, direct purchase, B2B sourcing, and negotiated commerce. It is a distinct public product experience connected to shared canonical backend authorities—not a duplicate Catalog, Order database, or payment authority.

The target seller audience includes both Sellify-connected businesses and independent external sellers. Participation must not require an independent seller to migrate its business into a Sellify Workspace. A seller may participate through:
- a Sellify organization workspace;
- a focused Seller Center / Portal; or
- a governed API integration.

The target transaction models include direct purchase and RFQ/negotiation. Both converge on Commerce, but they are not the same workflow.

This contract is target-state architecture, not a claim that all described capabilities are implemented. The current repository evidence and strategic target are kept separate below.

## 2. Canonical concepts and ownership

| Concept | Meaning | Canonical responsibility |
|---|---|---|
| Seller participation | Governed relationship between a seller identity/business and the Marketplace | Marketplace |
| Seller business identity | Legal/business identity and its verified relationship to a connected organization, if any | Identity/Organizations plus governed Marketplace mapping |
| Product / Service | Canonical definition of what is offered | Catalog when connected; governed external mapping for independent sellers |
| Variant / configuration | Selectable form or version | Catalog contract or governed external mapping |
| Offer | Seller's commercial proposal: price, terms, quantity, service scope, validity and applicable conditions | Pricing and commercial contracts in seller/Marketplace context |
| Listing | Marketplace-owned publication and presentation of an eligible target in a channel/market | Marketplace |
| Availability | Operational ability, capacity or stock to supply | Inventory, Booking, capacity or relevant operational domain |
| RFQ | Buyer sourcing request | Commerce / sourcing capability, coordinated by Marketplace |
| Quote / proposal | Time-bounded commercial proposal and terms | Commerce |
| Order | Accepted commercial transaction facts | Commerce |
| Payment / settlement | Financial lifecycle and evidence | Payment Core / settlement authority |
| Fulfillment / delivery | Execution and delivery commitments | Fulfillment / Logistics and relevant service domains |

A Listing is not a Product, Offer, Quote, Order, inventory balance, booking, or fulfillment commitment. Marketplace may coordinate and project their states but must not become their competing authority.

## 3. Seller participation model

### 3.1 Seller participation is independent of workspace membership

A seller participation record represents the seller's governed relationship with the Marketplace. For a connected seller, it links to a canonical Sellify organization using a verified, explicit mapping. For an independent seller, it references a Marketplace-managed external seller identity/business profile and its verification evidence.

Email equality is not sufficient to link an external seller to a Sellify organization. Linking requires an explicit verified operation, authorization, audit trail and conflict handling.

A seller can have multiple authorized users and access paths. User identity, seller business identity, organization membership and Marketplace participation must remain distinct.

### 3.2 Minimum logical participation attributes

The following are contract-level attributes, not a prescribed table design:
- stable Marketplace seller-participation ID;
- seller identity kind: connected organization or external seller;
- canonical organization reference when connected, otherwise governed external identity reference;
- legal/business profile and jurisdiction;
- participation status and lifecycle history;
- verification tier, evidence references, reviewer and decision history;
- permitted categories, regions, channels and seller capabilities;
- policy/terms acceptance versions and timestamps;
- fee/commission and settlement profile references where applicable;
- risk, moderation, suspension and appeal state;
- authorized principals and scoped API/service identities;
- audit timestamps, actor, reason and correlation identifiers.

Do not duplicate the canonical organization or user identity record. External seller profile and mapping are governed Marketplace records; connected seller identity remains anchored in Identity/Organizations.

### 3.3 Participation lifecycle

A proposed lifecycle is:
1. **DRAFT** — onboarding started; not eligible for public listing.
2. **SUBMITTED** — seller has submitted required profile and evidence.
3. **UNDER_REVIEW** — verification or policy review is in progress.
4. **APPROVED** — eligible for the approved scope, subject to listing and category rules.
5. **RESTRICTED** — limited categories, regions, channels or capabilities.
6. **SUSPENDED** — participation temporarily disabled; publication and new commitments are blocked according to policy.
7. **WITHDRAWN** — seller has ended participation; historical records remain.
8. **REJECTED** — application declined; appeal/reapplication policy applies.

This is a proposed Marketplace participation lifecycle, not a mandate to reuse or replace any existing status enum without source verification. State transitions require authorized actors, reasons, evidence where applicable, audit and concurrency protection.

Suspension/withdrawal must not erase historical Quotes, Orders, payments, disputes or fulfillment records. Existing commitments follow their owning domain and applicable policy; new listing publication and new commercial acceptance are gated separately. The exact treatment of open RFQs, accepted Quotes and in-flight Orders is a policy decision that must be explicit.

## 4. Marketplace Listing contract

### 4.1 Target-polymorphic reference

One Marketplace Listing boundary must support at least these target kinds:

| Target kind | Source | Required reference |
|---|---|---|
| CONNECTED_CATALOG_ITEM | Sellify-connected Product or Service | Canonical tenant/org-scoped Catalog ID |
| VERSIONED_OFFERING | Sellify Offering Composition | Offering ID plus immutable published version ID |
| EXTERNAL_SELLER_OFFER | Independent seller's governed external submission | Seller participation ID plus stable external offer reference/version |

These are adapters into one Marketplace publication and discovery boundary, not separate commerce engines. External seller submissions must preserve source provenance and mapping; they must not fabricate a Sellify Catalog identity. A later verified seller adoption may establish a mapping without rewriting historical commercial snapshots.

A target reference must include enough scope to prevent cross-tenant resolution or ID collision. Every read and command must resolve the seller participation and target under server-side authorization.

### 4.2 Listing record responsibilities

The logical Listing record should support:
- stable Listing ID;
- seller participation ID;
- target kind and scoped target reference;
- channel/market scope and category/taxonomy;
- publication state and lifecycle history;
- public-safe title, description, media and attributes/projection;
- offer/terms reference or immutable commercial snapshot pointer;
- version policy and pinned target version where versioned;
- moderation, policy and verification references;
- effective dates and withdrawal/suspension reason;
- public visibility and eligibility result;
- audit actor, timestamps, idempotency and optimistic version;
- source provenance and reconciliation metadata.

Do not copy the full Catalog, Offering, seller identity, pricing or operational record into Marketplace as a second authority. A read projection may denormalize public-safe fields for search/performance, provided it is rebuildable and carries source version/provenance.

### 4.3 Listing lifecycle

Proposed Marketplace-owned lifecycle:
- **DRAFT** — seller is preparing a listing; not publicly discoverable.
- **SUBMITTED** — submitted for required checks/moderation.
- **IN_REVIEW** — moderation or policy review underway.
- **PUBLISHED** — visible in the specified channel/market, subject to current eligibility.
- **PAUSED** — temporarily hidden or non-purchasable by seller or policy.
- **REJECTED** — publication denied with reason and appeal path.
- **WITHDRAWN** — seller/operator removed publication.
- **EXPIRED** — publication window ended.

Publication state is distinct from target lifecycle. An Offering may be internally PUBLISHED while its Marketplace Listing is DRAFT or absent. A Catalog item may be active while not listed. A Listing may be PUBLISHED while availability is unknown or unavailable. These states must not be collapsed.

Transitions must be seller-scoped and permission-gated; moderation overrides must be auditable. Idempotent commands and optimistic concurrency prevent duplicate or stale publication actions.

### 4.4 Eligibility is evaluated, not assumed

Before publication and again before consequential purchase/quote actions, the server evaluates:
- seller participation status and permitted scope;
- target existence, ownership/mapping and lifecycle;
- target version freshness and component validity;
- category, geography, channel and policy eligibility;
- required seller verification/licensing evidence;
- required price/terms readiness;
- required service or operational capability declarations;
- content moderation and restricted-category rules.

The validator does not reserve inventory, allocate capacity, schedule service, initiate payment or create a commercial commitment. Unknown or stale prerequisites return explicit pending/unknown/ineligible outcomes, not success.

## 5. Versioning and lifecycle propagation

For a VERSIONED_OFFERING, the Listing must pin a specific immutable published Offering version or use an explicitly approved current-version policy. The default safe behavior is version pinning. A new Offering version does not silently rewrite a published Listing's commercial meaning.

For connected Catalog and external offers, the contract must define which changes invalidate publication, require review, or update a public projection. At minimum, identity changes, material price/terms changes, unit/quantity semantics, service scope, safety/compliance attributes and seller mapping changes need explicit policy.

On target suspension, retirement, deletion, loss of seller authorization, component invalidation or external mapping failure:
- prevent new purchases/quote acceptances when eligibility is no longer valid;
- withdraw or pause affected publication according to policy;
- invalidate stale caches/projections;
- retain historical snapshots and audit;
- never rewrite accepted Quote/Order facts.

A Listing projection must expose freshness and availability assessment separately. Search indexing or cache freshness is not proof of operational availability.

## 6. Direct purchase and RFQ boundaries

### 6.1 Direct purchase

Direct purchase flow:
1. Buyer discovers a published Listing and reviews seller, target, price/terms and availability signals.
2. Buyer selects any supported configuration; local cart state is provisional.
3. Server re-resolves seller participation, Listing, target version, buyer authority, price, terms, policy and operational constraints.
4. Buyer submits an idempotent command with correlation and causation identifiers.
5. Commerce records accepted seller-specific Order facts and immutable commercial snapshots only when acceptance succeeds.
6. Payment Core and operational domains progress independently.
7. Buyer receives truthful confirmed, pending, rejected or unknown status; retries reconcile rather than duplicate.

A Listing publication or cart addition is never an accepted Order. A successful Order creation is not payment success or fulfillment completion.

Multi-seller buyer baskets may have one buyer-facing group, but seller-specific Orders, currencies, commitments, payment allocations, fees, settlement, returns and disputes remain explicit. Do not flatten seller commitments into one ambiguous Order.

### 6.2 RFQ and negotiated sourcing

RFQ is not a direct checkout with a different button. Buyer requests should capture structured requirements such as specification, quantity, location, delivery window, schedule and terms. Marketplace may discover/invite eligible sellers and coordinate responses.

Seller proposals/Quotes are time-bounded commercial facts owned by Commerce. Buyers may compare and negotiate revisions with history. Acceptance is authorized and concurrency-safe, and accepted Quote conversion uses the canonical Quote→Order path. Listing publication alone is not a Quote; a supplier capacity declaration is not a confirmed commitment.

Marketplace must not introduce a second Quote or Order lifecycle for independent sellers. Where external sellers cannot yet operate directly in Commerce, a governed adapter must map proposal and acceptance into canonical Commerce contracts, or explicitly keep the journey non-committal until that adapter exists.

## 7. Pricing, availability and operational boundaries

- Use the shared Pricing evaluator and commercial terms contracts where applicable. Do not create a Marketplace-only pricing engine.
- The evaluation context must identify buyer/principal, seller, channel, target/version, selected configuration, quantities, currency, effective time and applicable terms.
- Fixed-bundle, component-sum, included, chargeable and display-only Offering semantics must be preserved.
- Browser totals are previews only; server results and provenance govern acceptance.
- Taxes, fees, duties, promotions, subsidies, marketplace commission and seller settlement require explicit policy/authority; do not imply they are covered by a basic subtotal.
- Availability is owned by Inventory, Booking, capacity or other operational domains. Marketplace may display an assessment with source and freshness but cannot infer availability from publication.
- Do not reserve stock or capacity on discovery or cart addition. Acceptance and reservation/commitment timing must be defined by the relevant domain contracts and tested transactionally.
- Payment Core owns payment evidence, provider lifecycle, refunds and reconciliation. Marketplace allocations/settlement projections coordinate but do not replace it.
- Fulfillment and Logistics own their execution and delivery commitments. Service components route to Booking/Service Operations.

## 8. Buyer identity and access

Public browsing can be anonymous. The buyer principal required to create accepted commitments must be established or bound server-side. A client-supplied buyer ID is not proof of identity.

The contract must distinguish:
- anonymous visitor/session;
- registered individual buyer;
- buyer acting for a business organization;
- authorized procurement principal;
- external API/partner principal.

Buyer organization context, purchasing authority, approvals and credit/contract terms must be enforced server-side. Guest checkout, where permitted, needs a server-issued stable guest principal and a defined contact/verification and recovery policy. The policy must not let an untrusted client choose another buyer identity.

Seller users and API clients receive least-privilege scopes tied to a specific seller participation, channel and permitted operations. Connected seller organization permissions remain governed by Identity/Organizations; Marketplace participation adds Marketplace-specific eligibility, not a parallel organization membership system.

## 9. Seller experiences and API boundary

### Connected seller
The Business Workspace can manage Catalog, Offerings, Pricing and business operations. Marketplace-specific participation, Listing publication, moderation feedback and Marketplace performance should be exposed through a focused seller capability area. Do not assume existing Telegram channel configuration is the Seller Center or per-target Marketplace Listing authority.

### Independent seller
The Seller Center / Portal provides onboarding, business profile, verification, listings/offers, RFQ/proposals, Orders, fulfillment updates, fees/settlement visibility and support. It should not require the full Sellify Business Workspace and should not silently become a general ERP.

### Governed API
An external seller may use a versioned API with scoped service identity, idempotency, audit, rate limits, policy checks, stable error semantics and event/reconciliation support. API participation must use the same domain contracts and lifecycle rules as portal actions. Provider-specific identity/verification adapters must not become canonical seller authority.

## 10. Trust, moderation and legal-policy boundaries

Marketplace responsibilities include seller onboarding/participation, listing review/publication/suspension/withdrawal, discovery taxonomy and ranking policy, buyer/seller interactions, sourcing participation, moderation, trust, disputes/appeals orchestration and fee/commission policy.

Open commercial/legal decisions must remain explicit by geography and category:
- seller-of-record and contracting party;
- payment collection, invoicing, tax, refund, chargeback and settlement responsibility;
- seller verification and licensing requirements;
- permitted, restricted and prohibited categories;
- delivery, quality, warranty, return and dispute obligations;
- B2B procurement approval and negotiated-term policy.

Do not mark legal/compliance readiness based solely on a technical verification tier. Evidence, jurisdiction and category policy must be validated before activation.

## 11. Compatibility and migration from current implementation

Current source evidence recorded in PR #440 establishes:
- public search currently selects connected tenant Catalog rows using `catalog_products.marketplace_listed = 1`;
- the seller Catalog editor exposes a “List on Marketplace” checkbox backed by that boolean;
- returned availability is explicitly UNASSESSED in the inspected path;
- the current checkout accepts Catalog item lines, creates buyer-group and seller-specific order records, and embeds seller item snapshots in `orders.order_json`;
- generic seller-channel vocabulary exists, but the inspected server handler currently builds channel settings from Telegram configuration only;
- current Marketplace checkout resolves Catalog base price; a Marketplace profile in the shared Pricing evaluator was not established by the inspected path.

Therefore:
1. Preserve existing `marketplace_listed` behavior during transition; do not break current connected seller listings.
2. Introduce/adapt a Listing boundary behind a compatibility adapter that interprets the legacy flag as the existing connected-Catalog publication source.
3. Backfill or lazily materialize Listing records only after duplicate/idempotency and ownership rules are defined.
4. Compare legacy search and new Listing projection results before switching reads.
5. Keep rollback to the legacy read path until parity, authorization and performance are proven.
6. Do not add an Offering boolean or duplicate marketplace order-item table as shortcuts.
7. Do not force independent sellers into tenant Catalog records; use governed external target references.
8. Do not change accepted historical Order snapshots during migration.

No migration is proposed or authorized by this document.

## 12. Acceptance and conformance matrix

| Scenario | Required result |
|---|---|
| Internally PUBLISHED Offering with no Marketplace Listing | Not publicly discoverable or purchasable |
| Connected Catalog item with legacy flag true | Existing behavior remains available through compatibility path |
| Connected Catalog item with flag false | Not publicly discoverable |
| Independent seller not approved | Cannot publish or accept new commitments |
| Seller restricted to a category/region | Publication outside scope rejected |
| Seller suspended | New publication/acceptance blocked; history retained |
| Listing withdrawn/expired/paused | Hidden or non-purchasable per policy; stale cache invalidated |
| Offering version superseded | Pinned Listing behavior is deterministic; no silent version switch |
| Catalog component stale/inactive | Publication/checkout eligibility fails or enters explicit review state |
| Availability unknown | UI says unknown/unassessed; no stock/capacity claim |
| Price changed after display | Server re-evaluates; buyer sees changed result before acceptance |
| Buyer tampers with seller or buyer ID | Server rejects or resolves authoritative principal |
| External seller maps to Sellify later | Explicit verified link; historical external references remain traceable |
| RFQ proposal accepted | Canonical Commerce Quote/Order lifecycle; no parallel order authority |
| Multi-seller checkout partially fails | Seller-specific outcomes and recovery are explicit; no false all-success |
| Duplicate command replay | Same intent returns stable result; conflicting reuse rejects |
| Seller user crosses seller scope | Server authorization denies access |
| Listing projection/cache stale | Canonical eligibility wins; stale projection cannot authorize checkout |

## 13. Delivery sequence and evidence gates

**Gate A — source verification:** complete cross-repository path tracing for seller participation, Listing/publication, external seller mapping, search projection, Commerce Quote/Order, identity and API contracts. Record exact files, symbols, routes, schemas, permissions, tests and runtime evidence. Distinguish implemented/validated, implemented/validation incomplete, partial, contract/schema only, integration-dependent, restricted, missing, duplicate/conflicting and not applicable.

**Gate B — contract agreement:** finalize seller identity/linking, participation lifecycle, Listing target reference, channel scope, versioning, moderation, policy and public projection. Resolve open commercial/legal decisions that block the selected pilot.

**Gate C — compatibility and publication:** implement or adapt Listing persistence and seller publication journeys with a compatibility path for `marketplace_listed`. Add positive and negative tests before moving public search.

**Gate D — buyer journeys:** deliver public Listing detail, seller trust, availability signals, direct purchase and RFQ/negotiation journeys with correct identity and pricing boundaries.

**Gate E — canonical handoffs:** certify Quote→Order, Payment Core, Inventory/Booking, Fulfillment/Logistics, multi-seller coordination, retries and unknown-outcome recovery.

**Gate F — controlled pilot:** select a bounded category/geography/seller cohort; measure supply, demand, liquidity, trust, operations, economics and adoption. Do not infer readiness from UI completion alone.

## 14. Explicit non-goals for this contract increment

- No AI/agent runtime or autonomous seller/buyer decisions.
- No new universal workflow engine.
- No duplicate Catalog, Pricing, Quote, Order, Payment, Inventory, Booking or Fulfillment authority.
- No forced Sellify Workspace adoption for independent sellers.
- No assumption that every internal Offering is public.
- No assumption that listing publication means availability or commitment.
- No speculative legal, payment-provider, tax or settlement readiness claims.
- No runtime implementation, migration or production rollout in this documentation-only change.
