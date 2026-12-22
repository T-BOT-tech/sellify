# Warehouse and Logistics Capability Activation and Reuse Audit

**Document type:** Product-first capability activation and cross-pack conformance audit  
**Version:** 1.0  
**Status:** Proposed; source-derived; no runtime changes authorized by this document  
**Source baseline:** `main` at `ecd78b2d3c3bc72c345a76ea51272b0b12a46ad9` (2026-12-21)  
**Scope:** Warehouse, Procurement receiving, Core Inventory, Core Fulfillment, Logistics and their cross-pack contracts

---

## 1. Purpose and decision method

This audit distinguishes product capability, reusable foundation, execution wiring, authorization, and evidence maturity. It does not treat a vertical pack manifest, exported contract, source assertion or regression fixture as proof that a complete user journey is operational.

Repository dispositions are **KEEP, ADAPT, REPLACE, REMOVE, QUARANTINE, BUILD**. The disposition applies to the specific capability or implementation seam, not automatically to an entire vertical.

Evidence labels:
- **Connected source path:** production source shows a user-facing entry point and a concrete call path.
- **Canonical backend path:** source shows a server endpoint/store authority.
- **Regression evidence:** a test or regression source asserts behavior; execution status is separately stated.
- **Declared only:** a contract/manifest/fixture describes a capability without proving an executable journey.
- **Operationally unverified:** source exists, but live deployment, real user behavior or production operation has not been established.

No runtime test was executed as part of this audit. The referenced regressions were inspected as source only.

## 2. Authority and reusable foundation

| Capability | Canonical responsibility | Reuse decision |
|---|---|---|
| Product identity and commercial records | Commerce | KEEP; verticals reference canonical products and orders |
| Physical stock, movements and balances | Core Inventory backend and `inventory_movements` | KEEP; one ledger and one canonical write boundary |
| Organization and location identity | Locations Core | KEEP; Warehouse bins remain distinct compatibility/storage detail |
| Procurement award, PO and receipt lifecycle | Procurement | KEEP; receiving UI is an entry surface, not a second receipt authority |
| Order and fulfillment lifecycle | Commerce / Core Fulfillment | KEEP; Warehouse and Logistics consume and coordinate |
| Courier assignment and delivery coordination | Existing Logistics + backend delivery assignment | KEEP/ADAPT; no second order, fulfillment, location, payment or inventory authority |
| Durable offline delivery | Shared command/event outbox and canonical replay | KEEP; provisional local intent must remain distinct from accepted server state |
| Audit evidence | Existing backend audit authority | KEEP; do not add a vertical audit store |

The common foundation is already present in the source: canonical Inventory movement APIs, Core Fulfillment transitions, delivery assignment APIs, organization locations, authorization and the shared outbox. The right direction is composition and configuration, not another Warehouse/Logistics database or generic workflow engine.

## 3. Warehouse findings

### 3.1 Connected product experience

The existing Warehouse tab is a real legacy product surface:
- `app/src/warehouse/ui.js` exposes inventory, receiving, locations and transactions subtabs.
- Inventory actions open stock-adjustment and stock-receipt modals.
- `saveStockAdjustModal()` and `saveReceiveModal()` call `recordCanonicalInventoryMovement()` from `app/src/warehouse/ledger.js`.
- The online client posts to `/tenants/:chatId/inventory/movements`; offline or transport-unknown work is enqueued as `inventory.movement.record` with a stable event ID.
- The UI shows a queued message for offline/unknown receipt rather than claiming canonical acceptance.
- Warehouse locations are read from Locations Core; legacy storage-bin labels remain a separate compatibility/UI concern.

**Classification:** Connected source path for basic stock adjustment and stock receipt; canonical backend boundary exists. This does not prove live production operation or a fully modeled Warehouse Receiving lifecycle record.

### 3.2 Procurement receiving is a distinct and stronger workflow

`app/src/warehouse/procurement-receiving.js` is a connected receiving surface for approved procurement-origin purchase orders:
- It reads canonical purchase orders and exposes only approved procurement-award POs.
- It requires the Procurement receipt-create permission in the UI and calls the existing canonical procurement receiving endpoint.
- It supports queued/unknown command recovery through the shared durable command outbox.
- The UI explicitly says Procurement owns the receipt record and Inventory owns physical stock/ledger authority.

