# B4 — Accepted B2B Quote to Canonical Commerce Order

Status: integrated on `main`; current-main regression coverage verified; deployment/production operation not certified  
Integrated implementation: PR #369/#370 lineage; canonical conversion migration: 94  
Verification baseline: `7570ffb4ae15617702ecc8d46ddec513a620c9ec` (main snapshot audited 2026-12-21)

## Scope

Create a seller-side canonical Commerce Order from an already accepted B2B Quote. Keep the buyer-side Purchase Order separate. This change must not alter PR #365 or marketplace checkout semantics.

## Existing authority boundaries verified on the base branch

- `quotes` and `quote_items` are the B2B commercial proposal authority.
- `transitionQuote` serializes Quote state changes and writes `b2b.quote.transitioned` audit events.
- `createPurchaseOrder` creates buyer-side Purchase Orders from accepted Quotes; it is not a seller Order creator.
- Seller Orders are stored in `orders` and projected by `orderFromRow` / `getOrders`.
- `ensureCanonicalPaymentForOrder` creates a canonical `UNPAID` payment linkage shell; it does not authorize or capture funds.
- `saveQueuedOrders` is not a safe conversion shortcut: it evaluates pricing under the POS profile and can mark valid B2B Quote prices as requiring review.
- Marketplace checkout is a separate buyer checkout flow with marketplace-specific inventory, fulfillment, and payment-allocation records. B4 must not invoke it.

## Conversion contract

1. Require an authenticated tenant session and the existing `b2b:quotes:manage` permission. The active authorization registry already defines this permission for owner/manager; do not invent a parallel permission unless a later role-separation decision requires it.
2. Require the Quote to exist in the caller's organization and be `ACCEPTED`.
3. Require explicit customer-acceptance evidence: accepted=true, an allowed evidence type, and a bounded non-empty evidence reference. Evidence types should align with the existing service-delivery contract: `customer_message`, `telegram_confirmation`, `recorded_verbal_consent`, `signed_confirmation`. The application records the operator-supplied reference/attestation; it does not independently retrieve or authenticate the underlying message, document, or recording. Do not represent this field as independently verified proof.
4. Require a caller-supplied idempotency key. Bind it to organization + Quote + canonical request hash. Reusing a key with a different payload must fail with HTTP 409.
5. Enforce one canonical seller Order per Quote with a database uniqueness constraint or an equivalent transactionally enforced unique conversion record. Repeated identical requests return the original Order.
6. Use `BEGIN IMMEDIATE` (or the repository's transaction helper) to atomically create the Order, canonical UNPAID payment shell, conversion record, and audit event. Any failure must roll back all of them.
7. Copy Quote lines as immutable commercial snapshots, and copy the Quote's Offering-level fixed-bundle pricing snapshots verbatim into the seller Order's `offering_pricing` field: product/service item identity, description, exact quantity and unit precision, unit price, currency, line total, pricing evaluation, and Offering version/component provenance. Never re-read current Catalog/Offering/Pricing to recalculate accepted amounts.
8. Store explicit source lineage on the Order: source type `B2B_QUOTE`, source Quote ID/number, acceptance evidence, and conversion idempotency key/hash.
9. Keep payment UNPAID. No payment capture, verification, settlement, or reconciliation is performed.
10. Do not reserve/deduct inventory at conversion. Physical inventory remains under the canonical inventory movement authority and is handled by the appropriate later execution step.
11. Do not create marketplace parent orders, seller marketplace orders, marketplace inventory reservations, or marketplace payment allocations.
12. Preserve service lines as service items. Do not automatically create service bookings; those require their own scheduling/availability and acceptance workflow.
13. Audit event should record Quote ID, resulting Order ID, customer ID, total/currency, actor, and evidence reference, with Quote lineage. Audit insertion failure must roll back the conversion.

## Required regression coverage

- Only ACCEPTED Quotes convert; DRAFT/SENT/REJECTED/EXPIRED/CANCELLED are rejected.
- Quote must belong to the tenant organization and customer must still be valid for the organization.
- Missing/invalid acceptance evidence is rejected.
- First conversion creates exactly one seller Order and one UNPAID payment shell.
- Replaying the same idempotency key and request returns the same Order.
- Same idempotency key with a different request conflicts.
- Different idempotency keys cannot create multiple Orders for one Quote.
- Concurrent conversion requests create one Order, one payment shell, one conversion record, and one conversion audit event.
- Snapshot values remain identical after Catalog, Offering, and Pricing are changed.
- Fractional quantities retain exact scaled units and precision.
- DISPLAY_ONLY and CHARGEABLE lines preserve their treatment and evaluation; no new pricing evaluation occurs.
- Service lines remain service lines; no service booking is silently created.
- Inventory movement/reservation tables remain unchanged by conversion.
- Payment remains UNPAID; no ledger financial transition is created.
- Buyer Purchase Order remains independent and can coexist with the seller Order.
- Audit failure rolls back Order, payment shell, and conversion record.
- Unauthorized roles cannot convert; tenant isolation is enforced.

## Implementation sequence

1. **Completed on main:** migration 94 adds conversion idempotency and one-to-one Quote uniqueness without rewriting historical migrations.
2. **Completed:** store-layer conversion uses immutable Quote snapshots and existing canonical Order/payment linkage.
3. **Completed:** authenticated POST conversion route uses the existing `b2b:quotes:manage` permission.
4. **Completed:** Quotes workspace action is limited to ACCEPTED Quotes, collects explicit evidence, and displays the resulting seller Order.
5. **Completed:** store and real HTTP regressions cover concurrency, replay/conflict, authorization, tenant isolation, rollback, and canonical Orders projection.
6. **Integrated and current-main CI verified:** the baseline workflow executes the B4 accepted-Quote-to-seller-Order regression; current main's baseline run passed. This is source/CI evidence, not deployment or production certification.

## Implementation notes

- Migration 92 adds `b2b_quote_order_conversions`, enforcing one conversion per organization/Quote and one use per organization/idempotency key.
- `createOrderFromAcceptedQuote` uses `BEGIN IMMEDIATE`, copies Quote line snapshots into the seller Order projection, creates the canonical UNPAID payment shell, records conversion lineage, and writes the conversion audit event in the same transaction. It uses a collision-resistant local Order key and verifies the inserted canonical Order row before creating dependent records; this guards against the shared legacy `INSERT OR IGNORE` helper silently skipping an Order.
- The authenticated endpoint is `POST /tenants/:chatId/b2b/quotes/:quoteId/convert`; the idempotency key is accepted through the `Idempotency-Key` header.
- The Quotes workspace exposes conversion only for ACCEPTED Quotes and collects an operator-recorded customer acceptance reference. The reference is not independently verified by this feature. Client-side pricing snapshot/cache correctness is handled separately in PR #368; it is not part of this conversion transaction.
- The B4 regression covers Quote snapshot preservation after Catalog changes, exact fractional quantity fields, idempotency conflict/replay, concurrent retry convergence, unpaid payment linkage, inventory movement non-mutation, PO coexistence, audit-failure rollback, real HTTP route execution, authorization denial, tenant isolation, and Orders projection visibility. The B4 regression is part of the current main baseline and passed in the exact-main verification run recorded in the current-main audit.
