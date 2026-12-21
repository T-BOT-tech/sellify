# Track C — Settlement finality, fee provenance and domain boundaries preparation

**Status:** non-schema preparation / source audit  
**Issue:** #405  
**Dependency:** coordinate with #404 for authenticated external provider observations  
**Branch:** `track-c/settlement-finality-prep`

## Purpose and limits

Prepare a precise settlement contract that distinguishes Sellify's internal settlement workflow from externally confirmed movement of funds. Preserve the existing Payment Core, payment ledger, Order authority, Fulfillment authority and Inventory authority.

This document is a source-grounded design and test plan only. It does not change runtime behavior, schema, migrations, provider integration, payment state, settlement rows or Order state.

## Current implementation facts

- `PaymentCore.createSettlement` authorizes `payments:settlement:allocate`, requires an idempotency key, checks the payment exists, and delegates to the canonical settlement store.
- `PaymentCore.finalizeSettlement` delegates to the settlement store and returns `financialEffect: false` and `paymentStateMutated: false`.
- `finalizePaymentSettlement` currently accepts internal statuses `READY`, `SETTLED`, `HELD`, `FAILED`, and `REVERSED`, writes settlement evidence/references and an audit event, and does not mutate the payment row or append a payment-ledger entry.
- The existing GAP-1.15 regression proves gross/provider fee/Sellify fee/net arithmetic, idempotent creation, atomic audit, and that settlement finalization leaves Payment state and payment ledger unchanged.
- The current internal `SETTLED` label is therefore not, by itself, proof that an external payout provider accepted and completed a transfer. UI and API wording must not imply external payment finality without authenticated external evidence.

Primary source:
- `backend/lib/payments/payment-core.js`
- `backend/lib/store-sqlite.js`
- `phase0/gap-1.15-payment-settlement-regression.mjs`
- `phase0/marketplace-order-payment-bootstrap-regression.mjs`
- `PAYMENT_AUTHORITY_MAP.md` (historical audit only; reconcile against current source)

## Required semantic separation

| Domain / record | What it means | What it must not imply |
|---|---|---|
| Order | Commercial agreement and accepted snapshot | Payment received, settlement paid, or fulfillment completed |
| Payment | Inbound/outbound payment lifecycle and evidence under Payment Core | Provider payout to a beneficiary is complete |
| Settlement | Allocation and operational tracking of amounts payable from a verified payment | Payment state mutation, Order completion, or external bank/provider finality by itself |
| External payout observation | Authenticated provider evidence about a transfer/payout | Sellify internal settlement state is automatically authoritative |
| Fulfillment | Execution/delivery of committed goods or services | Payment or settlement finality |
| Inventory | Canonical stock movements | Settlement or Order status |

No UI projection, provider adapter, webhook, job, reconciliation worker or settlement status may become an alternate authority.

## State model: distinguish internal workflow from external outcome

Keep the existing internal persisted vocabulary until a separately reviewed implementation changes it. The following is the proposed semantic mapping, not a claim that all states already exist:

| Existing internal status | Internal meaning | External-finality interpretation |
|---|---|---|
| `READY` | Internal settlement allocation is prepared/eligible for the next operational step | No external transfer claim |
| `SETTLED` | Current store marks internal settlement record finalized/closed | External paid only if separately linked authenticated provider evidence proves it |
| `HELD` | Internal processing is paused/held | No external transfer claim |
| `FAILED` | Internal settlement operation recorded as failed | Does not prove provider rejected or returned funds unless external evidence says so |
| `REVERSED` | Internal reversal/correction workflow state | Does not by itself prove external funds returned |

For a future external-observation projection, use provider-supported facts only. Candidate meanings (not yet persisted states) are:
- `NOT_SUBMITTED`
- `SUBMISSION_UNKNOWN`
- `ACCEPTED`
- `PROCESSING`
- `CONFIRMED_PAID`
- `REJECTED`
- `RETURNED`
- `DISPUTED`
- `REVERSAL_PENDING`
- `REVERSED_CONFIRMED`
- `UNKNOWN`

Do not add these as database enum/status values until provider contracts and transition semantics are evidenced. Provider response `accepted` is not equivalent to `confirmed paid`. A timeout after submission is `SUBMISSION_UNKNOWN`, not a safe reason to issue a second payout.

## Transition contract to implement/test

Every command/observation should specify:

