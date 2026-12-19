# Batch C2 — Component-aware Fulfillment and Split Shipments

**Date:** 19 December 2026  
**Status:** C2.1 and C2.2 code passed their full CI validation. C2.3–C2.4 remain planned. C2.2 CI was run on code commit `1113317f41e0246b0733f2fb2f48e52ba26c47ae`; subsequent commits changed this document only.  
**Branch:** `batch3/fulfillment-batch-allocation-c22-20261219`  
**Dependencies:** PR #397 Catalog Identity Foundation and PR #398 Batch C1 Service Component Handoff

## Objective

Extend the existing Core Fulfillment and Logistics authorities to support component-level execution, partial quantities and multiple shipment/pickup groups for one canonical Commerce Order.

This is not a second Fulfillment engine. The current Order-level Fulfillment remains the parent authority; shipment batches are child execution units.

## Verified current constraints

- `fulfillments.server_order_id` is unique: one Core Fulfillment parent exists per canonical seller Order.
- There is no canonical `fulfillment_lines`, `fulfillment_items` or shipment-batch persistence model.
- The parent terminal transition calls `applyCoreFulfillmentInventoryConsequence`, which still aggregates quantities by Catalog item ID and therefore cannot distinguish two Order lines referencing the same Catalog product.
- C2.2 hardens the legacy parent-only Inventory consequence to honor accepted Order-line type and price-treatment snapshots: Services and `DISPLAY_ONLY` lines are excluded, while `INCLUDED` physical Products still consume stock. Split quantities remain the responsibility of C2.3 batch-specific consequences.
- Logistics delivery assignments are linked to the parent Fulfillment and the active-assignment uniqueness is scoped to that parent. Multiple simultaneous shipment groups for one Order are therefore not represented.
- The unified-fulfillment contract and physical-flow module are read projections, not mutation authorities.

## Canonical Order-line identity

### New Orders

- Accepted-Quote Orders carry the accepted Quote-line ID as `order_line_id`.
- Newly synchronized non-Marketplace seller Orders receive server-generated `order_line_id` values after the existing local-order idempotency lookup.
- New seller Order lines carry a server-derived `catalog_item_type` snapshot from the active Catalog identity.

### Legacy Orders

Historical accepted Order JSON must not be rewritten merely to add line identifiers.

C2.1 should introduce a tenant/organization-scoped sidecar identity map for legacy Order lines:

- Key each mapping by canonical Order plus stable line index.
- Store the generated `order_line_id` and a deterministic signature of the immutable line identity/commercial fields.
- On read, attach the sidecar ID only when the current line signature matches.
- If a line has moved or its signature no longer matches, fail closed rather than attach the wrong identity.
- Backfill must be retry-safe and leave the original `orders.order_json` bytes unchanged.
- New Orders continue to carry their IDs in the Order snapshot; the sidecar exists only for legacy compatibility and is not a second Order authority.

## Target model

### Parent Order Fulfillment

Keep the existing one-parent-per-Order constraint and existing legacy lifecycle. The parent becomes the aggregate compatibility projection when child batches exist.

### Fulfillment batches

A batch represents one shipment, pickup, collection or other independently executable group within the parent Fulfillment.

**C2.2 implemented scope:** a batch has an `OPEN` or `CANCELLED` state, a version, tenant/organization/order/parent references, immutable Order-line allocations, and durable create/cancel command identities. Multiple batches may exist for one Order and may be active concurrently. The first batch command may initialize the existing parent Fulfillment in `pending`; it does not advance the parent lifecycle.

**Later C2.3 scope:** batch-specific execution transitions, tracking/proof-of-delivery evidence and optional Logistics assignment. These are not implemented by C2.2.

### Batch lines

Each C2.2 batch line references one immutable `order_line_id` and records its exact allocated quantity in integer quantity units plus the accepted line precision and unit code.

- One Order line may be allocated across multiple batches.
- The sum of allocations in non-cancelled batches cannot exceed the accepted Order-line quantity; validation is serialized in a SQLite write transaction.
- A batch may contain multiple Order lines, but each Order line appears at most once in a batch.
- Only lines with a server-owned `catalog_item_type=product` snapshot are eligible; unknown line type fails closed.
- A batch may not contain a Service or `DISPLAY_ONLY` component.
- `INCLUDED` physical Product components remain fulfillable and require stock accounting even when their commercial price is zero.
- Cancelling an `OPEN` batch before parent execution releases its allocations. Cancellation is version-checked and idempotent.

## Inventory boundary

