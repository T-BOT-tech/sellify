# Track C — stale contradictory terminal observation policy

**Issue:** #404  
**Stack:** additive draft stacked on PR #411  
**Status:** contract proposal; no provider protocol or production behavior is certified  
**Scope:** provider-neutral Payment Core policy and regression contract

## Normative rule

**Never use naive latest-timestamp-wins to override a committed authoritative terminal Payment state.** An observation timestamp is evidence metadata, not a state-transition authority, and provider clocks/order may be delayed, skewed, replayed, or incomparable.

If a later-arriving observation contradicts an already committed terminal state (for example, `FAILED` after `VERIFIED`, `SUCCESS` after a final rejection, or a second incompatible terminal outcome):

1. Preserve the new observation as append-only evidence with its provider/account/transaction/notification identity and provenance.
2. Preserve the existing authoritative Payment state and its ledger lineage. Do not automatically downgrade, reverse, re-verify, or rewrite history.
3. Mark the observation as a contradiction/exception requiring explicit review. The observation may be surfaced as `CONFLICT`, `UNKNOWN`, or an equivalent non-authoritative review state; it must not be presented as a committed Payment transition.
4. Do not create a financial ledger entry, settlement effect, refund, or fulfillment effect merely because the observation is newer.
5. Resolve the conflict only through an explicit, separately authorized Payment Core command that evaluates provider-specific semantics, the complete evidence lineage, and existing invariant/decision gates. Any accepted correction/reversal must use the existing audited lifecycle/decision path and its own idempotency identity.
6. If the provider contract does not define the meaning and precedence of the contradictory statuses, leave the Payment unchanged and the case unresolved. Do not infer precedence from timestamps, arrival order, adapter return order, or registry capability flags.

## Authority and ordering model

- Payment Core remains the only authority for matching, invariants, decisions and financial state.
- Provider adapters return observations; they do not mutate Payment, ledger, settlement, authorization, or fulfillment records.
- A provider's `observedAt`, Sellify `receivedAt`, notification sequence, or transport timestamp is retained for audit and freshness evaluation, but none independently grants permission to replace a committed terminal decision.
- Exact duplicate replay remains idempotent. Same identity with materially changed evidence remains an identity conflict.
- UNKNOWN/UNAVAILABLE remains unresolved evidence, never success or failure.
- A genuinely authoritative reversal is not an ordinary stale status update: it must enter the explicit authorized reversal/recovery path, with provider semantics and evidence validated.

## Minimal regression contract

The additive GAP-1.25 regression in `phase0/gap-1.11-payment-provider-status-regression.mjs` establishes a Payment as VERIFIED through Payment Core, then supplies a later FAILED provider status observation using a distinct idempotency key. It asserts:

- Payment remains VERIFIED;
- the financial ledger is unchanged;
- no new automatic financial decision is appended;
- the contradictory observation remains represented as a non-authoritative exception (UNKNOWN/CONFLICT/MISMATCH), not a terminal state transition.

The test is deliberately provider-neutral and uses the existing deterministic local adapter and SQLite harness. It does not claim that any named provider uses these status semantics. If the current Payment Core does not satisfy the rule, the regression should fail and the behavior must be addressed in a separately reviewed Payment Core change before provider-specific enablement.

## Explicit non-goals and gates

- The parent contract-only PR contains no schema migration. This stacked persistence follow-up adds migration 97: it backfills existing provider transaction identities and replaces per-observation uniqueness with a canonical ownership table, without rewriting historical evidence.
- No provider-specific adapter, signature scheme, status precedence, or live call.
- No sandbox or production certification.
- No settlement-finality behavior.
- No direct mutation of production runtime code in this contract PR.

Provider-specific implementation and live sandbox certification remain BLOCKED until official provider documentation and attributable sandbox evidence are supplied for the named provider, account/product, capability and environment.