This is the correct cross-domain pattern: **Procurement receipt lifecycle + Inventory physical movement**, not a Warehouse-owned duplicate PO/receipt ledger. UI permission checks are usability controls; server authorization remains authoritative.

**Classification:** Connected source path and canonical endpoint call; regression source exists for offline recovery. No live deployment or production-operation claim is made.

### 3.3 Warehouse vertical contracts are stale relative to the current canonical Inventory path

The vertical contracts `app/src/verticals/warehouse/inventory-contract.js` and `receiving-contract.js` still identify:
- `app/src/warehouse/inventory.js#applyStockChange` as the mutation authority;
- `app/src/warehouse/ledger.js#recordInventoryMovement` as the ledger authority;
- an injected synchronous `applyStockChange` as the execution seam.

That description conflicts with the newer canonical online/offline path used by the connected Warehouse UI and described in the shared Inventory command contract: `recordCanonicalInventoryMovement()` → backend Inventory endpoint or durable outbox replay → canonical backend append/ledger.

The vertical contract functions are not shown by the inspected production UI call path to be the active Warehouse receiving/adjustment execution path. Their presence and regression fixtures do not establish production reachability.

**Disposition: ADAPT** the Warehouse contract/bridge seam in a coordinated change. Do not merely change a string constant or make the legacy helper less restrictive. Preserve:
- Warehouse receiving and adjustment business intent;
- stable event identity and originating record references;
- Core Inventory server-side authorization and location scope;
- pending / accepted / rejected / unknown distinctions;
- exact replay and conflict behavior;
- audit traceability.

Do not describe this as a confirmed user-facing runtime defect. It is a stale authority contract and unproven execution seam until a production caller is demonstrated.

### 3.4 Warehouse scope and gaps

The Warehouse pack declares `StorageBin`, `Receiving` and `StockAdjustment`, but its pack boundary regression explicitly expects an empty route list. Existing legacy Warehouse UI is not the same thing as a separately activated vertical-pack route.

The basic receipt modal records a physical Inventory movement with optional stock-receipt reference and metadata. It does not, by itself, prove a richer Receiving lifecycle with partial receipts, discrepancy resolution, inspection/quarantine, put-away, bin allocation, lot/serial handling, expiry policy or receipt closure.

**Disposition:**
- **KEEP** connected inventory/receipt/adjustment UI and canonical Inventory foundation.
- **ADAPT** stale vertical Inventory contracts.
- **BUILD** richer receiving, inspection, put-away, bin/lot/serial and discrepancy journeys when their product requirements and owning domain lifecycle are specified.
- Do not infer those capabilities from the current pack entity list.

## 4. Logistics findings

### 4.1 Connected fulfillment and delivery-assignment paths

The inspected frontend source shows connected Logistics product paths:
- `app/src/logistics/fulfillment.js` calls canonical Core Fulfillment endpoints for order transitions.
- Offline or transport-unknown fulfillment transitions are queued through the shared command outbox with stable idempotency keys; the UI does not mark the transition complete without a canonical response.
- Delivery courier assignment and assignment transitions call backend APIs with idempotency keys.
- Delivery assignments are refreshed as canonical server projections.
- `app/src/logistics/ui.js` consumes the assignment functions and renders the Logistics workspace; `app/src/main.js` and `window-bridge.js` expose the relevant UI functions.
- Backend source and the delivery-assignment lifecycle regression describe canonical server-side assignment lifecycle, role checks, replay and audit behavior.

**Classification:** Connected source path for Core Fulfillment transitions and delivery assignment. The source demonstrates frontend-to-backend calls and durable fulfillment recovery. It does not establish live production deployment or physical courier operations.

### 4.2 Logistics is not yet a full dispatch and route-execution platform

The Logistics pack declares Courier, Route, Shipment, Delivery, Proof and Return as domain concepts, but the inspected contracts and integration regression explicitly preserve:
- `dispatch_implemented: false`;
- `route_implementation: false`;
- no `route-engine.js` or `dispatch-engine.js` implementation;
- Logistics coordination/projection over Core Fulfillment rather than a second fulfillment lifecycle.

