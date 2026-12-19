# C2.3 — Source audit and implementation blockers

Date: 2026-12-19
Audited baseline: `batch3/fulfillment-batch-allocation-c22-20261219` (C2.2 PR #400 source).
C2.3 branch: `batch3/fulfillment-batch-execution-c23-20261219`.

This is a source-grounded audit record. It does not claim C2.3 runtime behavior exists.

## Confirmed implementation facts

### Logistics assignment storage

- Migration 43 originally created `delivery_assignments` with a required `fulfillment_id` and one row per Fulfillment.
- Migration 44 rebuilt the table to retain assignment history and added the partial unique index `idx_delivery_assignments_active_fulfillment` on `fulfillment_id` for active statuses `ASSIGNED`, `ACCEPTED`, and `OUT_FOR_DELIVERY`.
- Migration 71 added durable `delivery_assignment_commands` keyed by `(organization_id, command_key)`; the record stores Order ID, semantic fingerprint, result assignment ID and timestamp.
- The current table has no batch reference. Existing active uniqueness therefore prevents two simultaneous active assignments for batches sharing one parent Fulfillment.


## Runtime implementation added — pending CI validation

The C2.3 implementation is now present on `batch3/fulfillment-batch-execution-c23-20261219`. It extends the canonical Logistics authority and does not introduce a separate batch delivery lifecycle.

- Migration 102 adds nullable `delivery_assignments.batch_id` referencing `fulfillment_batches`, plus assignment-scoped `proof_json`. Existing assignment rows remain parent-scoped with `batch_id IS NULL`.
- The previous active-per-Fulfillment unique index is replaced by separate partial unique indexes: one active parent assignment per Fulfillment and one active assignment per batch. Historical assignments and durable command rows are retained.
- Existing parent assignment APIs/read paths explicitly select `batch_id IS NULL`. Batch assignment GET/POST/PATCH routes are exposed at `/tenants/:tenant/orders/:order/fulfillment/batches/:batchId/delivery-assignment`. Route authorization resolves the canonical location record through the existing `getOrganizationLocation` authority before calling the existing `requireAuthorization` policy; no parallel auth or location authority was added.
- Batch commands bind the batch identity into the existing Logistics command fingerprint and require an expected assignment version. Parent command fingerprints and default parent assignment keys are preserved byte-for-byte for replay compatibility.
- Batch `ACCEPTED`, `OUT_FOR_DELIVERY`, `DELIVERED`, failure, cancellation and reassignment use the existing `delivery_assignments` lifecycle. Exception recovery can reassign a failed/cancelled batch to a new courier. Batch cancellation is blocked once any Logistics assignment history exists.
- Batch delivery stores proof on the scoped assignment and calls the existing transaction-owned Inventory ledger writer in the same SQLite `BEGIN IMMEDIATE` transaction. Each movement uses the immutable batch-line ID in its event identity and retains Order, Order-line, Fulfillment, batch and Logistics command lineage.
- Before writing, the transaction validates accepted Product line snapshots, Catalog inventory-unit compatibility, exact integer-unit decimal round trips, safe aggregate quantities, the active batch Inventory location and available ledger balance using the canonical six-decimal Inventory projection. Insufficient stock, invalid units or unsupported precision abort the entire transaction, including assignment status/proof updates. Durable Logistics command replay recovers a committed result without duplicating movements.
- Batch delivery does not update parent Fulfillment status/proof and does not call the parent all-lines Inventory consequence. Parent progression remains blocked while non-cancelled batch allocations exist.

Regression coverage has been extended in `phase0/fulfillment-batch-allocation-regression.mjs` and `phase0/fulfillment-batch-http-regression.mjs` for independent couriers across batches, stale versions, failure/reassignment, terminal reads, shortage rollback, exact batch-line movement identity, retry replay, parent isolation and cancellation protection.

### Remaining C2.4 projection/workspace boundary

The batch allocation record intentionally remains `OPEN` after Logistics delivery; the terminal execution fact belongs to the canonical Logistics assignment. The batch read model now exposes a read-only `logisticsAssignment` projection (courier, terminal/active status, version and proof) from that authority. A later aggregate projection should derive Order-level progress from Logistics and Inventory facts without creating a second batch lifecycle or falsely marking the parent Fulfillment complete. Operator workspace, progress aggregation and proof presentation remain follow-on work. One batch is the execution unit; partial shipments are represented by multiple independently allocated batches.

**Validation status:** draft [PR #401](https://github.com/T-BOT-tech/sellify/pull/401) is stacked on [PR #400](https://github.com/T-BOT-tech/sellify/pull/400). The Phase 13.11.22 source-integrity manifest is refreshed for the changed Store, Server and regression files; the earlier Phase 13.11.19 manifest remains unchanged. Full CI certification is pending. No PR merge, production migration or deployment is authorized or performed.

### C2.2 compatibility guards verified during C2.3 review

- `createFulfillmentBatch` already rejects allocation when any assignment row exists for the parent Fulfillment, not merely an active assignment. This prevents a batch from being introduced after a legacy parent assignment has acquired the delivery commitment.
- `transitionOrderFulfillment` already blocks parent progression while any non-cancelled batch exists. Since C2.2 batch rows remain `OPEN` after their child Logistics assignment completes, this also prevents the parent all-lines Inventory consequence from running after one or more batch deliveries.
- C2.2 cancellation currently checks the parent Fulfillment state and batch version/status, but does not yet check for a batch-scoped Logistics assignment because C2.3 has not added that relationship. C2.3 must block cancellation once any assignment/commitment exists for that batch, including historical assigned, failed, reassigned, or delivered attempts; a batch must not release its Order-line allocation after Logistics has taken responsibility.
- These existing guards should be preserved. C2.3 should add only the missing batch-scoped Logistics linkage and cancellation protection, not reimplement parent-level bypass prevention.

### Assignment command behavior

- `assignDeliveryCourier` uses a `BEGIN IMMEDIATE` transaction, checks durable command replay before new-command readiness checks, validates tenant/order, canonical location, Logistics scheduling authorization and courier role/location scope, and writes the assignment plus command record.
- The current assignment fingerprint includes action and requested courier, but no batch identity.
- The function blocks parent-level assignment whenever non-cancelled Fulfillment batches exist. A batch-specific path must be explicitly distinguished from this parent-level path.
- Existing assignment lookup is by `fulfillment_id`; it must become scope-aware so a parent assignment and a batch assignment cannot be confused.

### Transition and read behavior

- `transitionDeliveryAssignment` uses durable command replay and courier ownership/location checks inside a write transaction.
- It selects the active assignment by Order and organization, without a batch selector. It therefore cannot safely address a specific batch while multiple batch assignments are active.
- On `DELIVERED`, the current parent path updates the parent Fulfillment status/proof and invokes `applyCoreFulfillmentInventoryConsequence`, which applies the parent Order's physical Inventory consequence. Reusing that branch for a batch would risk deducting the whole Order for each delivered batch.
- The current parent assignment read selects the active assignment for the Order and needs to exclude batch-scoped assignments after C2.3 introduces them.
- The current transition command does not accept an expected assignment version. If C2.3 introduces version checks, it must preserve old callers' compatibility while requiring expected versions on the new batch route, or explicitly version the canonical command contract and update all callers/tests.

### Inventory authority

- `appendInventoryMovementInTransaction` is the canonical single-movement ledger writer and requires a caller-owned database transaction when used through its within-transaction wrapper.
- `appendInventoryMovementBatch` provides durable command identity/fingerprint and atomic multi-line movement writes.
- The single-movement writer validates active organization location and Catalog Product existence and rejects Service items. It does not, in the inspected function, itself reject a movement that would make the resulting balance negative. Do not claim shortage prevention until the full Inventory policy/trigger path is inspected and tested.
- Batch allocation stores integer `allocated_quantity_units` plus `quantity_precision`. Inventory movement quantities are currently passed as JavaScript Numbers. C2.3 must prove safe conversion and exact decimal round-trip for the supported precision, or change the Inventory command contract to accept exact decimal strings/units without silently rounding.

## Required migration 102 shape

The additive migration should:

1. Add nullable `batch_id` to `delivery_assignments`, referencing `fulfillment_batches(id)`. NULL remains the legacy parent-assignment scope.
2. Drop `idx_delivery_assignments_active_fulfillment`.
3. Add a partial unique index on `fulfillment_id` for active rows where `batch_id IS NULL`.
4. Add a partial unique index on `batch_id` for active rows where `batch_id IS NOT NULL`.
5. Preserve every existing assignment ID, assignment history row, command row, and parent assignment as `batch_id IS NULL`.
6. Add lookup indexes that support tenant/order/batch and courier workload reads without changing legacy result semantics.

Because migration 101 creates the batch table and migration 102 will add a foreign key to it, migration ordering is explicit: 101 must be applied before 102. Verify SQLite's foreign-key and migration transaction behavior in the test harness before finalizing the DDL.

## Required code changes before a batch execution route is safe

- Extend assignment creation with an explicit optional batch scope. Validate that the batch belongs to the exact tenant, Order, parent Fulfillment and location; reject cancelled batches.
- Include batch identity in assignment command fingerprints and replay checks.
- Make active assignment lookup, reassignment, exception resolution and result reads scope-aware.
- Keep the parent endpoint and parent read model restricted to `batch_id IS NULL`.
- Add a batch-specific Logistics endpoint and authorization path; do not overload an unscoped Order route where concurrent batch assignments make selection ambiguous.
- On batch delivery, do not update parent Fulfillment status/proof and do not call the parent all-lines Inventory consequence.
- For batch delivery, construct Inventory movements only from trusted server-side batch-line snapshots and post them atomically in the same SQLite transaction if the existing Inventory helper and transaction semantics permit. Use stable batch-line identities and persist the originating Logistics command reference.
- Prove behavior for retries after a committed write but lost response. The Logistics command replay and Inventory command replay must resolve to the same immutable result.
- Keep proof/tracking scoped to the batch. Reuse a canonical evidence facility if one exists; do not overwrite parent proof.
- Preserve existing parent-only assignment, delivery and Inventory tests.

## Stop conditions

Do not implement a batch `DELIVERED` transition until:
- exact batch quantity-to-Inventory decimal conversion is proven;
- the exact Catalog product identity and batch location are resolved from server-owned records;
- the Inventory movement transaction and Logistics command transaction are shown to share one atomic SQLite boundary, or a durable outbox/reconciliation design is implemented;
- no parent-level all-lines movement can execute as a side effect;
- replay, cancellation, reassignment and tenant/location authorization tests cover both batch and legacy paths.

No production migration, deployment, merge, or change to the PR dependency stack is authorized by this audit.