- settlement ID and organization scope resolved by Sellify;
- expected version or equivalent concurrency guard;
- idempotency identity scoped to the intended provider/account/settlement operation;
- actor/system principal and permission;
- authenticated evidence reference and provider transaction/payout ID, if external;
- observedAt, receivedAt, provider account, environment and source;
- previous and resulting internal/external state;
- reason/reason codes;
- whether a financial effect occurred (default false for observation-only updates);
- audit lineage to originating Payment, Settlement, external transfer and any correction record.

Transitions must be monotonic with respect to evidence authority, not simply arrival time. A stale `PROCESSING` observation must not overwrite `CONFIRMED_PAID`; a later contradiction should create an explicit exception/dispute review rather than silently rewrite history.

## Fee and allocation provenance

Use integer minor units and a single explicit currency per calculation. For each gross/provider fee/Sellify fee/net/split amount, retain immutable provenance:

- source amount and source record/reference;
- provider and provider account;
- fee category (provider fee, platform fee, tax/withholding if applicable, FX charge if applicable);
- calculation rule identifier and version;
- rate/basis and rounding policy;
- beneficiary identity resolved from canonical organization/beneficiary records, not email;
- allocation amount in minor units and currency;
- evidence reference and effective time;
- correction/reversal linkage.

At minimum enforce and test:
- `gross = providerFee + sellifyFee + net` when no other fee/tax/split categories exist;
- expanded equation explicitly accounts for every additional category;
- sum of allocations equals the distributable amount exactly;
- no float arithmetic for money;
- no implicit currency conversion; FX requires an explicit rate, source, timestamp and rounding policy;
- duplicate/concurrent allocation commands are idempotent;
- changed fee rules apply prospectively or via explicit compensating records, never rewrite finalized historical calculations.

## Dispute, return, reversal and correction rules

- Never update/delete prior payment-ledger or settlement audit history to make the latest view look clean.
- Represent a reversal/return/dispute as a linked compensating record or append-only event with actor, source evidence, amount, currency and reason.
- Partial return/reversal must be amount-bounded and linked to the original external transfer and allocation.
- A dispute freezes or flags the affected amount according to explicit policy; it does not silently reverse Payment or complete/cancel an Order.
- A provider's `UNKNOWN` outcome must not trigger a blind retry of a non-idempotent payout.
- Internal settlement close cannot set Payment to `RECONCILED`, mark an Order complete, release Inventory, or mark Fulfillment delivered.
- Any separate Payment or Order command must pass its own authorization and invariant checks.

## Non-schema test plan

Extend `phase0/gap-1.15-payment-settlement-regression.mjs` and the existing marketplace bootstrap regression with:

1. Internal `SETTLED` leaves Payment state and payment-ledger entries unchanged.
2. Internal `SETTLED` without authenticated external evidence is not projected or described as externally paid.
3. Provider `ACCEPTED` / `PROCESSING` is not `CONFIRMED_PAID`.
4. Timeout after payout submission preserves `SUBMISSION_UNKNOWN`; retry performs status reconciliation with the same idempotency identity and cannot create a second payout.
5. Stale/out-of-order provider observations cannot regress finality.
6. Partial payout and multiple beneficiaries reconcile exactly in minor units.
7. Provider fee, Sellify fee, withholding/tax and FX provenance is immutable and reproducible from rule/version.
8. Duplicate and concurrent settlement commands are idempotent; stale expected versions fail.
9. Dispute, return and reversal create linked compensating records without editing historical entries.
10. Settlement commands do not mutate Payment, Order completion, Fulfillment or Inventory.
11. Tenant/account/provider cross-scope references fail closed.
12. Audit lineage links originating Payment, internal Settlement, external provider reference and correction chain.

## Explicit non-goals for this preparation branch

- No schema or migration changes.
- No Payment Core or settlement authority replacement.
- No change to current internal settlement statuses or API contracts.
- No payout provider integration or live payout request.
- No payment-ledger writes from settlement finalization.
- No implicit Payment, Order, Fulfillment or Inventory transitions.
- No UI claim of externally paid without authenticated provider evidence.

## Exit criteria for implementation work

Before runtime implementation, close the provider evidence dependency for the selected payout/status capability (#404), agree the internal-versus-external projection contract, and identify whether existing append-only evidence/audit records can carry the required provenance. Only propose a schema change if a concrete persistence gap is proven and separately reviewed.
