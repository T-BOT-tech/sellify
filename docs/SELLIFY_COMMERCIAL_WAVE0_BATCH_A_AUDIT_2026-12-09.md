# Sellify Commercial Architecture — Wave 0 / Batch A Evidence Audit

**Audit date:** 2026-12-09  
**Repository:** `T-BOT-tech/sellify`  
**Audited branch:** `main`  
**Exact audited main SHA:** `fcb174c1261ede18e2ce80ffe61825d8387ad208`  
**Basis:** Sellify Commercial Architecture Refinement & Implementation Plan v1.1; Sellify Capability Leverage & Implementation Blueprint v1.1; live source, routes, migrations, UI callers, regression tests and post-merge CI.  
**Status:** Source-backed Wave 0 / Batch A baseline. This is an evidence record, not a claim of production readiness or authorization for an unreviewed schema change.

## 1. Executive result

Sellify already has substantial canonical commercial and operational foundations. The correct next step is to compose and connect those foundations, not replace them with parallel product, order, pricing, payment, inventory or booking systems.

The most important verified gaps for the refinement plan are:

1. **No canonical persisted Offering Composition contract was found** in the scoped Catalog, Commerce, migration, route and test inspection. Existing Offering Starter Templates are onboarding suggestions that seed canonical Catalog item fields; they are not composed Offerings.
2. **The B2B Quote-to-Commerce-Order bridge is not implemented.** An accepted Quote can be snapshotted into a B2B Purchase Order. The existing B2B Quote contract explicitly says acceptance does not automatically create an Order. Do not mistake a Purchase Order for the sell-side Commerce Order.
3. **Pricing is split across two behaviors.** The browser POS applies local B2B account pricing-tier and volume-discount percentages. The canonical backend Quote path evaluates customer/product pricing rules or falls back to Catalog price. Offline POS sync now detects unverified local B2B pricing context and requires authorized review; it does not yet make the local pricing calculation a canonical server-side rule.
4. **Catalog supports basic Product/Service records, but not a verified first-class variant/SKU/identifier model.** The current Catalog contract supports item type, category, unit, quantity precision, tags, modifiers, image and marketplace listing. The Catalog UI and persistence do not establish canonical variant, SKU, barcode, serial-number or batch/lot contracts.
5. **Quote coverage is narrower than the target commercial model.** The backend accepts multiple Catalog-referenced lines, but the current Quote UI creates a one-product quote; quote quantities are whole integers; quote line snapshots do not preserve an explicit Product/Service item type or Offering component relationship.

These findings support the plan's next sequence: complete and approve the authority map; specify bounded Offering Composition semantics over existing Catalog identities; then align Pricing and Quote/Order integration. They do not justify creating a new Catalog, Payment Core, Inventory ledger, Booking engine or universal workflow service.

## 2. Repository and verification baseline

- `main` points to `fcb174c1261ede18e2ce80ffe61825d8387ad208`, the squash merge of PR #343.
- PR #343 integrated the server-owned offline POS pricing review work from PR #344. Both PRs are closed as merged.
- Post-merge GitHub Actions run **Sellify CI #4417** completed successfully. Its five jobs passed: baseline (24), Logistics L18 (24), Logistics exit certification, Phase 21 capacity evidence, and Phase 13.10.24.
- Post-merge Repository Security Checks #3871, Logistics Runtime Certification #392, Sellify Release Certification #1467 and Perplexity audit inventory #586 also completed successfully.
- The baseline job explicitly passed the order-sync idempotency, order pricing review, B2B quote lifecycle/concurrency/expiry/audit, canonical customer pricing, B2B Purchase Order creation/approval, B2B credit terms, B2B AR/invoice, service Catalog contract/HTTP/frontend sync, Marketplace checkout/payment/fulfillment/refund, Inventory authority/replay, Payment Core and related frontend authority regressions.

This is CI evidence on the merged commit. It is not a live merchant-runtime certification or a claim that every proposed commercial scenario is already supported.

## 3. Canonical authority and data ownership map