- Creating an Order or batch does not reserve or move stock.
- Packing, assigning a courier and entering transit do not create a SALE movement.
- Inventory movements occur only when the relevant physical batch allocation reaches its accepted terminal handoff state (delivery or pickup).
- Each movement is scoped to the exact batch-line allocation and Order line, with a stable idempotency event ID.
- Retrying a committed batch transition must not create another movement.
- Service lines remain owned by Service Booking.
- `DISPLAY_ONLY` Product lines must not create physical fulfillment or Inventory movement.
- Returns/reversals after a completed handoff use the existing Inventory/returns authority; cancelling a delivered batch must not silently reverse stock.

## Logistics boundary

- Logistics remains the authority for courier assignment, route/dispatch and delivery transitions.
- Extend the existing delivery-assignment model to support a nullable batch reference while retaining parent-level legacy assignments.
- Preserve one active assignment per shipment batch; permit separate active assignments for distinct batches of the same parent Order.
- Do not introduce a second route planner, courier authority or dispatch lifecycle.
- Batch proof/tracking must not be copied into independent, competing parent fields. The parent exposes a derived aggregate projection.

## Parent status projection

- Child batch states and batch-line outcomes are authoritative once batch mode is activated.
- Parent Order Fulfillment status is updated transactionally as a compatibility projection.
- Partial completion must be represented explicitly in the read model (quantities and per-line outcomes), without creating an independently editable duplicate parent lifecycle.
- Existing parent-only Fulfillment remains supported for legacy Orders with no batches.
- Once batches exist, parent-level transitions must not bypass child allocations or apply a second all-lines Inventory consequence.

## C2.3 source-backed Logistics and Inventory ownership map

The source audit identifies the existing authorities that C2.3 must extend rather than replace:

- **Core Fulfillment parent:** `fulfillments` remains one parent per canonical Order. `transitionOrderFulfillment` is the parent-only transition command and must continue failing closed whenever non-cancelled child batches exist.
- **Logistics assignment authority:** `delivery_assignments` owns courier assignment state (`ASSIGNED`, `ACCEPTED`, `OUT_FOR_DELIVERY`, `DELIVERED`, `REASSIGNED`, `CANCELLED`, `FAILED`). The existing active-assignment partial unique index is parent-Fulfillment scoped.
- **Durable Logistics idempotency:** `delivery_assignment_commands` is organization-scoped and keyed by command key. C2.3 should include the optional batch ID in command fingerprints and continue returning the original assignment for a replay.
- **Existing Logistics commands:** `assignDeliveryCourier`, `transitionDeliveryAssignment`, `selectDeliveryCourier` and `listDeliveryAssignments` are the canonical mutation/read paths. Courier workload selection already counts active assignment rows; batch assignments should remain in that same workload.
- **Existing Inventory authority:** `inventory_movements` is canonical. `applyCoreFulfillmentInventoryConsequence` currently posts one parent-level SALE per Catalog item. It must not be reused for a batch delivery because it would deduct all Order quantities and erase split-allocation boundaries.
- **Batch-specific Inventory consequence:** C2.3 should add a transaction-local consequence that iterates immutable `fulfillment_batch_lines`, uses integer quantity units/precision, and writes one idempotent SALE movement per batch line (event identity based on batch ID + batch-line ID). It must validate available stock at the batch's origin location and retain the Order-line reference in movement metadata.
- **Per-batch proof/tracking:** the existing parent `fulfillments.proof_json` cannot hold independent proof for multiple deliveries because proof is immutable once captured. C2.3 must store proof and tracking on the batch, while the existing Logistics assignment remains the courier lifecycle authority.
- **Assignment uniqueness:** extend `delivery_assignments` with an optional `fulfillment_batch_id`; retain one active parent assignment only for rows with no batch ID, and add one active assignment per batch. Reassignment history stays in the same table.
- **Cancellation boundary:** a batch may be cancelled only before delivery. A delivered batch cannot be silently cancelled or have its SALE reversed; returns/reversals remain in the existing Inventory authority.
- **Parent progress:** one delivered batch must not mark the entire Order delivered. Parent completion can be derived only when all fulfillable physical Order-line quantities are covered by delivered batch allocations; partial progress remains a read-model concern. C2.4 will expose per-line remaining/delivered quantities.
- **Service boundary:** Service components remain in Service Booking. Do not create a Service Booking or mutate its state from a physical batch delivery command.

C2.3 must not introduce a parallel courier lifecycle, a second Inventory ledger, a generic workflow engine, or a new event bus.

## Idempotency and audit

Reuse the existing Core Fulfillment command/audit patterns. Prefer extending the existing command boundary with an optional batch reference over creating a parallel generic command engine.