The existing delivery-assignment workflow is not equivalent to a full dispatch optimizer, route planner, fleet/vehicle execution engine or live tracking platform. A tracking/proof/exception display projection is not proof that all corresponding capture, provider, event-ingress and lifecycle capabilities are implemented.

The source-level evidence supports a meaningful Logistics foundation and selected connected operations, not completion of the entire Logistics capability portfolio.

**Disposition:**
- **KEEP** canonical fulfillment transitions, delivery assignments, shared authorization, idempotency, audit and projection boundaries.
- **ADAPT** Logistics contracts where they overstate a domain capability relative to actual executable operations.
- **BUILD** dispatch planning/execution, route planning, courier/fleet capacity and availability, shipment lifecycle, tracking ingestion, proof capture/verification, exception/recovery and returns execution as distinct product journeys when specified.
- Preserve Core Fulfillment as the authority for order physical lifecycle and Inventory as the authority for stock consequences.

### 4.3 Provider execution boundary

Existing source audit material distinguishes provider callback normalization from actual authenticated HTTP ingress and durable callback receipt. It also records that the current provider-execution application only applies a limited delivered outcome through existing Core Fulfillment; accepted/in-progress/tracking/proof/failed/returned outcomes do not all have an implemented canonical application path in that bridge.

Therefore:
- a provider contract or callback normalizer is not a provider integration;
- a registered provider is not a configured or sandbox-certified provider;
- a tracking/proof projection is not verified provider evidence;
- do not introduce a second provider, shipment, proof or fulfillment authority.

**Disposition: BUILD/ADAPT** only against a selected provider's official contract, authentication model, callback requirements and test/sandbox access. Keep provider-specific execution behind the existing adapter boundary.

## 5. Cross-pack capability matrix

| Journey/capability | Product/source evidence | Authority | Current classification | Disposition |
|---|---|---|---|---|
| Basic stock receipt | Warehouse receive modal → canonical Inventory client | Inventory | Connected source path | KEEP |
| Stock adjustment | Warehouse adjustment modal → canonical Inventory client | Inventory | Connected source path | KEEP |
| Procurement PO receipt | Approved PO receiving UI → canonical Procurement API; offline outbox | Procurement receipt + Inventory movement | Connected source path | KEEP |
| Warehouse Receiving vertical bridge | Exported contract and injected legacy helper | Stale Inventory authority reference | Declared/tested contract; active production caller not established | ADAPT |
| Warehouse storage bins | Existing compatibility UI and Warehouse concept | Warehouse storage context; Locations Core for business locations | Existing source surface; full put-away lifecycle not established | ADAPT / BUILD |
| Core order fulfillment | Logistics UI → Core Fulfillment API | Core Fulfillment | Connected source path | KEEP |
| Courier assignment | Logistics workspace → canonical assignment API | Backend delivery assignment | Connected source path | KEEP |
| Dispatch planning/execution | Explicitly marked not implemented | Future Logistics capability, with Core Fulfillment boundary | Missing executable capability | BUILD |
| Route planning/optimization | Explicitly marked not implemented; no route engine | Future Logistics capability | Missing executable capability | BUILD |
| Tracking/proof/exception projection | Workspace projections exist | Existing order/fulfillment/proof sources | Projection evidence only; end-to-end capture/verification not established | ADAPT / BUILD |
| External carrier callback | Normalization/adapter foundations exist; ingress/application gaps documented | Existing provider adapter + Core Fulfillment | Partial foundation; provider operation unverified | BUILD |
| Returns execution | Contract and authority mapping exist; dispatch/route implementation remains false | Commerce cancellation + Logistics return + Inventory consequence | Contract-level / partial | BUILD / ADAPT |

## 6. Reusability-by-design decisions

