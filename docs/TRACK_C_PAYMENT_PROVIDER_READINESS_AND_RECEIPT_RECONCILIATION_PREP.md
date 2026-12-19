# Track C — Payment provider readiness and external receipt reconciliation preparation

**Status:** non-schema preparation / source audit  
**Issue:** #404  
**Baseline:** `main` at the time this branch was created  
**Branch:** `track-c/payment-provider-readiness-prep`

## Purpose and limits

This document prepares the next Payment Core certification work without rebuilding the Payment Core, adding a parallel payment authority, changing runtime behavior, adding migrations, or claiming provider readiness without provider-owned evidence.

This is a source-grounded preparation artifact. It is not a provider certification, sandbox test report, security approval, or production enablement decision.

## Existing implementation that must be reused

The current codebase already has these boundaries:

- `PaymentCore` owns payment command orchestration, authorization, invariant/decision gates, confirmation attempts and financial state transitions.
- Provider adapters are provider-neutral integration edges. They must not write payment rows, ledger entries, settlement records, tenant/organization authorization, or event storage.
- Provider notification authentication is separate from notification parsing, payment matching, verification and financial decisions.
- Authenticated notification context is constrained to provider/account/notification identity and authentication metadata. It cannot supply payment IDs, tenant IDs, verification decisions or financial-effect claims.
- Provider notification evidence is untrusted evidence. Payment Core resolves it to an intent/payment and applies existing invariant and decision boundaries.
- Capability observation and capability certification are distinct. A provider cannot certify itself merely by returning a successful adapter response.
- Provider transaction identity and notification identity are persisted with scoped uniqueness and replay/conflict checks.

Primary source files:
- `backend/lib/payments/payment-core.js`
- `backend/lib/payments/provider-registry.js`
- `backend/lib/payments/provider-notification-authority.js`
- `backend/lib/payments/capability-certification.js`
- `backend/lib/payments/verification-freshness.js`
- `backend/lib/store-sqlite.js`

Existing regression evidence to retain and extend:
- `phase0/gap-1-provider-notification-payment-core-regression.mjs`
- `phase0/gap-1.23-provider-notification-identity-sqlite-regression.mjs`
- `phase0/gap-1.23-provider-notification-identity-sqlite-regression.mjs`
- `phase0/gap-1.18-payment-provider-capability-regression.mjs`
- `phase0/gap-1.18C-capability-certification-regression.mjs`
- `phase0/gap-1.18-production-certification-gate-regression.mjs`
- `phase0/gap-1.19-production-certification-gate-regression.mjs`

The old `PAYMENT_AUTHORITY_MAP.md` is explicitly a historical audit. It must not be used as a current implementation inventory without reconciliation against source and tests.

## Current provider readiness baseline

The registry currently identifies: `manual`, `telebirr`, `cbe`, `mpesa`, and `boa`.

| Provider | Current source-level position | What this does NOT prove |
|---|---|---|
| Manual / Cash | Adapter contract is present for manual evidence/reconciliation paths. | No claim of external provider integration or live external certification. |
| Telebirr | Registered as unconfigured. | No production credentials, signed webhook verification, transaction lookup, sandbox pass, or payout capability is established by registration. |
| CBE | Registered as unconfigured. | Same evidence gaps; do not infer capabilities from provider name or registry entry. |
| M-Pesa | Registered as unconfigured in the provider registry; notification flow is exercised with test adapters. | Test adapter coverage is not M-Pesa production authentication or sandbox certification. |
| Bank of Abyssinia | Registered as unconfigured. | No provider-specific live capability is established. |

Do not infer that a method exists in an adapter contract means that the provider supports it, or that a provider supports it in production. Keep separate evidence states:

1. **Documented** — current provider-owned contract and version captured.
2. **Implemented** — adapter implementation matches the documented contract.
3. **Sandbox tested** — positive and negative interactions observed in a provider sandbox.
4. **Externally observed** — evidence captured from the named provider/account/environment with provenance and time.
5. **Capability certified** — the existing certification decision accepts current, unexpired evidence for a specific capability and scope.
6. **Configured** — credentials/account configuration are present and validated in the intended environment.
7. **Production enabled** — explicit operational approval after security, monitoring, recovery and certification gates.

These labels are not interchangeable and must not be collapsed into a single `ready` boolean.

## Evidence collection checklist per provider and capability

For each provider, collect evidence separately for each supported operation:

- inbound payment initiation / checkout reference generation, if supported;
- status lookup by provider transaction ID or merchant reference;
- receipt/transaction verification;
- webhook/notification authentication;
- refund initiation and refund status, if supported;
- payout/settlement initiation and payout status, if supported.

