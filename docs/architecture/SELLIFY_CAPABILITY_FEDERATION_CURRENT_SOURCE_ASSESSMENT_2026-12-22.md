# Sellify — Capability Federation Current-Source Assessment

**Assessment date:** 2026-12-22  
**Repository:** `T-BOT-tech/sellify`  
**Source baseline inspected:** `main` at `ecd78b2d3c3bc72c345a76ea51272b0b12a46ad9`  
**Assessment type:** Target-architecture alignment and source-evidence review  
**Status:** Preliminary source assessment; not a full repository audit, runtime certification or production certification  
**Target reference:** `SELLIFY_2033_EXPANDED_ARCHITECTURE_AND_CAPABILITY_FEDERATION_BLUEPRINT.md` and `SELLIFY_CAPABILITY_FEDERATION_REFERENCE_MODEL_AND_INSTANCE_CONTRACT.md`

---

## 1. Executive finding

The inspected mainline already contains substantial reusable foundations for capability composition and authority preservation. In particular:

- The active Warehouse UI submits inventory movement commands to the canonical server Inventory API and queues the same event identity for offline/unknown transport outcomes; the server-side `inventory_movements` ledger is the authority.
- Procurement has its own authority and delegates physical stock changes to Inventory.
- Logistics has a bounded coordination/projection role over Core Order and Fulfillment rather than creating duplicate Order, Inventory, Payment or Fulfillment authorities.
- Payment has a dedicated core, provider adapter registry and frontend contract/projection modules.
- A declarative platform authority registry and multiple vertical contracts already express cross-domain boundaries.

These are meaningful assets. The evidence does **not** justify replacing them with a new universal capability runtime, generic workflow engine, second ledger, or new authority registry.

The main issue found in this limited review is **Inventory authority-contract drift and stale executable seams**: several older Warehouse, Logistics and cross-pack contracts still name `applyStockChange()` and `recordInventoryMovement()` as mutation/ledger authorities, while the active Warehouse UI uses `recordCanonicalInventoryMovement()` → canonical server Inventory API / outbox → server-side `inventory_movements` authority. The legacy `applyStockChange()` function is explicitly compatibility-only and rejects mutation in authenticated or canonically tracked contexts.

The caller trace did **not** establish that these older vertical bridge executors are currently wired into a production UI journey. Exact-symbol repository search found the Agriculture receiver only in its defining module; the Warehouse bridge executors only in their defining modules and regression files; and the Restaurant consumption executor through its composition contract and regression coverage, with no confirmed production entry-point invocation in the inspected source. These are real callable seams and their tests currently inject an `applyStockChange` stub, so their semantics and authority labels are stale or at least ambiguous. But that is not proof of a live production outage. The correct next step is to classify each seam as supported API, test-only contract, compatibility path or retired code, then align its contract and execution adapter deliberately. Do not simply replace the function name: the canonical command is asynchronous, server-authoritative and may queue offline, which changes result and partial-failure semantics.

## 2. Evidence and limitations

This assessment inspected current-main source and documents, including:

- `app/src/warehouse/ledger.js`, `app/src/warehouse/inventory.js`, `app/src/warehouse/ui.js`;
- Warehouse vertical contracts and bridges;
- Logistics authority, fulfillment and shipment/tracking contracts;
- Procurement demand and Commerce handoff contracts, plus Phase 17.7 receiving rules;
- Payment frontend contracts/client and backend provider registry;
- `app/src/platform/authority-registry.js`;
- FUX-49 through FUX-52 inventory authority/reconciliation records and related architecture-lint documentation.

GitHub search and file retrieval were used to inspect source. This assessment did **not** execute tests, inspect every runtime caller, inspect every migration, verify a deployment, exercise a physical device, or certify production operation. Historical documents were treated as evidence only where corroborated by current source.

## 3. Domain dispositions

### 3.1 Inventory

**Preliminary disposition**
- Canonical Inventory ledger/API/outbox: **KEEP**.
- Legacy `product.stock` and `stockTransactions`: **KEEP as compatibility/read projections only**, subject to eventual migration policy.
- Older bridge and authority metadata naming `applyStockChange()` / `recordInventoryMovement()`: **ADAPT after impact analysis**.
- New universal Inventory service or parallel ledger: **DO NOT BUILD**.