Every batch creation, allocation, transition, delivery assignment and Inventory consequence must be:
- tenant/organization scoped;
- location checked;
- version checked where state can race;
- idempotent under retry;
- audited with actor, device, parent Fulfillment, batch, Order line and quantity references.

## API direction

**C2.2 implemented routes:**

- `GET /tenants/:chatId/orders/:serverOrderId/fulfillment/batches`
- `POST /tenants/:chatId/orders/:serverOrderId/fulfillment/batches`
- `POST /tenants/:chatId/orders/:serverOrderId/fulfillment/batches/:batchId/cancel`

Create and cancel commands require `Idempotency-Key`; cancellation also requires `expectedVersion`. The existing parent read endpoint remains unchanged.

C2.3 will add batch transition and batch delivery-assignment commands. Existing parent-only Fulfillment transitions and courier assignments fail closed while an `OPEN` batch exists, preventing the parent all-lines Inventory consequence from bypassing child allocations.

## Required regression coverage

1. Migration/backfill of legacy Order-line identities is retry-safe and does not rewrite Order JSON.
2. Repeated/identical Catalog products on different Order lines receive distinct stable identities.
3. One Order line can be split across two batches without over-allocation.
4. Two batches for one Order can have independent active Logistics assignments.
5. One delivered batch posts Inventory movements only for its allocated physical quantities.
6. A retry after committed batch delivery does not post duplicate Inventory movements.
7. Remaining Order lines stay pending/partial after another batch completes.
8. `DISPLAY_ONLY` Product lines cannot be allocated or deducted.
9. `INCLUDED` physical Product lines can be fulfilled and accounted for.
10. Service lines are excluded from physical batches and remain traceable to Service Booking.
11. Batch cancellation before handoff creates no SALE movement; post-handoff return uses existing return authority.
12. Legacy parent-only Fulfillment behavior remains unchanged.
13. Marketplace fulfillment remains isolated.
14. Tenant, organization, location, authorization, version and audit boundaries are covered.

## Implementation sequence

- **C2.1 — implemented:** legacy Order-line identity sidecar and immutable read projection.
- **C2.2 — implemented and CI passed:** parent-child batch and batch-line persistence, exact quantity allocation and unit snapshots, cancellation, parent bypass protection, idempotent commands, authenticated API routes, and safe legacy parent Inventory treatment.
- **C2.3:** batch-scoped Logistics assignments/proof and per-allocation Inventory consequences.
- **C2.4:** operator workspace, Order-level progress projection and cross-pack read-model integration.

## C2.2 validation

[Sellify CI run 50511487881](https://github.com/T-BOT-tech/sellify/actions/runs/50511487881) passed all five jobs on code commit `1113317f41e0246b0733f2fb2f48e52ba26c47ae`.

- The Node 24 baseline completed 185 steps successfully, including the dedicated C2.2 store allocation regression and authenticated HTTP read/create/cancel regression.
- The Phase 13 workflow passed, including migration continuity and current source-hash checks.
- Logistics L18, Logistics exit certification and Phase 21 capacity evidence passed.
- The dedicated regressions cover exact decimal allocations and unit snapshots, over-allocation, Service/`DISPLAY_ONLY` exclusion, `INCLUDED` stock treatment, durable retries, cancellation/reallocation, parent lifecycle bypass prevention, no Inventory movement on allocation, safe legacy parent-only Inventory consequence, authenticated endpoints and tenant isolation.

These are temporary CI database results. They do not constitute a representative production database backup/migration/restore rehearsal.

## C2.1 validation

[Sellify CI run 50507728397](https://github.com/T-BOT-tech/sellify/actions/runs/50507728397) passed all five jobs on code commit `bafe92110cd16328e2aab3d1834b5bbf40e49072`.

- The Node 24 baseline completed 183 steps successfully, including the dedicated legacy Order-line migration/retry regression and GAP-2 production-readiness assertions for migrations 99 and 100.
- The Phase 13 workflow passed, including historical 13.11.20/13.11.21 continuity, the 13.11.22 current source-hash gate and Service Booking operator browser regression.
- Logistics L18, Logistics exit certification and Phase 21 capacity evidence passed.

The regression confirms identical legacy lines receive distinct IDs; Order JSON remains byte-for-byte unchanged; partial backfill retry preserves committed identities; and a changed line signature fails closed. These are temporary CI database results, not a representative production backup/migration/restore rehearsal.

## Release gate

This branch is stacked on PR #398, which itself depends on PR #397. All PRs remain draft/unmerged. No production migration, database operation or deployment is authorized by this design document.

Migration rehearsal must use a representative production database copy with backup and restore verification. Temporary CI databases are not a substitute.
