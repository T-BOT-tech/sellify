# Sellify Commercial Architecture — Post-Phase 22 Evidence Update

**Date:** 2026-12-09  
**Repository:** `T-BOT-tech/sellify`  
**Verified main SHA:** `605103795aa51ef893ac557d17062e8786b0c9c6`  
**Supersedes:** the implementation-status statements in the Wave 0 / Batch A audit only where later commits have changed the source. The original audit remains a historical record of its stated SHA.  
**Purpose:** refresh the commercial capability baseline after the Offering Composition backend and merchant UI merges.

## 1. Current result

The original Wave 0 audit was tied to main SHA `fcb174c1261ede18e2ce80ffe61825d8387ad208`. It correctly reported that persisted Offering Composition had not yet been found at that time. That finding is now superseded by the Phase 22 implementation merged in PR #348 and the Catalog workspace UI merged in PR #349.

The verified current main SHA is `605103795aa51ef893ac557d17062e8786b0c9c6`. Post-merge CI completed successfully:
- Baseline (Node 24): 178 checks passed.
- Phase 13.10.24: 24 checks passed.
- Logistics L18: 11 checks passed.
- Phase 21 capacity evidence: 12 checks passed.
- Logistics exit certification, inventory regression, logistics certification, source hygiene and P1/release evidence: passed.

These are repository CI results, not live merchant-runtime or production-readiness certification.

## 2. Offering Composition — now implemented, bounded

### Backend authority
- Existing backend/SQLite deployment and canonical Catalog are reused; no second Catalog, service, database or inventory authority was introduced.
- Migration 86 adds tenant/organization-scoped Offering identity, version, component-group, component and idempotent-command persistence.
- Server routes support list/read, create draft, update draft, create new draft version, publish, suspend and retire.
- The server resolves Product/Service type, unit, quantity precision and Catalog snapshots from the canonical tenant Catalog.
- Required, optional and alternative selection; fixed/selectable quantities; bounded component dependencies; and CHARGEABLE/INCLUDED/DISPLAY_ONLY price-treatment metadata are validated server-side.
- Published versions are immutable. Draft edits use optimistic record versions. Mutations use command idempotency and audit.
- Catalog reference freshness is checked before publication. Cross-tenant or missing references fail closed.

### Merchant UI
- PR #349 exposes Offering management in the main Catalog workspace, not only in the wholesale Accounts workspace.
- It supports Catalog-backed component selection, draft creation/editing, new revisions, publication, suspension and retirement.
- Client role affordances mirror the existing backend authorization vocabulary. The backend remains the authorization authority.

### Still not implemented by these merges
- Buyer-facing Offering discovery/configuration and selection.
- Server-side Pricing evaluation of an Offering's selected components.
- Offering-to-Quote component snapshots.
- Quote acceptance to the canonical sell-side Commerce Order.
- Component-specific operational request/commitment handoff.

The UI explicitly does not calculate a trusted price. Price-treatment values remain composition metadata until the Pricing and Quote integration is implemented. Publishing an Offering does not reserve stock, book a service, allocate an asset, assign delivery, create an Order or move money.

## 3. Updated commercial capability assessment

| Capability | Current status | Boundary |
|---|---|---|
| Canonical Product/Service Catalog | Implemented and regression-validated within the current Catalog contract | No first-class variant/SKU/GTIN/barcode/serial/lot contract is established by this work. |
| Persisted Offering Composition | Implemented and CI-validated | Merchant composition and lifecycle exist; buyer selection and commercial transaction integration remain open. |
| Customer/product fixed pricing | Implemented and regression-validated | Server-owned business-customer/product price with currency and effective window. |
| POS B2B tier and volume discounts | Existing behavior, client-local | `app/src/b2b/pricing.js` still calculates tier then volume discounts locally using integer minor-unit rounding. These settings and B2B accounts are local browser state. |
| Quote pricing | Implemented and regression-validated | Server uses active customer/product fixed rule or Catalog base; client-supplied unit prices are ignored. Current Quote quantity is whole-number and current UI creates one product line. |
| Shared server-side Pricing across POS, Quote and Offering | Partially implemented / in progress | A shared pure evaluator is being introduced; POS tier/volume settings and B2B account-to-canonical-Customer mapping are not yet server-authoritative. |
| Quote to B2B Purchase Order | Implemented and regression-validated | Accepted Quote is snapshotted into the separate B2B Purchase Order workflow. |
| Accepted Quote to sell-side Commerce Order | Not implemented | A B2B Purchase Order is not the canonical sell-side Commerce Order. |
| Payment, Inventory, Service Booking, Fulfillment and Logistics | Existing separate authorities | Commercial acceptance must not fabricate their commitments or outcomes. |

## 4. Correct next sequence

1. Complete the shared Pricing evaluator without changing current live channel behavior unexpectedly.
2. Move B2B tier and volume rule configuration to tenant/organization-scoped server authority and map legacy B2B accounts to canonical business Customers without dropping offline data.
3. Have POS and Quote call the same server evaluator with explicit context and explainable provenance. Keep local offline calculations provisional until server evaluation/review.
4. Connect Offering selection to server Pricing, then preserve the exact Offering version, component selection, quantity/unit/precision, evaluated amount, currency, rule provenance and timestamp in Quote snapshots.
5. Extend Quote-to-Order only after the existing Commerce Order contract, B2B Purchase Order distinction, idempotency and recovery semantics are verified.
6. Add domain-owned operational requests only after Order acceptance and only through each domain's authorized command boundary.

No new Catalog, universal Order, Payment, Inventory, Booking or workflow authority is justified by the current evidence.
