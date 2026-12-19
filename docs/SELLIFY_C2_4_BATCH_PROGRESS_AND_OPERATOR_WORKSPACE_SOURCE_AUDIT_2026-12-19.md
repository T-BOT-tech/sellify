# Sellify C2.4 — Batch Progress and Operator Workspace Source Audit

Date: 2026-12-19  
Repository: `T-BOT-tech/sellify`  
Audit base: C2.3 PR #401 head `1dd3574c2e88c1fbd57e32ed75ace1d44a4b644e`  
Status: Source-backed implementation gate; not a merge or production-readiness certification.

## 1. Purpose and boundary

C2.4 should make parent-child Fulfillment progress understandable and operable from the existing Logistics workspace. It must project canonical Order-line allocations, Fulfillment batches, Logistics assignments/proof, and Inventory ledger consequences. It must not create a second Order, Fulfillment, Logistics, Inventory, proof, event, or audit authority.

The parent Fulfillment is not a roll-up command target for batch execution. A batch delivery does not advance the parent status or parent proof. Order acceptance does not imply reservation, assignment, delivery, or completion. A product allocation is only one component of an Order; Service Booking and other domain requests remain independently owned.

## 2. Source-backed current state

### 2.1 Canonical persistence and read model

- `backend/lib/store-sqlite.js` migration 101 owns `fulfillment_batches`, `fulfillment_batch_lines`, and durable `fulfillment_batch_commands`.
- Migration 102 extends the existing `delivery_assignments` table with nullable `batch_id` and batch-scoped proof. Existing NULL `batch_id` rows remain parent-scoped.
- `getOrderFulfillmentBatches(chatId, serverOrderId)` reads batches for one canonical Order and maps them through `fulfillmentBatchFromRow`.
- `fulfillmentBatchFromRow` currently projects batch identity, parent Fulfillment, tenant/location, allocation status/version, immutable line allocations and the latest Logistics assignment (including status, version and proof).
- `createFulfillmentBatch` validates canonical Order-line identity, physical Product type, price treatment, quantity precision, location and cumulative allocation under `BEGIN IMMEDIATE`. Allocation itself does not reserve or move Inventory.
- `cancelFulfillmentBatch` is allowed only before Logistics commitment and parent execution; it releases the allocation by changing the batch to CANCELLED.
- `transitionDeliveryAssignment` is the canonical Logistics transition. A batch DELIVERED command appends exact batch-line SALE movements through the existing Inventory writer in the same SQLite transaction. The parent Fulfillment status/proof and parent all-lines Inventory consequence are not changed.
- Batch assignment terminal states remain in `delivery_assignments`; the batch allocation itself remains OPEN. This is intentional ownership separation, not a missing batch terminal transition.

### 2.2 Existing HTTP surface

- `GET/POST /tenants/:tenant/orders/:order/fulfillment/batches` reads or creates batch allocations.
- `POST /tenants/:tenant/orders/:order/fulfillment/batches/:batch/cancel` cancels an eligible uncommitted batch.
- `GET/POST/PATCH /tenants/:tenant/orders/:order/fulfillment/batches/:batch/delivery-assignment` reads, assigns, and transitions a batch-scoped Logistics assignment.
- `GET /tenants/:tenant/delivery-assignments` deliberately defaults to parent-scoped assignments (`batch_id IS NULL`). It is not a batch workload endpoint.
- C2.4 now adds `GET /tenants/:tenant/fulfillment-batches`, backed by `listFulfillmentBatches`, with location, current-courier, execution-status and bounded-limit filters. It is a tenant/location-authorized collection read for delivery batches; the per-Order endpoint remains canonical for one Order.
- The collection read enriches batch lines from accepted Order snapshots, returns the latest Logistics assignment, and attaches canonical Inventory movements by the stable C2.3 event IDs in bounded bulk queries (chunked event-ID reads, not per-Order/per-line requests). The returned movement projection includes organization, location, Product, quantity, movement type, reference and parsed metadata.
- The collection projection is now suitable for the read-only progress verifier. The verifier must check exact accepted precision, stable event identity, assignment lineage, batch-line/Order-line/Product/location identity and movement quantity before marking a line DELIVERED_VERIFIED.
- Parent delivery-assignment routes remain NULL-scoped and must not return batch assignments.