**Current source evidence**
- `app/src/warehouse/ledger.js` provides `recordCanonicalInventoryMovement()`, sends online commands to the tenant inventory movement endpoint, and queues the same stable event identity when offline or when transport outcome is unknown. Its older `recordInventoryMovement()` helper remains a local compatibility/history path and must not be described as the canonical server ledger writer.
- `app/src/warehouse/inventory.js` marks `applyStockChange()` as compatibility-only and rejects its use when authenticated or when canonical inventory exists.
- `app/src/warehouse/ui.js` imports and uses `recordCanonicalInventoryMovement()` for active Warehouse mutations.
- FUX-50/FUX-51 describe online API and offline outbox delivery to the server-side `inventory_movements` ledger; queued intent is not confirmed stock and must not be presented as an accepted balance before server processing.
- FUX-52 records that balances are projections from the canonical movement ledger and that Marketplace, Procurement receiving and fulfillment converge on the same physical Inventory authority.

**Drift requiring investigation**
The following current-main contracts still contain older authority identifiers:
- `app/src/verticals/warehouse/inventory-bridge.js`;
- `app/src/verticals/warehouse/inventory-contract.js`;
- `app/src/verticals/warehouse/receiving-contract.js`;
- `app/src/verticals/warehouse/adversarial-contract.js`;
- `app/src/verticals/logistics/authority-map.js`;
- `app/src/verticals/logistics/fulfillment-boundary.js`;
- `app/src/logistics/unified-fulfillment-contract.js`;
- `app/src/verticals/restaurant/warehouse-logistics-contract.js`;
- `app/src/verticals/physical-commerce/spine-contract.js`;
- architecture-lint and regression expectations that pin the old string.

Exact-symbol search produced this preliminary caller classification:

| Surface | Current evidence | Preliminary classification |
|---|---|---|
| `app/src/warehouse/ui.js` | Imports and calls `recordCanonicalInventoryMovement()` | Active Warehouse UI path |
| `app/src/verticals/agriculture/inventory-bridge.js` | Exports `receiveHarvestIntoInventory()`; exact-symbol search found no other source caller | Callable legacy bridge; production wiring unverified |
| `app/src/verticals/warehouse/inventory-bridge.js` | Exports `executeWarehouseInventoryBridge()`; references found in regression files | Contract executor / test seam; production wiring unverified |
| `app/src/verticals/warehouse/inventory-contract.js` | Exports `executeWarehouseInventoryHandoff()`; references found in regression files | Contract executor / test seam; production wiring unverified |
| `app/src/verticals/restaurant/inventory-consumption.js` | `consumeThroughCoreInventory()` is composed by the Restaurant commerce contract; regression injects a stub | Supported contract seam, but production invocation unverified |
| `app/src/verticals/agriculture/commerce-inventory-contract.js` | Accepts an injected `receiveHarvest` capability | Composition contract; it does not select or wire the production mutation implementation itself |
| `app/src/procurement/receiving-contract.js` | Declares older frontend function paths, while Phase 17.7 backend receiving posts through the canonical procurement API and Inventory transaction boundary | Metadata drift; backend path is separate and should be verified against exact route/transaction implementation |

The Phase 13.12.8 mutation-enforcement gate is a separate server-side authorization wrapper. It proves that a mutation callback is not invoked before tenant/location scope and capability authorization return `ALLOW`; it does not, by itself, prove that each older frontend bridge is wired to the canonical Inventory command or that its offline/partial-failure semantics are correct.

The active Warehouse UI is sourced as using the canonical movement API. Preserve that distinction and do not infer production invocation from an exported function or a unit test.

**Recommended next action**
Finish the caller classification for the remaining adapter seams and confirm the intended public contract for each. Then make a coordinated ADAPT proposal: update inaccurate authority metadata; for any seam retained as executable, replace the synchronous legacy injection with an explicitly asynchronous canonical Inventory command contract and define queued/pending/accepted/rejected outcomes, duplicate handling and batch partial-failure policy. Keep unreferenced seams quarantined or mark them deprecated rather than wiring them into production by default. Preserve the ledger, stable event identity, offline semantics and existing business records. Extend tests without bypassing Phase 13.11.22 and the current source-hash controls.

### 3.2 Procurement and sourcing

**Preliminary disposition**
- Existing Procurement domain and demand/RFQ/supplier-response/comparison/award flow: **KEEP**.
- Existing B2B Purchase Order authority: **KEEP**.
- Phase 17.7 receipt workflow and its Inventory delegation: **KEEP**.
- External ERP procurement federation: **BUILD only when a validated integration context requires it**; no external ERP authority integration was proven in this inspection.

