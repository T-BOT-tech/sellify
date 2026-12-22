# Sellify Commercial Core — Current-main Wave 0 Evidence and Authority Audit

**Document type:** Current-source evidence baseline and canonical commercial authority map  
**Version:** 2.0  
**Status:** Proposed; source-backed; documentation-only  
**Repository:** `T-BOT-tech/sellify`  
**Exact main baseline:** `ecd78b2d3c3bc72c345a76ea51272b0b12a46ad9` (2026-12-21)  
**Strategic reference:** Commercial Architecture Refinement and Implementation Plan v1.1; Sellify Part 2 Stages 9B–9G  
**Scope:** Catalog → Offering Composition → Pricing → Quote → Commerce Order → Payment, plus operational handoffs

---

## 1. Why this is a new baseline

The historical Wave 0 / Batch A audit dated 2026-12-09 is tied to main SHA `fcb174c1261ede18e2ce80ffe61825d8387ad208`. It correctly recorded the gaps at that commit, but it must not be treated as current truth.

The later Batch B progress record was tied to main SHA `605103795aa51ef893ac557d17062e8786b0c9c6`. Since then, current main has advanced further.

At current main:
- persisted Offering Composition and merchant management UI are present;
- the shared server-side Pricing evaluator is used by Quote creation and server-side POS order pricing assessment;
- B2B Quote creation accepts Catalog lines and Offering selections;
- accepted Quote → seller Commerce Order conversion is implemented and connected to the B2B Quote UI;
- Payment Core remains separate from order creation and owns financial verification and transitions.

Therefore the older statements “Offering Composition missing” and “accepted Quote → Commerce Order missing” are superseded for this current baseline. This document records current source, not the historical gap state.

## 2. Evidence and verification method

Source was inspected at the exact main SHA above, including UI callers, API routes, SQLite store functions, domain contracts and regression wiring.

Current-main GitHub Actions evidence:
- **Sellify CI** run `50775523594`: completed successfully; all jobs passed.
- **Repository Security Checks** run `50775523622`: completed successfully.
- **Sellify Release Certification** run `50775523853`: completed successfully.
- **Logistics Runtime Certification** run `50775524023`: completed successfully.
- **Perplexity audit inventory** run `50775523604`: completed successfully.
- **Marketplace Fractional Quantity Contract** run `50775523758`: completed successfully.

The Sellify CI baseline job explicitly ran and passed the following relevant regressions:
- Order sync idempotency and Order pricing review.
- B2B Quote lifecycle, concurrency, expiry and audit atomicity.
- B2B canonical customer pricing and Offering fixed-bundle pricing.
- B2B Purchase Order creation/approval and B4 accepted Quote → seller Commerce Order conversion.
- B2B credit terms, Accounts Receivable and invoice transitions.
- First-experience Service Catalog contract, HTTP authorization and frontend sync.
- Marketplace order Payment Core bootstrap and Marketplace checkout/fulfillment/payment/refund integrity.
- Restaurant payment intent authority.
- Inventory movement replay, authorization, atomic batch and cross-pack authority.
- Payment Core evidence, invariant, provider lifecycle, refund, settlement, routing, reconciliation and frontend integration regressions.

This is source and CI evidence on current main. It is not a claim of live production payment-provider operation, merchant runtime certification, real customer conversion or physical-device acceptance.

## 3. Canonical authority map

| Commercial/operational fact | Current authority | Boundary |
|---|---|---|
| Product/Service identity and Catalog descriptors | Catalog (`catalog_products`) | Tenant-scoped Catalog identity and Product/Service discriminator. |
| Offering definition, version and component composition | Offering Composition | References canonical Catalog Product/Service identities; owns composition and version lifecycle, not component stock or execution. |
| Price evaluation | Shared pure Pricing evaluator + server-owned pricing inputs | Produces contextual price result and provenance; does not own accepted transaction facts. |
| Customer/business identity | Customers / Organizations | B2B pricing and Quote require canonical organization-owned business Customer. |
| Customer-specific price, tier and volume rules | Pricing configuration / customer pricing records | Evaluated by trusted server-side callers; browser preview is provisional. |
| Quote and accepted commercial snapshot | B2B Quote | Server evaluates and snapshots lines, Offering versions/components, pricing and terms. |
| Sell-side Commerce Order | Orders / Commerce | Canonical order created from accepted Quote or validated order-sync path. |
| Buyer Marketplace checkout and seller sub-orders | Marketplace / Commerce | Separate multi-seller checkout, seller-order and idempotency lifecycle. |
| Payment and financial evidence | Payment Core | Owns financial verification, transitions, evidence, refunds, reconciliation and settlement. |
| Physical stock and movements | Core Inventory | One canonical movement ledger; Catalog stock is a compatibility projection. |
| Service booking and execution | Service Booking | Separate lifecycle linked to a service line on a canonical Order. |
| Fulfillment and delivery | Core Fulfillment / Logistics | Own physical order lifecycle, assignment, evidence and completion. |
| Procurement purchase orders | Procurement | B2B PO is distinct from the sell-side Commerce Order. |

