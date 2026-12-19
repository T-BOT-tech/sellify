# Track C — canonical provider transaction ownership (migration 103)

**Stack:** draft PR based on PR #413 head `2129530d1c89ddaef8b1b898f30bd48c4934bece`  
**Branch:** `track-c/payment-transaction-ownership-103`  
**Status:** additive schema/runtime change; draft only  
**Provider certification:** none; deterministic local tests only

## Ownership model

Migration 103 separates canonical provider transaction identity from append-only provider observations.

The canonical owner key is:

`organization_id + provider_id + payment_account_id + provider_transaction_id`

The registry stores `payment_account_id` as NULL and uses an explicit empty `account_scope_key` only when the historical account cannot be resolved. No account is guessed from payloads, phone numbers, or provider transaction data.

A transaction may have multiple evidence and verification observations under the same canonical owner. Exact evidence fingerprint replay remains idempotent. A transaction cannot be rebound to a different Payment or Payment Intent in the same account scope. Different configured payment accounts may independently use the same provider transaction string.

## Migration 103 behavior and historical impact

Migration 103 is additive and leaves historical migrations 45 and 59 unchanged.

1. Ensure `payment_evidence.payment_account_id` exists.
2. Backfill evidence account scope only from linked canonical Payments and Payment Intents.
3. Build a transaction-local backfill set from both `payment_evidence.provider_transaction_id` and `payment_verifications.observed_transaction_id`.
4. Fail closed and roll back if historical account links disagree, if the same scoped transaction is associated with multiple Payments/Intents, or if an unscoped record makes a cross-account ownership collision ambiguous.
5. Preserve unresolved account scope as NULL / `UNSCOPED`; do not invent a payment account.
6. Populate and verify `payment_provider_transaction_ownership`.
7. Only after verification, drop the observation-level unique indexes `idx_payment_evidence_org_provider_transaction` and `uq_payment_verifications_provider_transaction`. Fingerprint uniqueness remains.

**Backfill impact:** installations with historical cross-Payment/Intent transaction collisions will stop at migration 103 with a diagnostic error and will not have the old indexes dropped. Such records require explicit data-owner review before migration can be retried. No migration or backfill was executed as part of this PR.

## Runtime contract

- `insertPaymentEvidence()` takes a SQLite write transaction, resolves account scope from the canonical Payment/Intent, checks ownership, then inserts evidence including `payment_account_id`. A rejected collision rolls back the transaction and leaves no orphan evidence.
- Verification-only transaction IDs claim the same ownership registry before verification persistence.
- Provider notification evidence claims its authenticated account scope before insertion.
- Exact fingerprint replay returns the original evidence row.
- Distinct observations for the same Payment/account/transaction are append-only.
- A contradictory terminal observation after a committed positive terminal state is retained as evidence and verification, recorded in `payment_status_observation_conflicts` with review status OPEN, and audited. It returns `CONFLICT` and does not create a Payment decision, mutate the Payment state, or append a ledger transition.

## Restack and migration ordering dependency — PRs #397–#402

PRs #397–#402 are protected draft PRs and own migrations 97–102 in their existing stacked chain. This PR is intentionally based on #413 for focused review and does not rewrite, copy, renumber, or modify migrations 97–102.

**Do not merge this PR ahead of #397–#402.** Before eventual merge, restack/rebase this branch after the #402 head, preserve migrations 97–102 byte-for-byte, and move migration 103's block and its migration-continuity assertions after migration 102. Re-run the full CI suite on that final restacked head. This ordering note is also for #408 and any migration runner/rehearsal: #408 remains parked and no runner should execute migration 103 from this draft stack.

## Explicit guardrails

- PR #413 remains draft/open/unmerged.
- PRs #397–#402 remain draft/open/unmerged.
- #408 remains parked outside the merge chain.
- #403 remains deferred.
- No PR is merged; no migration, backfill, deployment, or live provider call is run.
- No live provider credentials or provider adapters are changed.
