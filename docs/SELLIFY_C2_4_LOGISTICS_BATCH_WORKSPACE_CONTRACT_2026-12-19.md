# Sellify C2.4 — Logistics Batch Workspace and Offline Command Contract

Date: 19 December 2026

Status: proposed implementation contract; source audit is required before runtime changes.

Depends on: C2.3 batch-scoped Logistics execution (draft PR #401), which itself depends on C2.2 Fulfillment batch allocation (draft PR #400).

## 1. Objective

Expose the C2.2/C2.3 batch execution model in Sellify's existing Logistics workspace. Dispatchers must see every eligible delivery batch, including unassigned batches; couriers must see only batches currently assigned to them; operators must be able to assign, reassign, accept, dispatch, complete and inspect proof using the existing C2.3 commands.

The workspace must not create another delivery lifecycle or infer parent Order completion from a single batch.

## 2. Canonical authority boundaries

- Commerce Order remains the accepted commercial snapshot and owns Order-line identity.
- Fulfillment batches remain the allocation authority for exact Order-line quantities.
- Logistics remains the assignment, courier, transition and delivery-proof authority.
- Inventory remains the stock and movement authority.
- The workspace and its API response are read-only projections over these existing authorities.
- The existing durable offline outbox remains the only local command persistence authority.
- No new event bus, queue engine, assignment table, proof store, shipment lifecycle or universal fulfillment state machine is permitted.

## 3. Tenant-scoped batch list projection

Add a read-only collection endpoint:

`GET /tenants/:tenant/fulfillment-batches`

The endpoint returns non-cancelled batches by default, with:
- batch identity, version, location and allocation status;
- exact batch-line IDs, Order-line IDs, Catalog item IDs, allocated quantity units, precision and unit code;
- display labels derived from the immutable accepted Order-line snapshot, never from mutable Catalog/Pricing state;
- minimal Order and parent Fulfillment context needed by the Logistics workspace;
- the latest canonical Logistics assignment projection, including courier, status, assignment version and proof reference;
- a derived `executionStatus` projection (`UNASSIGNED`, `ASSIGNED`, `ACCEPTED`, `OUT_FOR_DELIVERY`, `DELIVERED`, `FAILED`, or the explicitly mapped prior-attempt state).

The stored Fulfillment batch status remains `OPEN` or `CANCELLED`. `executionStatus` is a view-model field only; it must never be persisted as a second lifecycle.

Filtering must support location, current courier, execution status and a bounded page size. Tenant, organization, location and courier scope must be enforced server-side. Courier results must be restricted to batches whose current canonical assignment belongs to that courier; historical reassigned rows must not leak to the former courier.

The existing per-Order batch endpoint remains canonical for an individual Order. The new collection endpoint is a workspace projection, not a second batch authority.

## 4. Workspace behavior

Extend the existing Logistics workspace and its existing projection module.

- Render one distinct work item per delivery batch, even when multiple batches belong to the same Order.
- Show the exact allocated Order lines and quantities, customer/destination/schedule context where available, current courier, assignment status, proof and exception information.
- Show unassigned batches to authorized dispatchers.
- Show only currently assigned batches to couriers.
- Preserve existing parent-only delivery cards for Orders without batches.
- Suppress the misleading parent-level pending/delivered card for a batch-managed delivery Order; show its batch work items instead.
- Preserve unmatched batch records when the local Order projection is absent. Do not invent customer, item, destination or fulfillment facts.
- Keep pickup and Service Booking lifecycles separate. Only eligible delivery batches belong in the Logistics courier execution view.
- A delivered batch does not imply that the parent Fulfillment or entire Order is complete. Multiple batches and other domain components must remain independently visible.

## 5. Commands and offline behavior

Reuse the C2.3 batch assignment routes:
- `POST /tenants/:tenant/orders/:order/fulfillment/batches/:batchId/delivery-assignment`
- `PATCH /tenants/:tenant/orders/:order/fulfillment/batches/:batchId/delivery-assignment`

Generalize the existing parent/batch client command path rather than maintaining separate implementations.

Use the existing durable outbox:
- `delivery.assignment.assign` for assignment creation;
- `delivery.assignment.transition` for assignment transitions;
- `aggregateType=fulfillment_batch` and the immutable batch ID for batch commands;
- idempotency keys bound to tenant, Order, batch, assignment/action and expected version;
- the exact C2.3 expected assignment version and proof payload.

Offline or transport-unknown commands must display as QUEUED/UNKNOWN — NOT SERVER-ACCEPTED. The UI must not optimistically advance canonical assignment or batch status. Reconnect/retry uses the same idempotency key, then refreshes the canonical batch/assignment projection. Permanent 4xx/stale-version failures remain visible for operator resolution; they are not silently retried with changed intent.

Delivery proof can be queued only when its reference is durable and server-addressable. A local device URI must not be presented as uploaded evidence.

## 6. Acceptance gates

1. Collection read returns assigned and unassigned batches, with exact immutable Order-line enrichment.
2. Tenant, organization, location and courier isolation; former couriers cannot see reassigned batches.
3. Multiple batches for one Order render as distinct cards without a duplicate parent delivery card.
4. Parent-only Orders retain existing behavior.
5. Batch assignment and transitions use only C2.3 routes and canonical Logistics commands.
6. Offline assignment and transition commands persist through the existing outbox, survive reload, replay idempotently and reconcile to server state.
7. Queued/unknown/failed UI states never claim server acceptance.
8. A batch delivery does not mark the parent Fulfillment or Order complete.
9. Proof, tracking and exceptions remain linked to the exact batch/assignment.
10. Existing Logistics, Service Booking, Inventory, Commerce and Phase 13 workspace regressions remain green.

## 7. Explicit non-goals

- No new database migration is planned unless source audit proves one is required.
- No new batch or delivery status machine.
- No parent Fulfillment or Commerce Order lifecycle changes.
- No stock mutation in the UI.
- No new inventory ledger or logistics command table.
- No microservices or event bus.
- No production migration, deployment or merge authorization is implied by this contract.
