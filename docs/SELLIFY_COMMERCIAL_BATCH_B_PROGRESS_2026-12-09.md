# Sellify Commercial Architecture — Batch B Progress Record

**Date:** 2026-12-09  
**Current main SHA:** `605103795aa51ef893ac557d17062e8786b0c9c6`  
**Strategic baseline:** Sellify Capability Leverage & Implementation Blueprint v1.1; Sellify Commercial Architecture Refinement & Implementation Plan v1.1.  
**Historical Wave 0 audit:** `docs/SELLIFY_COMMERCIAL_WAVE0_BATCH_A_AUDIT_2026-12-09.md`, tied to main SHA `fcb174c1261ede18e2ce80ffe61825d8387ad208`. That audit remains a historical evidence record, not a claim about the newer main commit.

## 1. Executive status

Batch A established the source-backed Catalog → Pricing → Quote → Order → Payment and operational authority map. Batch B is now underway.

PR #348 added the first persisted Offering Composition foundation. PR #349 added its merchant management UI in the core Catalog tab. Both are merged; their PR CI checks passed.

**This is not completion of Batch B or of the full Offer-to-Transaction journey.** The current work covers Offering draft composition and lifecycle management. Pricing evaluation, Offer-to-Quote, accepted commercial snapshots, Quote acceptance → canonical Commerce Order, and component-level operational traceability remain to be completed.

The overall commerce scope is preserved. Work is being sequenced to reuse canonical authorities and avoid parallel Catalog, Pricing, Commerce, Payment or operational engines.

## 2. Current evidence classification

| Capability / requirement | Current status | Evidence and remaining qualification |
|---|---|---|
| Canonical Product/Service Catalog identity and basic descriptors | Implemented and validated within current contract | Wave 0 source audit and Catalog HTTP/frontend regressions. Variants/SKU/GTIN/barcode/serial/lot are not established canonical Catalog contracts. |
| Persisted Offering Composition | Implemented; validation incomplete | Migration 86, tenant-scoped Offering tables, API, versioning, Catalog freshness, structural validation, idempotency and audit. Commercial eligibility, Pricing completeness, descriptive-only components and operational prerequisites are not yet covered. |
| Merchant Offering management UI | Implemented and validated for the management slice | Catalog-tab builder supports Catalog Product/Service components, required/optional/alternative selection, fixed/selectable quantities, dependencies, price-treatment metadata and lifecycle actions. It is not a buyer selection or checkout UI. |
| Pricing for canonical customer/product rules | Implemented and validated within current contract | `customer_pricing_rules` and server-side Quote evaluator. Current Quote evaluator uses a single active customer/product rule or Catalog fallback; it does not yet evaluate Offering components, quantity tiers, taxes/fees or all required contexts. |
| POS B2B tier and volume pricing | Partially implemented; canonical linkage missing | Browser-side `app/src/b2b/pricing.js` applies local customer-tier discount then volume discount using integer minor-unit arithmetic. `b2bAccounts` remain local records without `customer_id`; POS orders send `b2b_account_id` and local tier metadata, not a canonical customer binding. `saveQueuedOrders` flags this local-only context for authorized review. `customer-pricing.js` correctly uses canonical business customers, but those rules are a separate fixed customer/product price path. A server evaluator and explicit local-account → canonical-customer link are required; do not delete or narrow tier/volume behavior. |
| B2B Quote lifecycle and accepted Quote snapshot | Implemented and validated within current contract | Existing server Quote lifecycle, audit, expiry and concurrency tests. Current Quote UI is one Product/whole quantity and Quote lines lack Offering/component traceability. |
| Accepted Quote → canonical Commerce Order | Missing | Existing accepted Quote → B2B Purchase Order is not the sell-side Commerce Order bridge. |
| Accepted commercial facts and component-level snapshots | Partially implemented | Existing Quote line snapshots exist; Offering component references, complete evaluated pricing provenance and immutable Order integration are still missing. |
| Payment and Settlement boundary | Implemented and validated for tested flows | Payment Core remains separate; no Offering code writes Payment or Settlement state. |
| Inventory, Service Booking, Fulfillment and Logistics ownership | Implemented and validated for tested flows | Offering operations do not create operational commitments; handoffs from accepted Commerce Orders remain future integration work. |
| Component-level traceability and partial fulfillment | Missing for Offering integration | Must connect Offering component → Quote line → Order line → domain request/commitment → execution/evidence without duplicating domain records. |

## 3. Implemented Offering foundation

### Persistence and API

- Tenant-scoped Offerings and immutable version records.
- Catalog-referenced Product/Service components.
- Required, optional and alternative selection semantics.
- Fixed and selectable quantities using Catalog-owned precision and scaled integer units.
- Alternative-group cardinality and bounded component dependencies.
- Chargeable, included and display-only treatment metadata.
- Catalog identity/type/unit/precision snapshots and stale-version checks.
- Draft editing, revision creation, publication, suspension and retirement.
- Optimistic version checks, tenant-scoped idempotency, audit and server-side authorization.

### Merchant UI