## 4. Catalog — current state

### Implemented
- Tenant-scoped Product and Service records.
- Canonical item ID, name, item type, price/currency, category, unit and quantity precision.
- Tags, simple modifiers, image, marketplace listing flag and service delivery metadata where applicable.
- Authenticated, tenant-scoped seller Catalog writes; deliberate public buyer/storefront read path.
- Frontend Catalog sync uses the tenant device session, preserves pending state on failure and refreshes on stock revision conflict.
- Backend Catalog replacement is transactional and protects stock revision, quantity-unit/precision interpretation and Product/Service type changes after relevant order or Inventory history.
- First tracked Catalog snapshot can seed Inventory opening balances; subsequent Catalog writes do not become a second movement ledger.

### Partial / not established
The inspected current Catalog normalizer and UI do not establish a first-class, validated and queryable contract for:
- Product variants and variant identity;
- SKU/GTIN/barcode identifiers;
- serial-number, lot/batch and expiry identities;
- generalized attribute schemas or packaging hierarchies.

Unknown JSON properties are not equivalent to a supported identity contract. Supplier Network `supplier_sku` is supplier listing metadata, not canonical Catalog SKU authority.

**Disposition:** KEEP current Catalog foundation. BUILD or ADAPT variant/identifier semantics only when pilot/product evidence defines the needed identities, uniqueness, lifecycle, inventory relationship and migration compatibility. Do not create an unbounded universal attribute system.

## 5. Offering Composition — current state

### Implemented and connected
- Tenant-scoped Offering records and immutable version records.
- Product/Service Catalog-referenced components.
- Required, optional and alternative selection semantics with group cardinality.
- Fixed and selectable component quantities using Catalog unit/precision.
- Component dependencies.
- Chargeable, included and display-only price treatment.
- Component-sum and fixed-bundle pricing modes.
- Explicit included-component policy; stale Catalog identity/type/unit/precision checks.
- Draft editing, publish, revision, suspend and retire lifecycle with server-side authorization, optimistic versions, idempotency and audit.
- Merchant management UI in the core Catalog tab.
- B2B Quote UI can select a published Offering and submit component selections.

### Boundary and remaining gaps
Offering owns the commercial composition, not:
- physical stock or Inventory movements;
- service booking or resource commitments;
- warehouse receiving/put-away;
- dispatch, delivery or fulfillment;
- payment or settlement.

The public Marketplace checkout path currently consumes listing items rather than Offering component selections. The B2B Quote UI offers either one Catalog item or one Offering selection per created Quote, although the backend Quote API accepts arrays of Catalog lines and Offering selections. This is a channel/experience coverage gap, not evidence that the Offering domain is absent.

**Disposition:** KEEP Offering Composition. Extend buyer selection and other channels through the same canonical Offering contracts; do not duplicate the component model in Marketplace, POS or vertical packs.

## 6. Pricing — current state

### Shared evaluator
`backend/lib/pricing-evaluator.js#evaluatePrice()` is a pure evaluator with explicit profiles:
- `STANDARD`: Catalog base or active canonical customer/product fixed price.
- `QUOTE`: customer/product fixed price first; otherwise server-owned B2B tier and Product/unit volume pricing.
- `POS`: customer/product fixed price first; otherwise existing B2B tier followed by matching Product/unit volume pricing.

The evaluator uses integer minor-unit money, exact scaled quantity arithmetic, currency checks, effective windows and an applied-rule provenance list. It does not write transaction state.

### B2B POS path
- Local B2B accounts can optionally link to canonical active business Customers.
- Linked accounts request a server-owned pricing snapshot scoped to the canonical customer and selected Catalog products.
- Browser preview verifies snapshot freshness and Catalog identity/price/currency/unit/precision before using it.
- If a snapshot is unavailable or the account has no canonical customer link, the legacy local tier/volume preview may be shown as provisional.
- At order sync, `assessQueuedOrderPricing()` re-evaluates linked B2B lines on the server using the shared Pricing evaluator. Local-only B2B context or a mismatch is marked `REVIEW_REQUIRED`; client-authored verification claims are ignored.
- An authorized reviewer can accept/reject the submitted price with a reason. Approval does not rewrite the submitted amount.

This preserves the existing B2B capability while preventing unlinked local pricing from being silently treated as canonical.

