# Sellify Offering Composition — Phase 3 Contract Specification

**Date:** 2026-12-09  
**Repository baseline:** `T-BOT-tech/sellify`  
**Baseline main SHA:** `aec22cebafbad8d1c05318b97accef115b2d1626`  
**Prerequisite evidence:** `docs/SELLIFY_COMMERCIAL_WAVE0_BATCH_A_AUDIT_2026-12-09.md`  
**Status:** Proposed contract for review; no schema or runtime implementation is implied by this document.

## 1. Purpose and boundary

An **Offering** is a reusable commercial proposition composed from one or more canonical Catalog Product and/or Service records. It describes what a merchant proposes to sell together and which component choices a buyer may make.

Offering Composition is not:
- a second Product/Service Catalog or a source of new product identities;
- a Pricing engine or a trusted client-supplied price;
- a Quote, Commerce Order, Purchase Order, Payment, settlement or invoice;
- an Inventory balance, reservation, Service Booking, Rental/Asset commitment, Logistics assignment or Fulfillment record;
- a universal workflow engine or a Pack activation mechanism.

The intended path is:

```text
Canonical Catalog items
        ↓ references
Offering Composition + validation
        ↓ selected components
Server-side Pricing evaluation
        ↓ evaluated result/provenance
Quote snapshot and terms
        ↓ explicit acceptance
Canonical Commerce Order (exactly once; separate Phase 5/6 bridge)
        ↓ domain-specific commands
Inventory / Service Booking / Fulfillment / Logistics / other owners
        ↓ independent evidence
Payment Core (separate financial lifecycle)
```

A single Offering may therefore produce multiple domain-specific requests. Each operational domain remains authoritative for its own authorization, feasibility, availability, commitment, allocation, scheduling, execution, cancellation and evidence.

## 2. Contract principles

1. **Reference, do not duplicate.** Each sellable component references a canonical Catalog item in the same organization/tenant. Offering does not copy or mint product/service identity.
2. **Composition is commercial.** Offering describes the proposition and permitted selection. It does not execute the component.
3. **Pricing evaluates; Commerce records.** Pricing resolves the selected configuration and authorized context. Quote/Order preserve the evaluated and accepted facts.
4. **Server authority.** Component eligibility, Catalog identity, selection validation, pricing and consequential state transitions are server-validated. Browser state is not proof.
5. **Historical stability.** Editing Catalog, Offering or Pricing later must not silently rewrite issued Quotes or accepted Orders.
6. **Operational independence.** Commercial acceptance is not stock reservation, appointment confirmation, asset allocation, delivery assignment or completion.
7. **Unknown is explicit.** Missing, stale, conflicting or unevaluable data must return a pending/unknown/rejected result, never implicit success.
8. **Configuration before new authority.** Reuse the existing SQLite store, Catalog, Pricing, Quote, Order and domain contracts. A separate deployable service/database is not justified by this specification.

## 3. Proposed conceptual model

### 3.1 Offering identity and revision

- `offering_id`: stable tenant/organization-scoped identity.
- `version`: positive immutable revision number.
- `name`, `description`, optional category/tags/media: presentation metadata.
- `status`: proposed controlled Offering lifecycle.
- `components`: ordered composition entries for this version.
- `created_by`, `updated_by`, timestamps and audit provenance.

**Recommended revision rule:** a published Offering version is immutable. Editing creates a new Draft revision. Publishing a new revision does not alter Quotes or Orders referencing an older version. A Quote snapshots the exact Offering version and resolved component facts it used.

This gives stable traceability without requiring a separate deployable service. Persistence should be added to the existing Sellify backend/SQLite boundary only after schema review confirms there is no suitable existing record to extend. The Wave 0 audit found no canonical persisted Offering Composition table/API/lifecycle; the existing `app/src/catalog/offering-templates.js` contains starter suggestions only.

### 3.2 Component reference

Each component should contain, at minimum:

- stable `component_key` unique within the Offering version;
- canonical `catalog_item_id` reference;
- component item type resolved from Catalog (`product` or `service`), never trusted from the client;
- display order and optional group key;
- selection semantics;
- quantity semantics;
- commercial price treatment;
- bounded dependency reference if a validated scenario requires one.

