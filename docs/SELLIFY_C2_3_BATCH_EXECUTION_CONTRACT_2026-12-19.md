# C2.3 — Batch-scoped Fulfillment execution contract

Status: runtime implementation committed; awaiting CI certification.
Parent: C2.2 Fulfillment batch allocation (PR #400).
Working branch: batch3/fulfillment-batch-execution-c23-20261219.


## Runtime implementation note — 2026-12-19

The first runtime implementation now extends the canonical `delivery_assignments` and Inventory ledger authorities. Batch identity is a nullable scope on the existing Logistics assignment; it is not a second delivery engine. Parent operations remain explicitly NULL-scoped.

Batch terminal delivery is atomic with canonical Inventory movements inside the same SQLite write transaction. The immutable batch-line identity anchors each SALE movement; insufficient stock, unsupported decimal precision, invalid accepted Product snapshots or invalid Inventory location roll back the entire transition. Child delivery does not mutate parent Fulfillment status or proof.

The implementation exposes batch-scoped assignment routes and terminal assignment reads, preserves legacy parent command fingerprints, requires expected versions for batch transitions, supports exception reassignment, and prevents batch cancellation after Logistics commitment.

The batch allocation row remains OPEN after successful delivery because Logistics owns execution state. C2.4 should derive batch and Order progress from Logistics and Inventory facts for the operator workspace. It must not add a competing batch status machine or infer parent completion from Order acceptance or a single child delivery.

CI certification is the next gate. Until CI passes and the dependency PR is reviewed, this implementation remains draft and is not merged or deployed.

## Purpose

Extend Sellify's existing Fulfillment and Logistics authorities so independently allocated physical batches can be executed and reconciled without introducing a second delivery engine, inventory ledger, or Order lifecycle.

The sections below define the acceptance contract. Runtime implementation status is recorded above; no behavior is considered certified until the relevant regressions and CI gates pass.

## Verified source constraints

- C2.2 creates `fulfillment_batches`, `fulfillment_batch_lines`, and `fulfillment_batch_commands`. A batch is currently `OPEN` or `CANCELLED`, versioned, and linked to exact immutable Order-line IDs and allocated integer quantity units.
- The current `delivery_assignments` table is parent-Fulfillment scoped: it has a required `fulfillment_id`, no batch reference, and a uniqueness constraint for the active assignment on that parent. Historical assignments and `delivery_assignment_commands` already exist.
- Logistics already owns courier assignment, acceptance, out-for-delivery, delivered, reassignment, cancellation, and failure commands, including authorization and idempotency.
- Inventory already owns atomic multi-line movement commands through `appendInventoryMovementBatch`. It validates command identity/fingerprint, location, line IDs, product IDs, quantities and movement types, and persists movements through its own ledger.
- Therefore a batch feature must extend these authorities rather than duplicate their records or bypass their command contracts.

## Required data model evolution

1. Add nullable `batch_id` to the canonical Logistics assignment record, referencing `fulfillment_batches(id)`. NULL denotes a legacy parent-level assignment.
2. Replace the active-assignment uniqueness rule with a scoped rule that permits:
   - at most one active legacy assignment for a Fulfillment where `batch_id IS NULL`;
   - at most one active assignment for each specific batch where `batch_id IS NOT NULL`.
3. Preserve assignment history, existing IDs, command history, and legacy read/write behavior. Migration must be additive/data-preserving and safely handle existing indexes and SQLite foreign-key constraints.
4. Add batch reference to assignment command fingerprints and replay validation. A command key reused for a different batch, Order, action, or courier must conflict rather than replay a different result.
5. Ensure assignment reads are tenant-, Order-, Fulfillment-, batch-, and location-scoped. A batch assignment must not be returned as the legacy parent assignment.

## Execution contract

- Batch assignment is allowed only for a valid, non-cancelled batch under the specified Order and its canonical parent Fulfillment.
- Reuse Logistics assignment and transition services. Do not create a second courier lifecycle.
- Every state transition requires expected-version validation and a durable idempotency key. Replayed commands return the original result.
- A batch's operational state must not be inferred from its parent's state or another batch's state.
- Parent Fulfillment progression must not silently advance, overwrite, or complete a batch.
- Cancellation must be blocked after execution has started or after a downstream commitment exists. Reassignment/failure paths must follow existing Logistics transition rules and preserve history.
- Batch tracking and proof-of-delivery must be batch-scoped, immutable/auditable evidence. Do not overwrite parent proof or another batch's evidence. Reuse existing evidence storage conventions where a canonical authority exists.

## Inventory handoff contract

- Only the canonical Inventory ledger may record stock movements.
- A delivery-completion command may request an atomic Inventory movement batch for the exact delivered batch allocations; it must never deduct the entire parent Order.
- Each Inventory command line must have a stable identity derived from the batch and immutable batch-line identity. The movement metadata/reference must preserve Order ID, Order-line ID, Fulfillment ID, batch ID, Catalog item ID, allocated quantity, and source Logistics command.
- Resolve Catalog Product identity and location from trusted server-side Order/batch snapshots and canonical Inventory rules; never accept client-supplied product identity or quantity as authority.
- Validate the exact quantity precision represented by the allocation. Do not convert a fractional quantity to a lossy floating-point amount or silently round.
- A retry after an unknown response must reconcile through the same durable command identity. It must not create duplicate SALE movements.
- Inventory shortage, invalid product mapping, missing location, or other rejected movement must leave the batch's delivery and inventory outcome explicitly unresolved/failed according to a documented recovery path. Do not claim successful stock deduction or delivery completion when the two authorities disagree.
- If the existing Logistics transaction and Inventory ledger cannot commit atomically, implement a durable handoff/outbox/reconciliation state machine. Never simulate atomicity with sequential calls and optimistic UI state.

## Required state and reconciliation model

Before implementing a batch transition state machine, map the existing Logistics transition graph and its terminal/retry semantics. Define explicit states for pending handoff, accepted, in progress, delivered with inventory pending, completed/reconciled, failed, and unknown only where those states are not already represented by canonical Logistics/Inventory records. Avoid duplicating states that existing authorities already own.

A lost response is UNKNOWN until queried/reconciled. It is not automatically failure, success, or permission to issue a new command key.

## Required tests

- Two batches for one Order can have different couriers and independent transitions.
- A legacy parent assignment remains readable and behaves exactly as before.
- A parent assignment cannot collide with a batch assignment, and two assignments cannot be active for the same batch.
- Same idempotency key/same payload replays; same key/different batch, courier, action, or payload conflicts.
- Stale expected version is rejected; retries do not duplicate history or movements.
- Tenant and location isolation across parent, batch, assignment, courier, and evidence.
- Delivery of one batch posts only that batch's exact allocated Product quantities; another batch and unallocated Order-line remainder remain untouched.
- Partial delivery is reflected truthfully at both batch and Order aggregate levels.
- Inventory rejection, stock shortage, timeout/unknown result, retry, reconciliation, reassignment, failure, and cancellation are covered.
- Service and `DISPLAY_ONLY` lines cannot enter physical batch Inventory execution; `INCLUDED` physical Product handling follows the C2.2 snapshot rules.
- Existing non-batch Logistics, Inventory, service-booking, payment, marketplace, and parent Fulfillment regression suites remain green.

## Implementation gates

1. Confirm C2.2 PR #400 remains the intended parent and its latest CI is green.
2. Inspect complete assignment migration/index history and transition/replay implementation before writing migration 102.
3. Implement schema and canonical Logistics extension together, preserving legacy semantics.
4. Add tests for migration from realistic pre-C2.3 databases, including legacy assignment history.
5. Implement Inventory handoff only after proving exact precision, stable identity, idempotent replay, and a durable unknown-outcome reconciliation path.
6. Add operator-facing batch execution and evidence UI only after API and lifecycle contracts are stable.
7. Keep all PRs draft/unmerged until the dependency stack and full commercial-to-operational proof are reviewed. No production migration or deployment without explicit approval.

## Non-goals

- No new generic fulfillment engine, courier registry, Inventory ledger, event bus, or Order status authority.
- No stock reservation at batch creation.
- No assumption that Order acceptance, batch allocation, courier assignment, or courier delivery alone proves the entire commercial-to-operational transaction is complete.
- No change to payment or service-booking authority.
- No production deployment or migration in this phase.