| Business fact / lifecycle | Current canonical owner | Verified boundary |
|---|---|---|
| Product/Service identity and supported Catalog descriptors | Catalog: `catalog_products` | Tenant-scoped `(chat_id, product_id)`; product payload in `product_json`; price/currency and compatibility stock projection columns. |
| Customer/business identity | Customers domain | Quote and customer-pricing paths require an organization-owned business Customer. |
| Canonical customer-specific price rule | `customer_pricing_rules` in Commerce/B2B store | Organization + business customer + Catalog product; integer minor-unit price, currency, status and effective window. |
| Browser POS account tier and volume discount | Existing local B2B account/pricing modules | `app/src/b2b/pricing.js` calculates tier percentage then volume percentage locally; not the canonical customer-pricing rule store. |
| B2B Quote and accepted quote snapshot | `quotes` / `quote_items` | Server resolves price; Quote lifecycle is DRAFT → SENT → ACCEPTED or terminal rejection/expiry/cancellation; audited and serialized. |
| B2B Purchase Order from accepted Quote | `purchase_orders` / `purchase_order_items` | Snapshots an accepted Quote; separate PO approval lifecycle. |
| Sell-side POS Commerce Order | `orders` and `saveQueuedOrders()` | Server validates lines, totals, currency, idempotency and pricing provenance when queued orders sync. |
| Multi-party Marketplace order | Marketplace order/seller-order contracts | Separate multi-seller checkout and sub-order flow with idempotency and explicit Marketplace/Inventory/Payment boundaries. |
| Payment and financial evidence | Payment Core | Payment state, provider verification, invariant gate, append-only ledger, refund and settlement lifecycles remain separate from pricing and Order ownership. |
| Physical stock and movements | Inventory: `inventory_movements` | Append-only movement ledger; balances are projections. Catalog stock is compatibility projection, not a second stock authority. |
| Service appointment commitment and execution evidence | Service Booking | `service_bookings`, command idempotency, versioned lifecycle and execution evidence; references a service line on a canonical Order. |
| Delivery, Fulfillment, Logistics | Existing respective domains | Own their readiness, authorization, assignment, proof and completion. A commercial acceptance does not imply operational completion. |
| Commercial conditions | Existing Quote terms, customer pricing effective windows and customer credit terms | Reuse these where adequate; no new universal agreement database is justified by this audit. |

## 4. Catalog contract findings — Phase 2

### Implemented and regression-validated

Source locations:
- `backend/lib/store-sqlite.js`: `normaliseProduct()` (around line 143), Catalog row mapping (around line 6761), `getCatalog()` / `saveCatalog()` (around lines 7830–7837), Catalog schema/migrations.
- `backend/server.js`: `handleCatalogGet()` / `handleCatalogPost()` (around lines 1283–1304).
- `app/src/products/catalog.js`: product create/edit flows (around lines 210 and 348).
- `app/src/catalog/offering-templates.js`: declarative starter suggestions.
- `phase0/first-experience-service-catalog-http-regression.mjs`, `phase0/first-experience-service-catalog-frontend-sync-regression.mjs`, `phase0/offering-starter-templates-regression.mjs`.

Supported current fields/behaviors include:
- Canonical tenant-scoped item ID and name.
- `item_type`: `product` or `service`.
- Price stored as integer minor units with tenant currency.
- Category, unit and quantity precision (0–6 decimal places).
- Tags and simple modifier strings.
- Image/image URL and marketplace-listing flag.
- Optional service profile/delivery model where the service-delivery contract applies.
- Product/Service type change is blocked after relevant Order or physical Inventory history exists.
- Catalog POST is authenticated and owner-authorized; public GET is the deliberate buyer/storefront read path.
- Catalog updates preserve stock revision protections and seed/retain the Inventory opening-balance compatibility behavior.

### Partial / restricted

- Catalog item identity is a single `product_id` per tenant. The table stores the remaining Catalog payload in `product_json`; it does not establish separate canonical variant, SKU, barcode, serial or batch/lot entities.
- Arbitrary extra JSON properties can survive the payload path, but that is not equivalent to a validated, queryable, permissioned or migration-safe contract for attributes or variants.
- The current Catalog editor exposes Product/Service type, category, unit, quantity precision, tags, restaurant modifiers, image and marketplace listing. It does not expose a verified variant/SKU/identifier workflow.
- `supplier_network_catalog_listings.supplier_sku` is Supplier Network listing metadata. It must not be treated as proof that canonical Catalog owns a seller SKU or global product identifier.
- The Catalog normalizer defaults invalid quantity precision to zero rather than exposing a distinct typed attribute/variant validation contract. Preserve the current behavior unless a separately designed migration and compatibility plan is approved.

### Service distinction

Service Catalog records are real canonical Catalog items, but booking is not stored in Catalog. `createServiceBooking()` verifies that the referenced item is a `service` line on the canonical Order and then creates a separate Service Booking. The booking lifecycle has its own command keys, versioning, status, audit and execution evidence. This is the correct ownership pattern to preserve.

### Physical stock boundary

`docs/FUX-52-CROSS-PACK-INVENTORY-AUTHORITY.md` and live source establish `inventory_movements` as physical stock ledger. Marketplace checkout reads canonical Inventory balance and records deterministic SALE/RETURN movements; `catalog_products.stock` is a compatibility projection. Do not add stock balances or stock movements to Offering or Commerce.