**Current source evidence**
- `app/src/procurement/demand-contract.js` declares Procurement as authority and keeps persistence/execution in the existing backend domain.
- `app/src/phase21-procurement-commerce-handoff.js` is a delegation-only handoff; it does not create demand, RFQ, award, purchase order, Commerce order, Inventory movement or payment.
- `PHASE22.0_BASELINE_RELOCK.md` preserves the deterministic procurement backbone and prohibits a second Procurement, Supplier, Catalog, Inventory, Payment or Commerce authority.
- `phase0/PHASE17.7-PROCUREMENT-RECEIVING.md` assigns receipt records to Procurement, Purchase Order authority to the existing B2B PO domain and physical stock to Inventory. Posting delegates to the existing Inventory transaction authority and commits receipt, movement and audit evidence atomically.

**Architecture conclusion**
This is already a good example of truthful composition: Procurement owns receipt workflow records, the B2B domain owns the PO, and Inventory owns physical stock movements. Reuse the existing handoff and transactional boundary; do not merge these records into a generic procurement transaction.

### 3.3 Logistics and Fulfillment

**Preliminary disposition**
- Core Fulfillment authority and Logistics projection/coordination boundary: **KEEP**.
- Logistics contract/authority metadata: **ADAPT where Inventory references are stale**, after the Inventory caller audit.
- External carrier adapters, webhook verification and reconciliation: **BUILD when supported by a real provider/use case**; they are not proven by the current tracking-reference contract.

**Current source evidence**
- `app/src/logistics/fulfillment.js` describes the UI as intent/projection and the backend Core Fulfillment API as owner of status transitions and terminal Inventory consequences. Offline/network-unknown commands use the durable outbox.
- `app/src/verticals/logistics/fulfillment-boundary.js` is a read-only projection over existing Core Order fields.
- `app/src/verticals/logistics/shipment-tracking-contract.js` rejects conflicting shipment/tracking references and distinguishes Commerce Order reference authority from external carrier/provider tracking authority.
- `phase0/PHASE13.10-LOGISTICS-PACK.md` explicitly says external carrier webhooks, provider adapters, network synchronization and reconciliation were future work in that increment.
- `app/src/verticals/logistics/authority-map.js` forbids parallel Order, Inventory, Payment, Customer, Location, Fulfillment and Logistics ledger authorities.

**Architecture conclusion**
The current implementation demonstrates coordination and projections, not complete external carrier federation. Do not describe a carrier as integrated, certified or operational merely because a tracking-source value or adapter seam exists. Keep dispatch, shipment observation, delivery proof, buyer acceptance and order completion distinct.

### 3.4 Payment

**Preliminary disposition**
- Payment Core, canonical payment state and ledger: **KEEP**.
- Provider adapter registry and normalized verification boundary: **KEEP**.
- Frontend payment client/contract/projection: **KEEP** and continue exact source/test review.
- Additional Payment Core or provider-owned ledger: **DO NOT BUILD**.
- Public standalone payment service: **DEFER** until a concrete distribution/scale requirement justifies it.

**Current source evidence**
- `app/src/payments/contract.js` and `client.js` define a dedicated frontend contract and tenant-scoped API interaction with required idempotency keys on key mutation paths.
- `backend/lib/payments/provider-registry.js` normalizes provider adapters and capabilities, and states that provider implementations must not perform persistence; Payment Core owns state, ledger and reconciliation.
- `docs/GAP-1-PAYMENT-PRODUCTIZATION-ARCHITECTURE.md` keeps Payment Intent, Payment Evidence, Verification Result, Payment Decision and Ledger Result distinct.
- `PAYMENT_AUTHORITY_MAP.md` is explicitly marked as a historical audit; its old missing-frontend-module statements must not be used as current facts.

**Readiness caution**
An adapter contract, provider registration or local regression does not prove live external provider credentials, legal readiness, live verification, settlement reconciliation or production operation. Certify each provider and operation separately.

### 3.5 Platform authority and capability foundations

**Preliminary disposition**
- `app/src/platform/authority-registry.js`: **KEEP** as a declarative authority map.
- Existing capability contracts, authorization, audit, events and outbox: **REUSE** where their semantics fit.
- Universal instance registry/runtime: **DO NOT BUILD YET**.