The current API can therefore retrieve a batch list per Order, but there is no tenant/location-scoped aggregate batch-workload read endpoint.

### 2.3 Existing operator experience

- `app/src/logistics/ui.js` owns the existing Logistics tab and renders role-aware manager, dispatcher, courier and viewer experiences.
- `app/src/logistics/fulfillment.js` remains the frontend binding for canonical parent Fulfillment and Logistics assignment APIs and now also binds the tenant/location batch collection plus existing batch-scoped Logistics assignment routes.
- `app/src/verticals/logistics/workspace-contract.js` maps contextual roles to dispatch, tracking, proof, exceptions, workload and my-assignments views. It remains presentation composition only.
- `app/src/verticals/logistics/workspace-projection.js` now combines parent-only Order/assignment records with distinct batch work items and imports the existing `fulfillment-batch-progress.js` verifier; it does not create another lifecycle.
- `app/src/verticals/logistics/fulfillment-batch-progress.js` is the read-only exact-unit projection. It aggregates accepted physical Order-line quantities, batch allocations, verified Inventory SALE evidence and exceptions. It does not claim overall Order completion.
- The existing Logistics UI now fetches the batch collection, renders distinct batch cards and per-line evidence states, and shows aggregate physical progress only where the viewer has complete authorized Order-line scope. Courier views remain limited to their assigned batch lines.
- Batch assignment and transition commands reuse the existing durable outbox, retain idempotency keys, remain visibly QUEUED/UNKNOWN until server reconciliation, retry transient 408/429/5xx/network failures, and preserve permanent failures for operator review. A tenant-scoped cached batch projection supports offline restart without treating queued work as accepted.
- Existing parent assignment behavior remains parent-scoped; batch assignments are rendered only from the batch collection. The C2.4 projection, store, HTTP and browser regressions are being extended on this branch; full CI validation remains a release gate.

## 2.4 Current branch implementation status

The current C2.4 branch implements the following over the existing C2.2/C2.3 authorities:

- A tenant/location-scoped batch collection read, with current-courier filtering and bounded results.
- Bulk canonical Inventory movement evidence attachment using the stable batch-line SALE event IDs; no second Inventory store or per-line API.
- Exact physical batch progress projection, including DELIVERED_VERIFIED, partial delivery, exceptions and UNKNOWN_OR_INCONSISTENT states.
- A role-aware extension of the existing Logistics workspace. Batch allocation status and Logistics execution status remain distinct.
- Tenant-scoped cached batch read state and durable outbox command overlays; queued commands are never represented as server acceptance.
- Regression coverage is being extended for the collection read, role/location isolation, projection lineage, offline command retry and UI behavior. The branch is not yet certified until its full CI and source-hash gates pass.

The source audit was written before these C2.4 changes landed. The bullets in Sections 2.2 and 2.3 above describe the current branch implementation, not a claim that CI has passed.

## 3. Required C2.4 behavior

### 3.1 Aggregate progress projection

For each canonical Order line eligible for physical fulfillment, project:

- accepted Order-line identity, Catalog Product identity, accepted unit and quantity precision;
- allocated quantity across non-cancelled child batches;
- quantity with verified delivery evidence;
- remaining unallocated quantity;
- current batch and Logistics assignment states;
- unresolved/exception quantities and any inconsistent evidence.

The projection must distinguish at least:
- NOT_ALLOCATED;
- ALLOCATED / awaiting assignment;
- ASSIGNED;
- ACCEPTED;
- OUT_FOR_DELIVERY;
- DELIVERED_VERIFIED;
- EXCEPTION / REASSIGNMENT_REQUIRED;
- UNKNOWN_OR_INCONSISTENT.

Use exact integer quantity units and the accepted precision; do not aggregate through lossy floating-point arithmetic. A cancelled batch releases its allocation. An allocation with a failed/cancelled/reassigned Logistics assignment is not automatically free for reallocation: current assignment history and canonical exception/reassignment rules must be inspected and represented truthfully.

### 3.2 Inventory verification

A Logistics assignment status of DELIVERED is only valid because C2.3 commits the Inventory movements atomically with that transition. C2.4 should still make the read model auditable by reconciling each expected stable event identity:

`fulfillment-batch-sale:<batch-id>:<batch-line-id>`

against the canonical Inventory ledger. Verify organization, location, Product, batch, batch line, Order line, movement type, exact quantity and command lineage. Missing, duplicate or mismatched evidence must surface as UNKNOWN_OR_INCONSISTENT, never silently as delivered. Inventory remains the sole stock authority; do not add a second delivery balance.

### 3.3 Parent and component semantics

- Do not set parent Fulfillment to delivered merely because one or all batches have DELIVERED assignments.
- Do not write batch proof into parent Fulfillment proof.
- Do not infer Service Booking completion from physical Product delivery.
- Do not infer payment/settlement, customer acceptance, returns or other component completion from Logistics delivery.
- The UI may display a derived physical-product progress summary, but it must label it as a projection and retain per-component facts.
- A future Order-level aggregate may report component progress only when every relevant domain supplies its own canonical state. C2.4 must not invent that universal lifecycle.

### 3.4 Operator workspace

Extend the existing Logistics workspace rather than creating a separate app or lifecycle:
- dispatchers/managers: inspect batches, remaining allocation, unassigned batches, active assignments and exceptions; create allocations where authorized; assign/reassign through existing commands;
- couriers: see only batch assignments within their existing organization/location scope and act only on their own assignments;
- viewers: read only the progress/evidence allowed by existing authorization;
- show Order and Order-line lineage, location, quantity/unit, courier, assignment state, proof reference, and Inventory verification state;
- show stale versions, denied actions, failed commands and unknown network outcomes explicitly;
- refresh/reconcile from server facts; do not claim an offline command was accepted or completed.

Reuse existing role/permission checks. Client-side role visibility is not authorization.

## 4. Recommended implementation shape

1. Add a tenant/location-scoped read model for active and terminal batch work, or extend existing canonical read responses with an explicitly named batch progress projection. Prefer the smallest query surface that can return all relevant batches for the operator workspace without N+1 per-Order fetches.
2. Build the projection from existing Order, Fulfillment Batch, Logistics assignment and Inventory ledger records. Keep it read-only and deterministic.
3. Add an existing-workspace frontend module for batch rendering/actions and integrate it into `app/src/logistics/ui.js`. Keep parent-only flows intact.
4. Reuse existing batch create/cancel and batch assignment endpoints. Add no mutation endpoint unless a concrete gap is demonstrated.
5. Add focused store, authenticated HTTP, projection, browser and cumulative regression coverage. Update source-hash manifests accurately if their tracked inputs change.

No new canonical tables are expected for C2.4 unless source-backed invariants prove an unavoidable persistence gap. No new lifecycle engine, event bus, inventory authority, or generic workflow should be introduced.

## 5. Acceptance and adversarial tests

- split one accepted Order line across multiple batches and aggregate exact decimal units;
- reject over-allocation, wrong Order-line/Product mapping, wrong tenant/location and stale versions;
- cancelled batch releases allocation; committed batch cannot be cancelled;
- multiple batches can be assigned to independent couriers and each courier sees only authorized scope;
- failed/cancelled/reassigned assignments remain visible as exceptions and are not double-counted as delivered;
- batch DELIVERED plus exact Inventory SALE ledger evidence produces DELIVERED_VERIFIED;
- missing, duplicate, wrong-quantity, wrong-Product, wrong-location or wrong-line movement evidence produces UNKNOWN_OR_INCONSISTENT;
- lost responses and idempotent retries do not duplicate assignments, proof or Inventory movements;
- parent Fulfillment status/proof remain unchanged after batch delivery;
- Service, DISPLAY_ONLY and non-physical components are not counted as physical batch progress;
- UI shows partial allocation, partial delivery, unresolved and completed physical-product progress without falsely completing the overall Order;
- role/location isolation is enforced server-side and reflected in the browser experience;
- legacy parent-only Logistics behavior remains unchanged.

## 6. Scope and release gates

C2.4 is a read-model and operator-experience extension over C2.2/C2.3. It is not permission to merge stacked PRs, run production migrations, or deploy. PR #397–#401 remain dependencies in the existing stack. Validate against the exact branch head and full CI; preserve draft status until review. Production backup/migration/restore rehearsal and explicit release approval remain separate gates.
