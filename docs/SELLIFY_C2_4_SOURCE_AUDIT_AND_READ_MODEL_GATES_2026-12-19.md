# Sellify C2.4 — Source Audit and Read-Model Gates

Date: 19 December 2026

Branch: `batch3/fulfillment-batch-workspace-c24-20261219`

Base: C2.3 certified head `1dd3574c2e88c1fbd57e32ed75ace1d44a4b644e` (draft PR #401).

## 1. Verified existing authorities and reusable capability

### Backend
- `fulfillment_batches` and `fulfillment_batch_lines` are created by C2.2 migration 101.
- `fulfillmentBatchFromRow` in `backend/lib/store-sqlite.js` already returns batch identity, location, version, exact allocated units/precision, lines and the latest canonical `delivery_assignments` projection.
- `getOrderFulfillmentBatches(chatId, serverOrderId)` provides the per-Order batch read; C2.4 adds `listFulfillmentBatches(chatId, actor, filters)` and `GET /tenants/:tenant/fulfillment-batches` for the bounded tenant/location-scoped workspace collection.
- `listDeliveryAssignments(chatId, actor, filters)` deliberately defaults to parent assignments (`batch_id IS NULL`) and only supports an explicit single-batch filter. Do not broaden its default or make parent callers accidentally consume batch assignments.
- `getOrganizationLocation`, `requireAuthorization`, `getTenant`, `getOrderFulfillment` and the C2.3 batch assignment routes already provide reusable tenant/location/auth boundaries.
- `orderFromRow` resolves immutable Order-line IDs from the accepted Order snapshot. Batch line labels should be enriched from this snapshot, not copied from mutable Catalog or Pricing records.
- `delivery_assignments` remains the sole Logistics assignment authority. The latest assignment projection prioritizes active rows, then the latest terminal attempt.

### Frontend
- `app/src/logistics/fulfillment.js` owns the existing parent delivery-assignment client state and mutation path.
- The module already imports and uses `enqueueCommand` and `flushCommandOutbox` from `app/src/sync/outbox.js` for Core Fulfillment transitions.
- The outbox already exposes `enqueueCommand`, `getPendingCommands`, `getFailedCommands`, `flushCommandOutbox` and `retryCommand`; it is the only local command queue.
- `app/src/logistics/ui.js` owns the existing Logistics tab, dispatch controls, courier actions, refresh and browser event delegation.
- `app/src/verticals/logistics/workspace-projection.js` is explicitly a read-only projection and currently maps at most one parent assignment per Order. It must be extended to model multiple batch work items without making a second assignment authority.
- `app/src/verticals/logistics/workspace-contract.js` maps existing contextual roles to views; the batch work should compose into existing dispatch/tracking/proof/exception views rather than add a parallel workspace.
- Phase 13.10.24 projection and browser regressions are the compatibility baseline.

## 2. Confirmed gaps

1. The tenant/location-scoped batch collection read is now implemented, avoiding N+1 per-Order fetches. Its remaining evidence gap is that batch-line responses do not yet include the matching Inventory ledger movements needed by the progress projection to verify delivery.
2. The current Logistics workspace receives parent-only assignments and uses a single `assignmentFor(order)` match. It cannot render multiple batches for one Order.
3. The current parent Order cards would continue to show parent Fulfillment state for batch-managed Orders, which would misrepresent component progress if batch cards were simply appended.
4. The current assignment client functions call the parent route directly and do not expose batch-specific commands.
5. The existing outbox is reusable, but Logistics assignment commands are not yet queued/reconciled through it. A local queued action must remain distinct from server-accepted assignment state.

## 3. Implementation gates

- Validate the implemented tenant-scoped `listFulfillmentBatches` projection and collection route, including unassigned batches, role/location/courier isolation, bounded results and accepted Order-line enrichment. Do not add a second endpoint.
- Enrich its batch-line read projection with the exact canonical Inventory ledger movements keyed by the stable C2.3 batch-line SALE event IDs. Keep this a read-only join/projection over Inventory's existing ledger, not a new evidence store or stock authority.
- Reuse `fulfillmentBatchFromRow`, `orderFromRow`, `getOrganizationLocation`, `requireAuthorization` and C2.3 batch assignment APIs.
- Derive execution status from the latest canonical Logistics assignment. Do not add columns or mutate batch status.
- For couriers, filter to the current assignment's courier user ID and authorized location scopes; a historical reassigned row must not make a former courier's batch visible.
- Enrich batch-line labels from the immutable accepted Order snapshot using `order_line_id`. Never use a live Catalog name/price as a replacement for accepted commercial facts.
- Keep parent-only `listDeliveryAssignments` behavior unchanged. Batch work items are supplied by the batch projection.
- Extend the existing workspace projection and UI; suppress parent-level delivery cards only for delivery Orders with active batches.
- Generalize existing assignment command helpers for parent and batch scopes. Use the existing outbox, not a second queue.
- Queued/unknown command state is a local synchronization overlay only. It cannot mutate canonical status or be shown as server acceptance.
- Reconcile by replaying the same idempotency key and reading the canonical batch/assignment endpoint.
- Preserve the C2.3 expected-version, proof, audit, Inventory and parent-isolation invariants.

## 4. Tests required before a draft PR is considered implementation-complete

- Store/read projection regression: unassigned, assigned, multiple batches per Order, accepted Order-line labels, cancelled filtering, limit, location, courier, former-courier isolation and tenant isolation.
- HTTP regression: authorization, location scope, tenant isolation, courier scope and no mutable Catalog/Pricing substitution.
- Workspace projection regression: multiple batches per Order, unresolved Order, parent-card suppression, parent-only compatibility, unassigned/failed/delivered counts.
- Outbox regression: offline queue, reload persistence, idempotent replay, unknown response, stale-version 409, permanent 4xx, and canonical refresh.
- Browser regression: dispatcher assignment, courier accept/start/complete, proof, reassignment, offline queued indicator and reconnect reconciliation.
- Existing Phase 13.10.24, C2.3, Logistics, Inventory, Service Booking and Commerce regressions must pass.

## 5. Safety and release boundary

This is a sequential dependent branch, not a parallel implementation. C2.4 is based on the C2.3 certified head. No merge, production migration, deployment or production data change is authorized or performed.