## 5. Pricing and Commercial Terms findings — Phase 4 baseline

### Canonical server-side pricing path

- `upsertCustomerPricing()` validates organization-owned business Customer, tenant-owned Catalog Product, integer minor-unit price and product currency; stores one rule per organization/customer/product with optional normalized effective window.
- `createQuote()` evaluates one active customer/product rule at a single Quote-creation instant, otherwise falls back to the Catalog price. Client-supplied line price fields are ignored. It snapshots description, quantity, unit price, currency, line total and pricing-rule ID.
- Quote totals are recomputed server-side. Current Quote total is subtotal; the inspected Quote evaluator does not apply tax, fees, component pricing or quantity-break pricing.

### Existing local POS path

- `app/src/b2b/pricing.js` computes `effectiveUnitPrice()` from the selected local B2B account's pricing tier and the local volume-discount tier.
- This local calculation is not the same authority as `customer_pricing_rules`.
- The merged order-pricing review now classifies local-only B2B pricing context as REVIEW_REQUIRED, even if a submitted price happens to equal the Catalog base. A manager/owner decision is required before gated execution. This is a safe interim boundary, not the completed shared evaluator.
- The next Pricing task is to reconcile local B2B accounts with canonical business Customers and extract a reusable server-side evaluator that preserves existing POS tier/volume behavior where validated. Do not silently discard the local commerce capability or accept client-calculated prices as server-verified.

### Commercial Terms

Existing responsibilities include Quote `terms` and `valid_until`, customer-pricing effective windows, and customer credit terms (credit limit, payment due days, PO requirement, status and effective dates). These are distinct mechanisms. The audit did not establish a universal agreement/contract authority. Reuse and map the existing owners before considering any new persisted Commercial Terms record.

## 6. Commerce and transaction flow findings

### B2B Quote

- API: `GET/POST /tenants/:chatId/b2b/quotes`, `GET/PATCH /tenants/:chatId/b2b/quotes/:quoteId`.
- Authorization: `b2b:quotes:view` and `b2b:quotes:manage`.
- Backend `createQuote()` accepts multiple Catalog-referenced lines but requires positive whole-number quantities. The current UI form selects one business Customer, one Product and one whole quantity.
- Quote transitions are transactional, audited, concurrency-protected and terminal after acceptance/rejection/expiry/cancellation.
- The quote snapshot is useful, but it does not carry explicit Offering/component IDs, Product/Service item type, variant identity or component-specific operational references.

### Quote acceptance and Order bridge

- Current contract explicitly states: accepted Quote does not automatically create a Commerce Order.
- `createPurchaseOrder()` accepts only an ACCEPTED Quote and copies Quote line snapshots into a B2B Purchase Order. Duplicate PO creation from the same Quote is rejected.
- The B2B Purchase Order is a distinct commercial/procurement document and its approval does not automatically mutate the existing `orders` records.
- Therefore the Quote → accepted commercial facts → canonical Commerce Order bridge remains a verified gap. Its design must preserve idempotency, immutable snapshots, concurrency, audit, tenant scope, customer linkage, pricing provenance and existing Order compatibility.

### POS and Marketplace Orders

- Offline POS `saveQueuedOrders()` validates every order's lines, currency, minor-unit money, quantity precision and idempotency identity; derives totals server-side; stores canonical pricing provenance; and ignores client-authored verification claims.
- Marketplace checkout has its own multi-seller order and seller sub-order lifecycle. Preserve its inventory reservation, payment allocation, settlement and refund boundaries rather than flattening Marketplace into a new universal Order engine.

## 7. Payment and operational handoff

### Payment

- Payment Core is a separate financial authority. Payment creation accepts integer minor-unit amounts and organization currency, binds optional Order/customer references, and starts in server-controlled UNPAID state. Client-supplied financial state is rejected.
- Provider evidence is evaluated through the Payment Core invariant gate and decision engine before canonical state transition. Payment ledger remains append-only; refunds and settlements are separate lifecycles.
- Pricing and Commerce must never write Payment state or ledger records directly.

### Operational domains

- Inventory owns physical stock movements.
- Service Booking owns booking commitments and service execution state; booking creation must reference a service line on a canonical Order.
- Fulfillment and Logistics own delivery assignment, proof, exceptions and completion.
- Offering/Quote/Order may reference these domain records, but must not create false reservations, bookings, assignments or completion claims.

## 8. Evidence classification