**Current source evidence**
The platform authority registry explicitly says it is declarative: it does not execute, persist, authorize or replace domain authorities. It maps capability prefixes to existing authorities and forbids platform ownership of database, persistence, ledger, event store, broker, authorization, identity store, transaction engine and API gateway.

This is a valuable foundation, but a static domain authority map is not yet the full capability-instance declaration in the reference model. It does not by itself resolve native and external authorities by organization, legal entity, location, resource and business context.

**Recommended evolution**
Start with explicit configuration and authority declarations only for a validated hybrid use case (for example, different Inventory authorities by organization/location). Reuse existing organization, location, integration, authorization and audit records. Generalize only after multiple real instances prove the common requirements.

## 4. Cross-domain reuse opportunities already evidenced

| Existing foundation | Reuse leverage | Guardrail |
|---|---|---|
| Canonical authority registry | Shared capability-to-domain authority mapping | Declarative map is not execution or per-instance authorization. |
| Authorization and scoped tenant context | Consistent enforcement across experiences and operations | Preserve organization, location, actor and delegation scope. |
| Event/outbox and stable event identity | Offline command delivery, replay protection and cross-domain handoffs | Pending intent is not accepted domain truth. |
| Audit and evidence mechanisms | Traceable commercial and operational decisions | Evidence scope and issuer must remain explicit. |
| Provider adapter contracts | Replaceable external payment/carrier/ERP integrations | Provider adapter never becomes canonical domain authority. |
| Domain contracts and handoff projections | Compose Warehouse, Procurement, Logistics, Restaurant and other journeys | Projection is not a new record owner or lifecycle authority. |
| Existing localization/configuration foundations | Reuse across channels and markets | Country configuration does not replace jurisdiction-specific legal validation. |
| Regression and conformance scripts | Reuse negative, isolation, replay and lifecycle tests | Passing source tests are not device/deployment/production certification. |

## 5. Priority findings and sequence

### Priority 1 — Inventory bridge contract classification and reconciliation

The active Warehouse UI already uses the canonical command. The remaining task is not to rewrite all Inventory mutation paths indiscriminately. Classify callable bridge seams by supported product use, current entry-point wiring and regression purpose. Update stale declarations and tests as one controlled change. Only retain or modernize an executor when a real journey requires it; use an asynchronous command contract that makes queued/pending/accepted/rejected outcomes explicit. Do not alter the canonical server ledger or retrofit dormant seams into production without a product requirement.

### Priority 2 — Capability-instance pilot, not a registry project

Use a real context where two authorities must coexist (likely organization/location-scoped Inventory) to validate the minimum declaration fields. If no real participant/provider context requires hybrid authority yet, keep the instance contract as design guidance and do not add persistence.

### Priority 3 — Logistics external-provider proof

Only after selecting a real carrier/provider and its business context, define provider identity, event authentication, mapping, idempotency, freshness, delivery proof and reconciliation. Do not add a speculative generic carrier framework.

### Priority 4 — Reuse conformance suite

Build on existing regression conventions to test the same invariants across native and external instances: no conflicting writer, no cross-organization leakage, duplicate/reordered event safety, unknown outcome handling, and no false downstream completion.

## 6. Explicit non-decisions

This assessment does not:
- certify current runtime or production operation;
- authorize database migrations or data deletion;
- authorize provider activation or live payment execution;
- recommend microservices or a universal capability registry;
- declare current Sellify Logistics fully integrated with external carriers;
- declare current Inventory fully federated across external ERP systems;
- replace or supersede the existing Payment, Inventory, Procurement or Fulfillment authorities.

## 7. Assessment conclusion

**KEEP the proven domain authorities and shared foundations. ADAPT stale authority declarations and contracts after caller/dependency analysis. BUILD external federation only for validated provider contexts. Do not create a new universal runtime or duplicate domain authorities.**

The most efficient next implementation task is not a broad platform build: it is a tightly scoped Inventory authority-reference reconciliation, followed by a real capability-instance pilot only when a validated multi-authority use case exists.

**Certification status:** SOURCE REVIEWED (limited scope only; exact-symbol caller search performed, not exhaustive static call-graph analysis). Tests not executed in this assessment. DEPLOYMENT VERIFIED: not assessed. PRODUCTION OPERATIONAL: not assessed.