The Catalog item reference must be checked server-side against the current organization/tenant. A component must not embed a second copy of the Catalog record as its identity.

**Variant constraint:** Wave 0 did not find a first-class Catalog variant/SKU/barcode/serial/lot contract. Until the Catalog variant contract is implemented and validated, an Offering must reference an existing canonical sellable Catalog item only. Do not invent `variant_id`, SKU or barcode semantics in Offering as a workaround. A distinct Catalog item per independently sellable choice may be used only where that matches the current Catalog contract and migration-safe business behavior; it must not be misrepresented as a full variant model.

### 3.3 Bounded selection semantics

The first contract should support these explicit semantics:

| Selection mode | Meaning | Validation |
|---|---|---|
| `REQUIRED` | Component is always included. | Exactly one selection; component cannot be omitted. |
| `OPTIONAL` | Buyer may include or omit the component. | Zero or one selection unless quantity mode explicitly allows more. |
| `ALTERNATIVE` | Component is one candidate in a named choice group. | Group-level minimum/maximum selection is enforced; no candidate may be selected outside its group. |

A component may additionally declare:
- `FIXED` quantity: use the declared default quantity.
- `SELECTABLE` quantity: buyer may choose a quantity within explicit bounds and step, validated against the Catalog item's canonical unit and `quantity_precision`.

Alternative group cardinality is explicit (`min_select`, `max_select`); do not encode it in arbitrary client-side conditions.

**Conditional/dependent components:** permit only bounded, reference-based dependencies when a real pilot requires them (for example, installation requires the primary product). Do not add a general expression language, scripts, arbitrary boolean evaluator or hidden client rules. The dependency must reference another component key in the same Offering version and be validated on the server.

**Commercial-only descriptive components:** do not use them as a substitute for Catalog identity. If a pilot needs a non-sellable note/inclusion (for example, packaging or a policy statement), model it as explicit presentation metadata, not as a chargeable or operational component. A separate commercial-only component kind requires a documented use case and acceptance tests.

### 3.4 Quantity and unit semantics

- Component quantity must be positive and finite.
- Unit and precision inherit from the canonical Catalog item unless a separately validated conversion contract exists.
- Selectable quantity must satisfy Catalog `quantity_precision` (0–6) and explicit Offering min/max/step bounds.
- Do not round invalid quantity to a valid value or silently reset precision.
- Preserve the validated quantity, unit and precision in the Quote and Order snapshots.
- This contract must reconcile with the current mismatch: offline POS Order sync supports canonical Catalog fractional quantity precision, while current B2B Quote creation requires positive whole-number quantity.

### 3.5 Commercial price treatment

The Offering must not accept a trusted client total or hard-coded client unit price. It should express only how a selected component participates in the commercial proposition; the Pricing authority computes the money.

Proposed bounded treatment:
- `CHARGEABLE`: evaluate and include the component's price under the server Pricing contract.
- `INCLUDED`: component is included in the Offering's evaluated commercial amount under an explicit server-side pricing rule; the component remains visible in the breakdown and traceable.
- `DISPLAY_ONLY`: presentation information only; no charge and no operational request. Use only for a justified, explicitly modeled informational component.

If a required price cannot be evaluated, return an explicit `PRICE_PENDING` / `PRICE_UNKNOWN` result with reason codes. Do not publish a misleading total or create a trusted Quote total from browser arithmetic.

The Pricing evaluator must own precedence, currency, effective time, customer/contract context, quantity breaks, discounts, tax/fee responsibility and rounding. The Offering component does not override those rules.

## 4. Validation contract

Before an Offering version can be published or used to create a Quote, the backend validates:

1. Offering and every component are within the authenticated organization/tenant.
2. Every referenced Catalog item exists and is valid under the current Catalog contract.
3. The component item type is resolved from the canonical Catalog record.
4. Component keys are unique; group membership and cardinality are consistent.
5. Required/optional/alternative selection rules are satisfied.
6. Quantity is positive, within bounds and compatible with canonical unit/precision.
7. Any dependency references an existing component key and does not create an unsupported dependency cycle.
8. Pricing can be evaluated, or a clear pending/unknown result is returned.
9. The Offering revision used by the request is current and not stale/suspended/retired for new commercial use.
10. No validation step reserves stock, schedules a service, creates a booking, allocates an asset, assigns delivery or writes a Payment record.

Validation outcomes should be machine-readable and explainable, with stable reason codes such as:
- `OFFERING_NOT_FOUND`
- `OFFERING_VERSION_STALE`
- `OFFERING_NOT_PUBLISHED`
- `CATALOG_COMPONENT_NOT_FOUND`
- `CATALOG_COMPONENT_SCOPE_MISMATCH`
- `COMPONENT_SELECTION_INVALID`
- `ALTERNATIVE_GROUP_CARDINALITY_INVALID`
- `COMPONENT_QUANTITY_INVALID`
- `COMPONENT_UNIT_PRECISION_MISMATCH`
- `COMPONENT_DEPENDENCY_INVALID`
- `PRICING_PENDING`
- `PRICING_UNAVAILABLE`

The final reason-code set must align with Sellify's existing API error taxonomy before implementation.

## 5. Lifecycle and publication

Proposed lifecycle for review:
- `DRAFT`: editable; not available for new buyer transactions.
- `PUBLISHED`: version passed validation and may be used by authorized channels.
- `SUSPENDED`: unavailable for new Quotes/Orders; historical records remain readable.
- `RETIRED`: no new use; historical Quotes/Orders remain immutable and explainable.

These are proposed Offering states, not an instruction to reuse or overload `catalog_products.marketplace_listed`. Marketplace/channel visibility, Catalog existence, commercial eligibility, operational availability and Offering publication are distinct concepts.

Publishing must not:
- activate a Pack or grant permissions;
- create stock or adjust Inventory;
- imply that an item is available at a location;
- create a booking, resource commitment, rental, delivery or fulfillment assignment;
- create a Quote, Order, Payment or settlement.

If existing Catalog/publication conventions can represent part of this lifecycle without semantic collision, reuse them. Do not add a second status system without evidence.

## 6. Quote and Order traceability

For every selected component, the commercial snapshot should retain:
- Offering ID and immutable version;
- component key and selection/group semantics;
- canonical Catalog item ID and resolved item type;
- validated quantity, unit and precision;
- evaluated unit/line amount, currency and price treatment;
- Pricing rule/provenance and evaluation timestamp;
- relevant commercial terms and acceptance context.

Traceability path:

```text
Offering version + component key
    → Quote line / component snapshot
    → accepted Quote snapshot
    → canonical Commerce Order line
    → domain-specific request/commitment reference
    → execution/evidence reference
```

Do not duplicate the domain record in Commerce. Store references and status projections only where needed; the domain remains the authority.

The future Quote → Order bridge must be a distinct, transactional, idempotent and audited operation. It must not be implemented as a side effect of B2B Purchase Order creation. A Purchase Order remains a separate document with its own approval lifecycle.

## 7. Authorization, tenancy, concurrency and audit

- All create/edit/publish/suspend/retire and Quote/Order operations must use the central authorization service and organization/location scope rules.
- The backend must derive organization, item type, component identity and prices; client fields are untrusted.
- Use optimistic version checks for concurrent edits/publication.
- Use command idempotency for consequential transitions and acceptance.
- Audit who created/changed/published/suspended/retired each revision and the reason for consequential decisions.
- Cross-tenant Catalog references must fail closed.
- Unknown outcomes must be recoverable by querying canonical Offering/Quote/Order state; do not blindly repeat consequential operations.

Permission names in this specification are conceptual only. The actual permissions must be mapped to the existing authorization vocabulary and tested; do not add a parallel role system.

## 8. User journeys and first validation scenarios

### Merchant journey

