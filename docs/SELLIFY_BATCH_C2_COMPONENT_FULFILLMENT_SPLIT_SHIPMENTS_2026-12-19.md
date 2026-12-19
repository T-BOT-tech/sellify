# Batch C2 — Component-aware Fulfillment and Split Shipments

**Date:** 19 December 2026  
**Status:** C2.1 legacy Order-line identity foundation implemented; CI passed on code commit `bafe92110cd16328e2aab3d1834b5bbf40e49072` (run 50507728397). C2.2–C2.4 remain planned.  
**Branch:** `batch3/fulfillment-batches-20261219`  
**Dependencies:** PR #397 Catalog Identity Foundation and PR #398 Batch C1 Service Component Handoff

## Objective

Extend the existing Core Fulfillment and Logistics authorities to support component-level execution, partial quantities and multiple shipment/pickup groups for one canonical Commerce Order.

This is not a second Fulfillment engine. The current Order-level Fulfillment remains the parent authority; shipment batches are child execution units.

## Verified current constraints

- `fulfillments.server_order_id` is unique: one Core Fulfillment parent exists per canonical seller Order.
- There is no canonical `fulfillment_lines`, `fulfillment_items` or shipment-batch persistence model.
- The current parent terminal transition calls `applyCoreFulfillmentInventoryConsequence`, which aggregates product quantities by Catalog item ID. It cannot distinguish two Order lines that reference the same Catalog product.
- The current Inventory consequence uses Catalog item type to skip Services but does not exclude `DISPLAY_ONLY` Product components.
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

A batch owns:
- its own status and version;
- its own tracking and proof-of-delivery evidence;
- its own optional Logistics delivery assignment;
- its allocated Order lines and quantities;
- its own idempotent create/transition commands.

Multiple batches may exist for one Order and may be active concurrently.

### Batch lines

Each batch line references one immutable `order_line_id` and records its allocated quantity and outcome.

- One Order line may be allocated across multiple batches.
- The sum of active/fulfilled allocations must never exceed the accepted Order-line quantity.
- A batch may contain multiple Order lines.
- A batch may not contain a Service or `DISPLAY_ONLY` component.
- `INCLUDED` physical Product components remain fulfillable and require stock accounting even when their commercial price is zero.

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

## Idempotency and audit

Reuse the existing Core Fulfillment command/audit patterns. Prefer extending the existing command boundary with an optional batch reference over creating a parallel generic command engine.

Every batch creation, allocation, transition, delivery assignment and Inventory consequence must be:
- tenant/organization scoped;
- location checked;
- version checked where state can race;
- idempotent under retry;
- audited with actor, device, parent Fulfillment, batch, Order line and quantity references.

## API direction

Proposed route family (final paths must follow existing route conventions after implementation audit):

- `POST /tenants/:chatId/orders/:serverOrderId/fulfillment/batches`
- `POST /tenants/:chatId/orders/:serverOrderId/fulfillment/batches/:batchId/transition`
- `POST /tenants/:chatId/orders/:serverOrderId/fulfillment/batches/:batchId/delivery-assignment`
- Existing Fulfillment read endpoint returns parent, batches, allocations and per-line outcomes.

Existing parent-only routes remain compatible for Orders without batches. They must fail closed if a parent transition would bypass active child batches.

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
- **C2.2:** parent-child batch and batch-line persistence, allocation validation and idempotent commands.
- **C2.3:** batch-scoped Logistics assignments/proof and per-allocation Inventory consequences.
- **C2.4:** operator workspace, Order-level progress projection and cross-pack read-model integration.

## C2.1 validation

[Sellify CI run 50507728397](https://github.com/T-BOT-tech/sellify/actions/runs/50507728397) passed all five jobs on code commit `bafe92110cd16328e2aab3d1834b5bbf40e49072`.

- The Node 24 baseline completed 183 steps successfully, including the dedicated legacy Order-line migration/retry regression and GAP-2 production-readiness assertions for migrations 99 and 100.
- The Phase 13 workflow passed, including historical 13.11.20/13.11.21 continuity, the 13.11.22 current source-hash gate and Service Booking operator browser regression.
- Logistics L18, Logistics exit certification and Phase 21 capacity evidence passed.

The regression confirms identical legacy lines receive distinct IDs; Order JSON remains byte-for-byte unchanged; partial backfill retry preserves committed identities; and a changed line signature fails closed. These are temporary CI database results, not a representative production backup/migration/restore rehearsal.

## Release gate

This branch is stacked on PR #398, which itself depends on PR #397. All PRs remain draft/unmerged. No production migration, database operation or deployment is authorized by this design document.

Migration rehearsal must use a representative production database copy with backup and restore verification. Temporary CI databases are not a substitute.