1. Reuse the existing Inventory command and outbox for Warehouse, Procurement and future vertical stock consequences. Do not create a second Warehouse ledger.
2. Reuse Locations Core for business locations and scope. Keep storage-bin, zone, aisle, shelf and slot semantics as Warehouse-owned operational concepts where required; do not flatten them into generic locations.
3. Reuse Core Fulfillment for order physical-lifecycle transitions. Logistics owns coordination, assignment and operational evidence within explicit boundaries, not a second order/fulfillment state machine.
4. Reuse delivery assignment and courier membership/role foundations where they fit. Do not mistake assignment for dispatch, route optimization, fleet availability or provider integration.
5. Reuse shared outbox, idempotency, audit and authorization foundations. Keep offline commands provisional until canonical reconciliation.
6. Compose Procurement receipt + Inventory movement without merging their business records.
7. Generalize only after repeated cross-journey evidence; preserve genuinely different receiving, dispatch, shipment, proof and return semantics.

## 7. Authorization and safety gates

Before any new executable Warehouse or Logistics mutation:
- identify the owning business record and lifecycle trigger;
- resolve tenant, organization, location and actor from authenticated server context;
- use canonical Core authorization and operation-specific server permissions;
- validate physical product eligibility and location scope for Inventory consequences;
- preserve stable idempotency identity across retries and restarts;
- distinguish pending, accepted, rejected and unknown outcomes;
- ensure no local projection claims canonical acceptance prematurely;
- write audit evidence through the existing authority;
- cover cross-tenant, wrong-organization, wrong-location, unauthorized, duplicate, conflicting replay, offline/restart and delayed-response cases;
- verify the actual user-facing entry point, not only a helper or fixture.

No vertical authorization evaluator or alternate stock/fulfillment/dispatch authority should be introduced.

## 8. Evidence limitations and verification record

Source files inspected at the stated baseline include:
- `app/src/warehouse/ui.js`
- `app/src/warehouse/ledger.js`
- `app/src/warehouse/procurement-receiving.js`
- `app/src/verticals/warehouse/pack.js`
- `app/src/verticals/warehouse/inventory-contract.js`
- `app/src/verticals/warehouse/receiving-contract.js`
- `app/src/verticals/warehouse/fulfillment-boundary.js`
- `app/src/logistics/fulfillment.js`
- `app/src/logistics/physical-flow.js`
- `app/src/logistics/ui.js`
- `app/src/verticals/logistics/pack.js`
- `app/src/verticals/logistics/fulfillment-boundary.js`
- Logistics B2C/service delivery contracts and the cross-pack/integration regressions.

Regression sources inspected (not executed in this audit) include Warehouse pack and receiving/inventory contract regressions, Procurement offline recovery, Logistics operational-surface checks, Agriculture↔Warehouse↔Logistics composition checks, and the cross-pack integration matrix. Static source assertions prove only what they assert; they do not prove rendered interaction, deployed backend behavior or production operations.

This audit does not claim:
- a live production deployment or successful physical-device journey;
- full Warehouse Receiving/put-away or Logistics dispatch/route execution;
- a production carrier integration;
- live provider tracking/proof verification;
- that every declared vertical concept is executable.

## 9. Controlled next steps

1. Reconcile the Warehouse vertical Inventory contracts with the canonical Inventory API/outbox path in a separate reviewed change. First trace every caller and stale architecture/lint anchor; do not edit only the constant or bypass a guard.
2. Keep the connected Warehouse receipt/adjustment UI and Procurement receiving flow intact while the authority metadata is reconciled.
3. Trace the exact Logistics UI controls and backend authorization/transition paths for assignment and fulfillment; run their existing targeted regressions before changing runtime behavior.
4. Define separate product journeys for receiving/put-away, dispatch, route planning, tracking/proof, exceptions and returns. State which actor uses each, what record is created, what authority owns each transition and how offline/recovery behaves.
5. Select one provider only when official API/authentication/callback specifications and sandbox access are available; complete the adapter without moving Core Fulfillment authority.
6. Keep migration, production data, protected integrity hashes and unrelated active PR chains untouched unless a separately reviewed change demonstrates necessity.

---

**Governing conclusion:** Warehouse and Logistics already reuse important canonical foundations, and selected product paths are connected in source. The next step is not to replace either pack wholesale. Reconcile the stale Warehouse Inventory bridge, preserve Procurement/Inventory and Core Fulfillment authority boundaries, and build the genuinely missing Warehouse and Logistics journeys without narrowing Sellify's intended commerce and operational scope.
