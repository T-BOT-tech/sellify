# Track C — provider transaction ownership and append-only observations

## Purpose

Resolve the GAP-1.25 persistence collision without weakening the contradictory-terminal observation regression.

## Authority model

- `payment_provider_transaction_ownership` is the canonical owner for an organization/provider/provider-transaction identity.
- A populated provider transaction identity remains bound to at most one Payment. A later claim by another Payment is rejected with `PROVIDER_TRANSACTION_DUPLICATE`.
- `payment_evidence` and `payment_verifications` are append-only observation records. They may contain multiple distinct observations that reference the same canonical provider transaction identity.
- Exact evidence replay remains idempotent by the existing evidence fingerprint. Verification replay remains idempotent by evidence/verifier/version.
- A contradictory terminal observation after a Payment is already `VERIFIED` is persisted as evidence and verification, then routed to `payment_status_observation_conflicts` and the audit trail. It does not create a financial Payment decision, mutate Payment state, or append ledger entries.

## Schema and migration impact

An additive migration 97 is required. The existing database schema has two observation-table uniqueness constraints that prevent the desired model:

- `idx_payment_evidence_org_provider_transaction` on `payment_evidence`.
- `uq_payment_verifications_provider_transaction` on `payment_verifications`.

Migration 97 preserves the historical migrations that originally created those indexes. It creates the canonical ownership table and a durable review-conflict table, backfills ownership from existing evidence, verifications, and confirmation attempts, and then drops only those two observation-table uniqueness indexes. Existing fingerprint/idempotency constraints remain.

Before backfill, migration 97 checks the historical records for a provider transaction identity already associated with more than one Payment. If such a conflict exists, migration fails closed with `PAYMENT_PROVIDER_TRANSACTION_BACKFILL_CONFLICT`; it does not choose an owner or rewrite historical evidence. Any such data must be reviewed and reconciled explicitly before migration can proceed.

The migration is additive and deterministic in its ownership rule. It does not rewrite historical evidence, verification, decision, or ledger rows. It has **not** been executed against any live or shared database as part of this PR. CI tests use disposable SQLite databases only.

## Regression coverage

- Existing GAP-1.25 assertions remain unchanged.
- GAP-1.25A checks exact observation replay idempotency.
- GAP-1.25B checks cross-Payment transaction identity rebinding is rejected.
- GAP-1.25C checks contradictory terminal observations create an OPEN review conflict without a new financial decision or ledger mutation.

## Explicit non-goals

No provider adapters, live credentials, live provider calls, production migrations, deployments, settlement logic, or unrelated PRs are changed.


## Migration continuity gate

The Phase 13.11.22 production-readiness regression now requires migration 97 to be the explicit latest schema migration and the successor source-hash manifest records the updated regression file. This is test/manifest maintenance only; migration 97 remains unexecuted outside disposable CI databases.