### Quote path
`createQuote()` evaluates all lines at one server-owned evaluation instant and one server-owned pricing configuration snapshot. Browser-supplied price/discount fields are ignored. Customer/product fixed price takes precedence; otherwise the server evaluator applies eligible B2B tier and Product/unit volume rules.

### Remaining pricing scope
The current evaluator does not establish complete support for all future commercial price inputs, including general promotion/coupon rules, tax, fees, duties, channel charges, seller-funded subsidies or negotiated multi-party commercial terms. Current Quote totals are subtotal-based; the inspected implementation sets `totalMinor = subtotalMinor`.

**Disposition:** KEEP the shared evaluator and server verification. Extend it through explicit versioned profiles/rules as needed; do not add parallel POS, Quote or Marketplace pricing engines. Unknown or unsupported contexts must remain explicit rather than becoming trusted totals.

## 7. Quote and accepted commercial facts

### Current connected flow
- Backend Quote creation accepts one or more Catalog item lines and Offering selections.
- Catalog item type, unit and quantity precision are resolved from canonical Catalog.
- Offering selections resolve a published Offering version and validated components.
- Each line snapshots quantity units/precision, unit, Catalog item type, evaluated price, currency, applied rules, Offering/version/component references and price treatment.
- Fixed-bundle Offering pricing is snapshotted separately.
- Quote totals are recomputed server-side.
- Quote lifecycle is transactional, audited, concurrency-protected and terminal after acceptance/rejection/expiry/cancellation.
- Quote creation has durable idempotency and conflicting-request rejection.

### UI coverage
The current B2B Quote UI lets an operator create a Quote from either one Catalog item or one published Offering selection. It does not yet expose the backend's full multi-line Catalog + multi-Offering request shape in one form.

### Acceptance → Order
The current B2B Quote UI has a connected conversion action. It:
- requires the Quote to be ACCEPTED;
- prompts the operator to record acceptance evidence type and reference;
- clearly labels the reference as operator attestation, not independently verified proof;
- requires an explicit confirmation before creating the seller Commerce Order;
- uses an idempotency key.

The backend `createOrderFromAcceptedQuote()` uses a database transaction, validates Quote status/customer and acceptance evidence, prevents duplicate/conflicting conversion, and copies accepted Quote/Offering/pricing snapshots into the canonical seller Order. It records audit lineage to the source Quote.

**Important evidence qualification:** current acceptance evidence is an operator-recorded reference (message/document/recording ID), not independent proof that the buyer identity or authority was cryptographically verified. Keep this explicit in UX and future acceptance policy.

**Disposition:** KEEP the current Quote and B4 Order bridge. Expand the Quote UI for multiple lines and richer commercial terms only against concrete scenarios; preserve immutable snapshots and acceptance provenance.

## 8. Commerce Order and offline pricing integrity

### Current source behavior
- POS Order creation uses Catalog item identity, unit/precision, selected B2B context and provisional local preview.
- Offline queued orders preserve the submitted commercial intent and idempotency identity.
- Server sync validates line shape, quantity precision, money, currency, Catalog references and totals; fractional quantities must match canonical Catalog unit/precision.
- Server calculates line/order totals using integer minor-unit arithmetic.
- Standard orders are checked against Catalog base price.
- Canonically linked B2B orders are re-evaluated by the server Pricing evaluator.
- Unlinked local B2B account context and mismatches are marked `REVIEW_REQUIRED`.
- Authorized pricing review is explicit and audited.
- Exact duplicate order replay returns the existing server Order; changed intent under the same identity is rejected.

The current model deliberately distinguishes a submitted Order from a price-verified Order. A server-synced Order with a pricing review requirement must not be presented as if its price was automatically approved.

### Operational boundary
Creating an Order does not automatically mean:
- stock has been reserved or moved;
- a service booking/resource is committed;
- warehouse receiving or put-away is complete;
- a courier is assigned or a route dispatched;
- delivery/service execution is complete;
- payment is received or settled.

These require the owning domain's own feasibility, authorization and lifecycle transition.

## 9. Payment — current state and boundary

- Order creation/synchronization establishes a canonical UNPAID Payment linkage shell through the narrow `ensureCanonicalPaymentForOrder()` helper.
- The helper explicitly treats this as linkage only; local cash tender/proof or legacy payment fields are not financial authorization.
- Payment Core owns financial verification, invariant decisions, lifecycle transitions, provider evidence, status queries, reconciliation, refunds and settlement.
- Payment UI calls the Payment Core API for provider routing, accounts, payments, evidence, lifecycle and ledger.
- Payment Core has broad regression coverage for idempotency, provider lifecycle, evidence provenance, invariant binding, routing, reconciliation, refunds, settlement, authorization and frontend integration.

Do not describe the UNPAID shell as payment initiation, payment success or provider settlement. Provider-specific production operation remains separate from source/CI certification and must be evidenced per provider and environment.