- Offering management is available in the core Catalog tab, not only the wholesale Accounts area.
- The UI creates and edits drafts and exposes publish/revision/suspend/retire actions.
- Catalog unit and quantity precision remain Catalog-owned.
- Shared exact quantity arithmetic is implemented in `backend/lib/quantity.js` and reused by POS order validation and Offering Composition. POS order JSON now preserves scaled `quantity_units`; line totals use BigInt minor-unit rounding. Fractional Quote lines remain outstanding.
- The UI does not calculate prices or claim stock, booking, delivery, asset or workforce commitment.

### Forbidden side effects

Offering lifecycle operations do not create Inventory movements, Service Bookings, Fulfillment/Logistics assignments, Commerce Orders, Payments or Settlements. Regression coverage checks the Inventory/Booking/Payment boundary.

## 4. Required next work — remaining Batch B

### B1. Finalize the Offering contract

Resolve and document:
- whether descriptive-only commercial components are required for the first supported release;
- whether an `UNDER_REVIEW` lifecycle state and approval authority are needed;
- how component-specific operational prerequisites are represented without taking operational ownership;
- how component identity and references propagate into Quote and Order lines;
- how stale/unknown price and eligibility states are represented.

### B2. Reconcile Catalog, Pricing and Quote semantics

- Preserve the existing canonical Catalog Product/Service distinction.
- Align Quote quantity/unit/precision behavior with the existing Catalog and fractional POS order-line contract.
- Do not invent a variant, SKU, barcode, serial, batch or packaging authority without evidence and a compatible migration plan.
- Inventory all price callers and define precedence for Catalog base price, canonical customer rule, local B2B account/tier, volume behavior and future contract/promotion/tax/fee sources.
- Build one reusable server-side evaluator and migrate callers without discarding existing B2B commercial behavior.
- Return explicit unknown/price-pending outcomes where the context cannot be evaluated.

### B3. Offer-to-Quote and accepted commercial snapshots

- Extend Quote creation to accept an Offering version and validated component selections.
- Resolve prices server-side for each component and the aggregate proposition.
- Snapshot Offering/version/component references, quantities/units, evaluated prices, discounts, taxes/charges where supported, currency, terms and pricing provenance.
- Preserve existing Quote lifecycle, expiry, concurrency, authorization and audit.
- Ensure later Catalog/Pricing changes do not rewrite an issued or accepted Quote.

### B4. Quote acceptance → canonical Commerce Order

- Design the missing sell-side Order bridge; do not conflate it with B2B Purchase Order creation/approval.
- Make acceptance and Order creation transactional, idempotent, audited and recoverable.
- Preserve customer linkage, quote/line references, Offering/component traceability and accepted commercial facts.
- Keep Payment separate from pricing and Order ownership.

## 5. Following Batch B — Batch C operational integration

After the commercial snapshot and canonical Order bridge are validated:
- create domain-specific requests only where required by the accepted Order components;
- preserve each domain's feasibility, authorization, commitment and execution transitions;
- reference existing Inventory, Service Booking, Logistics, Fulfillment, Rental/Asset and Workforce records;
- represent pending, rejected, partial, substituted, cancelled and completed component outcomes without a false global completion state;
- prove idempotent retries, partial failures, recovery and audit.

## 6. Merge and completion gates

A PR may be merged as a bounded, independently useful slice only when its relevant API, backend, database, authorization, UI/UX, integration contract and tests are ready. A merged slice must not be described as completion of the whole capability.

The complete Offering-to-Transaction journey is not certified until:
1. Offering contract and supported semantics are documented.
2. Pricing evaluation is server-authoritative across the relevant channels.
3. Offering-aware Quote creation and immutable commercial snapshots pass.
4. Quote acceptance creates the canonical Commerce Order safely.
5. Component traceability and operational handoffs preserve domain ownership.
6. Partial/unknown/failure states, tenant scope, idempotency, concurrency, audit and recovery are tested end to end.
7. Current-main CI and relevant runtime/business journey evidence pass.

## 7. Evidence references

- Historical Batch A audit: `docs/SELLIFY_COMMERCIAL_WAVE0_BATCH_A_AUDIT_2026-12-09.md` (main SHA `fcb174c1261ede18e2ce80ffe61825d8387ad208`).
- Offering contract: `docs/SELLIFY_OFFERING_COMPOSITION_CONTRACT_v1.0.md`.
- Offering persistence/API: `backend/lib/offerings-store.js`, `backend/lib/store-sqlite.js` migration 86, `backend/server.js`, `backend/lib/authorization.js`.
- Merchant UI: `app/src/catalog/offerings.js`, `app/src/ui/tabs.js`, `app/src/auth/permissions.js`, `app/index.html`.
- API regression: `phase0/offering-composition-regression.mjs`.
- UI contract regression: `phase0/offering-composition-ui-regression.mjs`.
- PR #348 and PR #349 were merged after all their PR CI checks passed. Post-merge checks for current main SHA must be read from the live Actions status before claiming final certification.

**Guiding rule:** Build once, compose intelligently, operate specifically, evolve continuously. Do not narrow the agreed commerce portfolio because a neighboring capability is incomplete; close the verified dependency or build the missing bounded capability while preserving canonical ownership.