For every capability, record:
- provider legal/product name and official documentation URL;
- document/API version and retrieval date;
- country, currency, account/product type and environment;
- authentication method, signature algorithm/version, canonical raw-body requirements, timestamp/nonce/replay rules and key rotation process;
- request/response schemas and provider error taxonomy;
- provider transaction ID, merchant reference, account identity and idempotency semantics;
- sandbox account provenance and test date;
- positive, negative, malformed, stale, duplicate, delayed and out-of-order test evidence;
- rate limits, retry guidance, status-query semantics and support/escalation path;
- evidence owner, reviewer, expiry/revalidation date and immutable evidence reference.

If documentation or sandbox access is unavailable, mark the capability `UNKNOWN` or `UNAVAILABLE`; do not substitute a guessed protocol or generic HMAC scheme.

## External receipt reconciliation contract

The integration must deliver observations to the existing Payment Core; it must not independently match or mutate a payment.

### Authentication before lookup

1. Preserve the raw request bytes and provider request metadata required by the documented signature algorithm.
2. Authenticate the provider notification using provider-specific documented rules.
3. Validate signature, timestamp/nonce/replay window, account identity and payload shape.
4. Derive provider/account/notification identity from authenticated context, not untrusted payload claims.
5. Reject invalid, stale, malformed, cross-account or replay-conflicting notifications before payment lookup or state transition.

### Evidence matching

After authentication, normalized evidence can be considered by the existing Payment Core only. Matching must bind, where supplied and applicable:
- provider ID;
- configured payment account;
- organization/tenant context resolved by Sellify, never provider payload;
- payment intent / merchant reference;
- provider transaction ID;
- amount in integer minor units;
- currency;
- receiver/account identity;
- observed status and observation timestamp.

Any mismatch or ambiguity must fail closed into review/exception handling. A provider transaction ID collision across accounts, organizations or providers must not be silently reassigned.

### Idempotency, ordering and unknown outcomes

- Exact duplicate notification: retain the existing evidence identity and durable finalization idempotency key; replay must not create another financial transition.
- Same provider/account/notification ID with different material evidence: reject as an identity conflict and do not create a confirmation attempt.
- Duplicate provider transaction ID: reject or route to explicit duplicate review; never double-confirm.
- Delayed or out-of-order observations: do not regress a more authoritative payment state.
- Timeout, provider outage, incomplete lookup or ambiguous result: preserve `UNKNOWN` / pending / unavailable evidence; never convert absence of a response into `FAILED`, `VERIFIED` or `RECONCILED`.
- Late success after expiry/rejection: use the existing explicit recovery/confirmation path and preserve audit lineage.
- Lost response after an accepted command: query/reconcile using the same durable idempotency identity before retrying a side effect.

## Focused non-schema test plan

Extend existing tests rather than duplicate Payment Core:

1. Provider contract tests: exact documented signature vectors, invalid signature, altered raw bytes, stale timestamp, replay window, key rotation and malformed payload.
2. Notification identity: exact replay, same ID/different payload, concurrent duplicate delivery, account/provider/tenant scope collision.
3. Receipt matching: amount, currency, receiver, merchant reference, provider transaction ID, payment intent and organization mismatch.
4. Ordering: delayed success after newer verified evidence, stale failure after success, contradictory observations.
5. Unknown outcomes: timeout before response, timeout after provider accepted request, status lookup unavailable, incomplete receipt, retry and recovery.
6. Financial effects: prove adapters cannot write payment state or ledger; only Payment Core's existing invariant/decision commit can do so.
7. Capability certification: adapter method presence, configuration, sandbox evidence and live external evidence remain separate; expired evidence blocks certification.
8. Production gate: missing any required provider capability or live external evidence remains `BLOCKED`.

## Explicit non-goals for this preparation branch

- No schema or migration changes.
- No provider credentials, secrets, merchant accounts or live provider calls.
- No claims that Telebirr, CBE, M-Pesa or BOA is sandbox-certified or production-ready.
- No replacement of Payment Core, ledger, authorization or invariant/decision engine.
- No direct adapter mutation of payment, ledger, settlement, Order or fulfillment state.
- No automatic production enablement.

## Exit criteria for implementation work

Implementation can start only after provider-owned contract evidence is attached for the first selected capability/provider pair. The first implementation slice should be the narrowest verifiable operation (usually authenticated status/receipt lookup), with provider-specific tests and no schema change unless a separately reviewed persistence gap is demonstrated.