**Disposition:** KEEP Payment Core as the sole financial authority. Preserve the narrow linkage shell as non-financial; any future refactor must maintain atomic Order linkage and Payment Core authority.

## 10. Operational handoff map

| Accepted commercial fact | Required downstream domain | Current status |
|---|---|---|
| Product Order line | Inventory reservation/movement and Fulfillment where required | Core authorities exist; handoff is flow-specific, not automatic for every Order. |
| Service Order line | Service Booking and resource/scheduling authority | Separate Service Booking lifecycle and regressions exist; verify each channel's trigger and authorization. |
| Offering component | Component-specific operational domain | Offering snapshots preserve component references; full component-to-operational traceability and partial fulfillment remain incomplete. |
| Procurement PO / receipt | Procurement + Inventory | Separate receipt lifecycle and physical stock authority; do not confuse with seller Commerce Order. |
| Delivery commitment | Core Fulfillment + Logistics | Existing delivery assignment/fulfillment paths; route/dispatch and provider operation have separate maturity gates. |
| Payment obligation | Payment Core | UNPAID linkage shell; payment evidence/verification/settlement remain Payment Core work. |

The correct next integration is a bounded component-to-domain request handoff, not a universal workflow engine. Each component should create only the domain-specific request/commitment it requires, with explicit pending, rejected, partial, substituted, cancelled and completed states.

## 11. Current capability classification

| Capability | Current status | Next action |
|---|---|---|
| Product/Service Catalog | Implemented within current contract | KEEP; add first-class variant/identifier only when justified |
| Offering Composition | Implemented for merchant management and B2B Quote | KEEP; expand buyer/channel selection |
| Pricing evaluator | Implemented for STANDARD/QUOTE/POS profiles | KEEP; add additional rule families deliberately |
| B2B POS canonical pricing | Implemented for linked customers; provisional fallback for unlinked local accounts | Improve canonical link coverage and truthful offline UI |
| B2B Quote | Implemented with Offering and Catalog snapshots | Expand UI to multi-line and richer terms |
| Accepted Quote → Commerce Order | Implemented and CI-tested | KEEP; improve buyer acceptance evidence/identity assurance |
| Commerce Order sync | Implemented with server totals and price review | KEEP; maintain review gates |
| Payment Core | Implemented and heavily CI-tested | KEEP; provider-specific operational certification remains |
| Public Marketplace Offering selection | Not established in checkout path | BUILD over canonical Offering API |
| Product variants/SKU/GTIN/barcode/serial/lot | No first-class Catalog contract established | BUILD/ADAPT from concrete product scenarios |
| Tax/fees/promotions/complex terms | Not fully covered by current evaluator | Specify and extend; do not hardcode into channels |
| Offering component operational traceability | Partial | Batch C integration |
| Complete accepted-Order operational orchestration | Not universal / intentionally domain-owned | Build specific handoffs without centralizing authority |

## 12. Recommended next sequence

1. **Complete Batch B commercial coverage:** expand the Quote UI to support multi-line Catalog and multiple Offering selections; preserve current backend snapshots and idempotency.
2. **Offering-aware buyer experiences:** add canonical Offering selection to Public Marketplace and other relevant channels; do not duplicate Offering validation/pricing.
3. **Variant/identifier decision:** validate the first two physical-product pilot scenarios and define whether variants, SKU/GTIN, serial, lot/batch or packaging are actually needed, with authority and migration compatibility.
4. **Pricing rule expansion:** specify taxes, fees, promotions and additional commercial terms as separate rule families/profiles; maintain a single server evaluator and explicit provenance.
5. **Batch C operational handoffs:** component-to-domain request mapping for Inventory, Service Booking, Fulfillment/Logistics and other required domains; preserve partial/failure/recovery semantics.
6. **Buyer acceptance assurance:** define evidence and buyer authority requirements for Quote acceptance and Marketplace checkout without forcing public browsing to require Workspace membership.
7. **Provider operations:** certify real payment providers separately, in controlled environments, without equating a passing code regression to live provider operation.

No schema change, migration, runtime modification or production data operation is proposed by this audit. Any implementation should be separately scoped against current main, protect migration ownership and source-hash controls, and include relevant positive/negative/concurrency/idempotency/tenant-isolation/offline recovery tests.

---

**Governing conclusion:** The commercial core has progressed materially beyond the historical Wave 0 gap state. Catalog, Offering Composition, shared Pricing evaluation, Quote snapshots, accepted Quote → Commerce Order conversion and Payment Core are present and strongly regression-covered on current main. The remaining work is channel coverage, richer product identity and pricing semantics, stronger buyer acceptance assurance, and component-specific operational handoffs—not replacement of the existing commercial foundation.
