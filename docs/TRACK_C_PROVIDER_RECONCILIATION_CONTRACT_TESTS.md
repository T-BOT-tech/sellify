# Track C — Provider reconciliation contract tests

**Issue:** #404  
**Branch:** `track-c/payment-provider-readiness-prep`  
**Scope:** additive, non-schema contract/regression coverage  
**Provider evidence status:** no provider-specific production protocol or certification is asserted.

## Why this slice is safe to implement now

The issue's provider-specific adapter implementation gate still requires provider-owned documentation and sandbox evidence for a named provider/capability pair. This slice does not bypass that gate. It exercises the existing provider-neutral Payment Core contract with a local deterministic test adapter only.

No provider credentials, merchant accounts, live endpoints, external network calls, schema changes, migrations, runtime source changes, or production settings are involved.

## Contract covered

The additive GAP-1.25 regression is registered in the root package scripts and the Sellify CI baseline. It covers:

1. Exact status-query replay returns the persisted result without a second adapter call.
2. A repeated older success observation with the same provider transaction identity does not append a second financial ledger transition.
3. Provider `PENDING` and explicit `UNAVAILABLE` observations normalize to `UNKNOWN`; they leave an unpaid Payment unpaid and do not append a financial ledger entry.
4. An `UNAVAILABLE` observation after a verified success remains unknown and cannot regress the already verified Payment or append a ledger entry.
5. Reconciliation `UNAVAILABLE` remains pending evidence, returns `ledgerMutated: false`, and leaves Payment and ledger state unchanged.

The existing GAP-1 notification regression remains the companion contract for exact duplicate notification replay, conflicting reuse of a notification identity, and stopping before confirmation/finalization on an identity conflict. Existing GAP-1.12 reconciliation tests continue to cover idempotent evidence recording and unsupported-provider pending behavior.

## Authority and safety invariants

- Provider adapters return observations only; Payment Core owns matching, invariants, decisions and financial commits.
- Exact replay must reuse durable idempotency identity and cannot create a second financial transition.
- Older or duplicate observations cannot create an additional ledger effect.
- `UNKNOWN`, `PENDING`, and `UNAVAILABLE` are not success or failure evidence.
- Reconciliation evidence does not mutate Payment or the financial ledger.
- Provider registry presence or a local fake adapter does not prove provider capability, sandbox certification, configuration or production readiness.
- Settlement finality remains outside this issue's test scope and must not be inferred from payment observations.

## Deliberate exclusions / follow-up gates

- Provider-specific signature/authentication, raw-body canonicalization, timestamp windows, webhook replay rules and status lookup protocols remain blocked on provider-owned contracts.
- Stale *contradictory* terminal observations (for example, a late failure after a verified success) require a dedicated explicit transition policy and regression before any provider adapter is enabled for that behavior. This contract slice does not claim to certify that unresolved case.
- Timeout/lost-response recovery must continue to preserve an unresolved external outcome; no blind repeat of a financial side effect is introduced here.
- No migration or production code path is changed by this test-only slice.