| Requirement | Status | Evidence / qualification |
|---|---|---|
| Canonical Product/Service Catalog identity | Implemented and validated | Tenant-scoped Catalog records, Product/Service discriminator, owner-authorized writes, HTTP/frontend sync regressions. |
| Basic Catalog fields (category, unit, quantity precision, tags, modifiers, image) | Implemented and validated within current contract | Current normalizer and editor; no claim of generalized attribute schema. |
| Product variants and SKU/GTIN/barcode/serial/lot identities | Missing as a canonical Catalog contract after scoped inspection | No first-class identity/schema/UI/validation path found; Supplier Network `supplier_sku` is listing metadata only. |
| Service Catalog and independent Service Booking lifecycle | Implemented and validated | Service Catalog regressions; booking table, service-line validation, idempotency and lifecycle. |
| Offering starter suggestions | Implemented and validated | `offering-templates.js` guides creation of canonical Catalog items. |
| Persisted Offering Composition and component semantics | Missing after scoped inspection | No canonical Offering/Offering-component persistence/API/lifecycle found. Templates are not composed Offerings. |
| Canonical customer/product pricing | Implemented and validated | `customer_pricing_rules`, server-side Quote evaluation and B2B pricing regressions. |
| Unified server-side pricing across POS and Quote channels | Partially implemented | POS local tier/volume calculation differs from canonical customer/product rule evaluation; offline POS sync now requires review for local-only context. |
| B2B Quote lifecycle and immutable line snapshot | Implemented and validated | Transactional/audited Quote lifecycle, effective-date pricing, expiry and concurrency regression. |
| Quote → B2B Purchase Order snapshot | Implemented and validated | Accepted Quote snapshot, duplicate prevention, PO approval regression. |
| Accepted Quote → canonical Commerce Order | Missing | Current Quote contract explicitly defers automatic Order creation; PO approval is not that bridge. |
| Payment and Settlement authority boundary | Implemented and validated | Payment Core, invariant/decision engine, append-only ledger and post-merge payment regressions. |
| Inventory and operational ownership boundaries | Implemented and validated for tested flows | Inventory ledger and FUX-52; Service Booking, Fulfillment and Logistics regressions. |
| Generalized Commercial Terms / agreement authority | Not established; reuse-first | Existing Quote terms, customer pricing and credit terms exist; no evidence justifying a new universal contract authority. |

## 9. Risks and unresolved design decisions

1. Do not implement Offering Composition as a second Catalog, a universal Order authority or a workflow engine.
2. Decide the first supported component semantics: required, optional, selectable alternative, quantity-controlled, conditional/dependent, and any commercial-only descriptive component.
3. Decide whether Offering revisions are versioned or whether immutable Quote/Order snapshots are sufficient for the first release.
4. Define component traceability from Offering → Quote line → Order line → domain request/commitment → execution/evidence.
5. Reconcile whole-number Quote quantity with the Catalog's explicit unit/precision and the already-supported fractional POS order path.
6. Extract and test pricing precedence across Catalog base, canonical customer rule, local B2B account/tier, volume rules and future contract/promotion/tax/fee sources. Unknown/ambiguous prices must not become trusted totals.
7. Define the Quote acceptance → Commerce Order idempotent bridge and its relationship to the existing B2B Purchase Order workflow. Do not conflate the two documents.
8. Define when operational requests are created after Order acceptance and how partial/unavailable/pending components, cancellation, substitution and compensation are represented.
9. Verify the first two pilot scenarios before broadening the schema. The refinement plan recommends a physical-product retail flow with variant/unit/quantity semantics and a hybrid product-plus-service scenario as useful architecture tests.

## 10. Recommended next implementation sequence

This audit completes the evidence and ownership baseline needed to proceed. The next work should remain within the refinement plan's connected batches:

**Batch B — Commercial model**
1. Finalize a bounded Offering Composition contract over canonical Catalog references; first deliver a specification and acceptance invariants before selecting persistence.
2. Reconcile Catalog Product/Service and Quote line semantics, including unit/precision and historical snapshots.
3. Define one reusable server-side Pricing evaluation contract and migrate the local POS B2B calculation safely, preserving existing capabilities.
4. Define Quote revisions/acceptance behavior and the accepted Quote → Commerce Order bridge.

**Batch C — Transaction and operational integration**
5. Implement the Order bridge with transactional/idempotent/audited recovery.
6. Create only the necessary operational handoffs; preserve Inventory, Service Booking, Fulfillment, Logistics and Payment authority.

**Change control**
- Keep this audit tied to exact main SHA `fcb174c1261ede18e2ce80ffe61825d8387ad208`.
- Before implementation, inspect any new commits/PRs and refresh the relevant evidence.
- Every implementation batch needs positive, negative, exception, concurrency, tenant-isolation, idempotency/replay and end-to-end regression coverage as applicable.
- Merge only complete connected work after current-head CI and final review. Do not leave a recommended, verified merge open.