1. Select existing canonical Product and Service Catalog records.
2. Create an Offering Draft.
3. Define required, optional and alternative components and bounded quantities.
4. Preview the composed proposition and explain the role of each component.
5. Validate Catalog references, component rules and Pricing result.
6. Publish a new immutable version.
7. Revise by creating a new version; never rewrite Quotes/Orders already referencing an earlier version.

### Buyer journey

1. Discover a published Offering through an authorized channel.
2. Select permitted options and quantities.
3. See the exact selected components, units, price breakdown and applicable terms.
4. Request or accept a Quote through the canonical Commerce workflow.
5. Track commercial, payment and component-specific operational states separately.

### Scenario A — physical-product retail

One physical product proposition with explicit unit/quantity semantics and a product choice that requires the Catalog variant decision to be completed. Verify product/variant identity, price evaluation, accepted commercial snapshot, Inventory handoff and Fulfillment. Until a first-class variant contract exists, do not claim variant support merely because a free-form JSON property can be stored.

### Scenario B — hybrid product plus service

A physical product with an optional installation/repair service. The product and service are separate Catalog records. Offering composes them; Pricing evaluates the selected set; Quote/Order preserve component references; Inventory owns stock; Service Booking owns the service appointment and execution. Order acceptance must not imply either stock reservation or booking confirmation.

These two materially different scenarios are the initial composition validation gate. Restaurant meal composition, rental with operator/delivery, hospitality and wholesale assortments remain supported future business scenarios, not reasons to over-generalize the first schema.

## 9. Acceptance invariants and tests

A Phase 3 implementation is acceptable only when tests demonstrate:

### Positive
- product-only, service-only and mixed product/service Offering composition;
- required, optional, alternative and quantity-controlled component selection;
- canonical Catalog unit/precision inheritance;
- deterministic component ordering and price breakdown;
- immutable published revision and new-revision edit flow;
- exact traceability into Quote and later Order snapshots.

### Negative and security
- missing, deleted, stale or cross-tenant Catalog component is rejected;
- invalid item type, unit, precision, quantity, group cardinality or dependency is rejected;
- inactive/suspended/retired Offering cannot create a new Quote;
- client-supplied component type, unit, price, total or authorization claim cannot override server truth;
- unauthorized users cannot edit/publish or create Quotes;
- stale version and concurrent publish/edit conflicts are explicit.

### Commercial and historical
- Catalog/Pricing changes after Quote creation do not rewrite Quote facts;
- Offering revision changes do not rewrite existing Quotes/Orders;
- price unknown/pending is visible and cannot be represented as a verified total;
- customer-specific Pricing and POS/Quote channels use the same server evaluation contract once Phase 4 is implemented;
- currency and minor-unit rounding are consistent.

### Operational boundaries
- publishing/validating an Offering creates no stock movement, reservation, booking, asset allocation, delivery assignment, fulfillment completion or Payment;
- accepted Quote/Order does not mark any operational component complete;
- domain requests are created only through authorized commands to their owning domains;
- retries and unknown outcomes do not create duplicate Quote, Order or operational records.

### Recovery and compatibility
- existing Product/Service Catalog items and legacy Orders remain readable;
- migration is additive and restart-safe if persistence is introduced;
- rollback/recovery does not delete or rewrite accepted commercial history;
- offline cache is read-only guidance unless an existing authorized offline command contract explicitly supports the action.

## 10. Implementation decision gates

Before adding persistence:
1. Inspect current `main`, migrations, Catalog contracts and all consumers again.
2. Confirm no existing record can safely represent a versioned composition.
3. If a new record is necessary, keep it in the existing backend/SQLite deployment and tenant/org boundary. No separate microservice/database is proposed.
4. Choose the smallest normalized representation that supports the validated component semantics and historical references.
5. Specify migration, backfill (if any), compatibility, rollback and audit behavior.
6. Implement one connected vertical slice through Catalog reference validation, Offering API, authorization, Pricing evaluation, Quote snapshot and UI/API tests before broadening the schema.

**Exit gate:** the selected physical-product and hybrid product/service scenarios can be represented without duplicating Catalog identities, bypassing server Pricing, rewriting historical commercial facts or taking ownership of operational lifecycles.
