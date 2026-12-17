# B2B Quote Idempotency and Purchase Order Concurrency

## Quote creation command contract

- Every HTTP Quote-creation command must include an `Idempotency-Key` header.
- The key is scoped to the authenticated organization and stored with a SHA-256 fingerprint of the canonical request.
- The fingerprint covers the customer, currency, requested Catalog items, Offering selections and versions, notes, terms, validity and any caller-supplied Quote ID.
- The request record and Quote are committed in the same SQLite transaction.
- A repeated key with the same request returns the original Quote (HTTP 200) and creates no second Quote or audit event.
- Reusing a key with a different request returns HTTP 409 (`QUOTE_IDEMPOTENCY_CONFLICT`).
- Missing keys are rejected at the HTTP boundary. Internal store callers may omit the key only where they are not exposed as retryable API commands.
- The browser stores only a pending request fingerprint and key in session storage, never a Quote record or commercial payload. A key is retained after an uncertain response and cleared after a confirmed response.

## Purchase Order transition contract

- A Purchase Order transition reads current state, validates the transition, conditionally updates the row and writes its audit event inside one `BEGIN IMMEDIATE` transaction.
- The update compares the expected current state in the `WHERE` clause. A stale concurrent transition returns HTTP 409 (`PO_STATE_CONFLICT`) or the corresponding invalid-transition error.
- The business state and audit event commit or roll back together.
- Competing approval/rejection commands submitted together from the same submitted state may produce exactly one successful terminal transition. SQLite's immediate write transaction and expected-state conditional update provide the cross-connection serialization boundary.

## Non-goals

- No new Quote or Purchase Order authority.
- No duplicate workflow engine.
- No change to accepted Quote/Order commercial snapshots.
- No automatic payment, inventory, booking, fulfillment or settlement side effects.
