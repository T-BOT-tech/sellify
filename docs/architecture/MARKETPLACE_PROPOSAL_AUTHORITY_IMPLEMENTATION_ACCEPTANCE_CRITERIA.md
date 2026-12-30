# Marketplace Proposal Authority — Implementation Acceptance Criteria

Status: implementation acceptance gate for POL-01/POL-02, which were approved by the project owner on 2026-12-28; runtime permission is not implemented or enabled
Related architecture:
- `MARKETPLACE_PROPOSAL_AUTHORITY_ENFORCEMENT_DESIGN.md`
- `MARKETPLACE_SUPPLIER_PROPOSAL_SUBMISSION_AUTHORIZATION_DECISION.md`
- `MARKETPLACE_REQUIREMENT_INVITATION_PROPOSAL_LIFECYCLE_CONTRACT.md`
- Issue #463 — Connect requirement-first sourcing to public Marketplace buyer journey

Audit baseline: `main` source inspected 2026-12-24
Scope: connected-seller, supplier-authored Marketplace Proposal submission only.

## 1. Purpose and status

This document converts the source-audited design and the already-approved POL-01/POL-02 decisions into testable acceptance criteria. Policy approval does not itself authorize production changes or enable Proposal submission.

No authentication/OIDC/provider, identity-linking, buyer identity recovery, runtime authorization, schema, production, or deployment change is included.

## 2. Verified current-source facts

1. `backend/lib/store-sqlite.js` includes `marketplace_seller_admin` and `marketplace_seller_staff` in `CONTEXTUAL_ROLE_IDS`.
2. `assignMembershipContextualRole(...)` accepts an active actor whose canonical membership role is `owner` or `manager`. It persists/reactivates the role in `membership_roles` and records `membership.contextual_role.assigned`.
3. `revokeMembershipContextualRole(...)` independently accepts an active actor whose canonical membership role is `owner` or `manager`. It revokes the active `membership_roles` row and records `membership.contextual_role.revoked`.
4. The ordinary `changeMembershipRole(...)` manager restrictions do not govern either contextual-role command.
5. `backend/lib/authorization.js` currently grants `marketplace_seller_admin` and `marketplace_seller_staff` Marketplace order view/update permissions only. It does not currently grant `marketplace_proposals:submit`.
6. `authenticateSessionToken(...)` joins the current membership and queries active `membership_roles` rows while authenticating the token. Role revocation is reflected on the next authenticated request; it does not retroactively mutate an already-running request context.
7. The HTTP handlers for contextual-role assignment and revocation in `backend/server.js` both require the existing `membership:role:manage` authorization, then delegate to the corresponding store command. This is a general membership-management gate, not a seller-admin-specific owner-only restriction. The proposed seller-admin owner-only rule must also be enforced in the store command so alternate/internal callers cannot bypass it.
8. `backend/server.js` resolves a tenant-scoped session in `requireSession`; this is not a tenantless/public connected-seller command path.

**Existing implementation leverage:** the same store file already uses explicit `BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK` blocks around state mutation plus audit in other domains, including Pack lifecycle, Telegram storefront configuration, and Supplier Network records. The contextual-role commands can follow this established local pattern; no new transaction framework is required.

These facts are source observations, not policy approvals.

## 3. Approved policy decisions and remaining design gates

The project owner explicitly approved POL-01 and POL-02 on 2026-12-28. The following are settled policy decisions, not pending approval:

| Decision | Approved policy | Implementation state |
| --- | --- | --- |
| Proposal submit permission | Purpose-specific `marketplace_proposals:submit` in the existing central authorization catalog | Not implemented |
| Initial submit grant | Canonical owner wildcard retained; active, ORGANIZATION-scoped `marketplace_seller_admin` only | Not implemented |
| Seller staff | No Proposal submission grant | Not implemented/tested |
| Canonical owner | May submit only subject to seller participation and every domain command invariant | Existing owner wildcard; command gate remains required |
| Seller-admin delegation | Only active canonical organization owners may assign, reactivate or revoke organization-scoped `marketplace_seller_admin` | Guard not merged to main |
| Manager delegation | Managers cannot grant/revoke seller-admin; unrelated contextual-role administration remains unchanged | Guard not merged to main |
| Seller scope | Proposal permission requires ORGANIZATION scope with null scope ID; LOCATION/RESOURCE assignments do not confer it | Not implemented/tested |
| Seller participation | Must be APPROVED, active and not suspended/revoked | Command gate not implemented |

The accepted policy does not authorize immediate production permission enablement. Implementation must satisfy the acceptance criteria below, and the existing active seller-admin population must be reconciled before the Proposal permission is enabled.

## 4. Store-layer acceptance criteria

### AC-S1 — owner assignment

Given an active canonical owner, an active target membership in the same tenant, and an organization-scoped `marketplace_seller_admin` assignment request:

- the command succeeds;
- exactly one canonical active assignment exists for that membership, role and scope;
- an existing revoked row is reactivated rather than duplicated;
- the existing audit event records actor, target, role and scope.

### AC-S2 — manager assignment denial

Given an active canonical manager who passes the existing general `membership:role:manage` route permission:

- assignment or reactivation of `marketplace_seller_admin` returns a stable 403;
- no role row is inserted, reactivated or otherwise changed;
- no success audit event is written.

### AC-S3 — owner revocation

Given an active canonical owner and an active same-tenant target membership:

- revocation succeeds;
- the canonical assignment becomes revoked;
- the existing revocation audit event records actor, target, role and scope.

### AC-S4 — manager revocation denial

Given an active canonical manager who passes the existing general `membership:role:manage` route permission:

- revocation of `marketplace_seller_admin` returns a stable 403;
- the assignment remains active;
- no success audit event is written.

### AC-S5 — unrelated contextual roles remain unchanged

The proposed guard applies only to `marketplace_seller_admin`. Existing manager assignment/revocation behavior for unrelated contextual roles remains unchanged. The change must not silently restrict or expand other roles, including `marketplace_seller_staff`.

### AC-S6 — tenant and target integrity

Cross-tenant targets, missing targets, inactive targets and invalid scopes remain denied under existing validation. No caller may bypass the store-layer rule by invoking a different route or internal command.

### AC-S7 — organization scope only

Under the proposed default, `marketplace_seller_admin` must use `scope_type = ORGANIZATION` and null scope ID. LOCATION or RESOURCE assignment attempts are rejected. Do not change scope semantics for other contextual roles.

### AC-S8 — atomic audit

Implementation must introduce or reuse an explicit SQLite transaction around the role mutation and its audit insert. The current source does not provide this guarantee. If the audit insert fails, the role mutation must roll back; if the role mutation fails, no success audit may remain. Tests must inject or simulate audit failure and verify the persisted role row and audit ledger both remain unchanged. Do not claim this is already atomic.

**Implementation cross-reference (not yet merged):** PR #497 (`fix(iam): preserve contextual role audit atomicity on current main`, exact head `0b18fe7c717bc4f283ac517c8dd7d4e39edfafca`) implements this transaction boundary for contextual-role assignment, reactivation and revocation. Its SQLite regression forces audit insert failures and verifies role-row rollback and audit hash-chain stability; it also covers successful organization-scope reactivation. All 15 exact-head GitHub checks were observed successful on 2026-12-30. PR #497 remains draft/open/unmerged, so AC-S8 is **implemented and tested on the PR #497 branch only**, not yet satisfied by `main`. Reuse this work rather than duplicating the transaction implementation. The Proposal command still needs its own atomic Proposal-version-plus-audit transaction.

**Owner-only guard cross-reference (not yet merged):** PR #498 (`fix(marketplace): restrict seller-admin delegation to owners`, exact head `a87ac6c43f8c1c1369824c444ea3f57cef9e0219`) implements the approved POL-01 store-command restriction and rejects non-organization seller-admin scopes. It preserves manager behavior for unrelated contextual roles. All 13 exact-head GitHub checks were observed successful on 2026-12-30. PR #498 is stacked on PR #497 and must not merge independently; it does not add `marketplace_proposals:submit` or reconcile legacy production assignments.

## 5. Authorization acceptance criteria

### AC-A1 — purpose-specific permission

Add `marketplace_proposals:submit` only to the existing central authorization catalog and approved role mapping. Do not reuse `marketplace_listings:manage`, `marketplace_orders:update`, Supplier Network permissions or generic tenant management.

### AC-A2 — contextual role scope

The permission is effective only when the active session's contextual role is `marketplace_seller_admin` at ORGANIZATION scope for the authenticated seller organization.

### AC-A3 — owner wildcard is not a lifecycle bypass

If canonical owners retain wildcard authorization, they must still pass every seller participation, Requirement, Invitation, version, idempotency and tenant-isolation invariant. Authorization alone must never create a Proposal for an unapproved or unrelated seller.

### AC-A4 — staff denied by default

`marketplace_seller_staff` cannot submit Proposals unless a later explicit policy decision and separate grant are approved.

### AC-A5 — no UI-only enforcement

Hiding or disabling the submit control is supplementary UX. The server command must independently deny unauthorized writes.

### AC-A6 — Proposal permission must respect contextual-role scope

The current authorization resolver evaluates contextual-role scope, then reduces effective roles to role identifiers before permission lookup. If `marketplace_proposals:submit` is added to the existing `marketplace_seller_admin` permission set without an additional scope condition, an already-active LOCATION-scoped seller-admin assignment could inherit Proposal submission authority at that location.

- The new Proposal permission must be effective for `marketplace_seller_admin` only when the active assignment is `scope_type = ORGANIZATION` with a null scope ID.
- LOCATION- or RESOURCE-scoped seller-admin assignments must not confer Proposal submission.
- Do not globally change the existing scope behavior of seller-admin's current Marketplace order permissions merely to constrain this new action.
- Test organization-scoped allow, location-scoped deny, resource-scoped deny, and preservation of existing unrelated permission behavior.

### AC-A7 — existing seller-admin assignment reconciliation before permission enablement

The current source permits both owners and managers to assign/reactivate and revoke contextual roles, including seller-admin. The store command also permits an actor to target their own active membership. Therefore changing the command to owner-only prevents future manager delegation, but it does not establish who created already-active seller-admin assignments.

**Before enabling `marketplace_proposals:submit`:**

1. Enumerate active `marketplace_seller_admin` assignments across all supported scopes using the canonical membership-role records.
2. Reconcile each active assignment with its append-only assignment audit evidence, including actor, target, organization and scope.
3. Identify assignments created or reactivated by a manager, assignments whose actor provenance is missing/ambiguous, and non-organization-scoped assignments. The audit event's `changedByUserId` identifies the actor, but by itself does not prove that actor was a canonical owner at the time; use existing historical membership-transition evidence where available, otherwise classify owner status at assignment time as UNKNOWN.
4. Require canonical-owner ratification of any existing active seller-admin assignment whose provenance does not satisfy the approved owner-only rule. Do not silently grandfather it or infer approval from current status.
5. Ratification must itself leave owner-attributed audit evidence. The current assignment command returns an idempotent no-op for an already-active row and does not append a new audit event, so calling it again is not ratification. If using only existing commands, the controlled revoke-then-reassign sequence creates explicit revocation and owner assignment events; do not grant Proposal permission until the owner-authorized state is re-established. Any alternative ratification command must reuse the existing membership-role and audit authorities, not add a parallel registry.
6. Revoke or leave ineligible assignments without Proposal permission until the owner-authorized state is established. Preserve audit history; do not rewrite historical actor attribution.
7. Verify that no manager can retain Proposal submission merely through a legacy manager-created or self-assigned seller-admin role.

This is a pre-enablement reconciliation gate, not an instruction to perform an unapproved production data mutation. The repository does not prove the current production assignment population or its audit completeness. As of 2026-12-30, the authorized production database and a consistent backup/snapshot are not accessible, and PR #499's read-only report has not been run against a real production snapshot. Therefore reconciliation is **not complete**; do not infer that any active assignment is safe, unsafe, absent or owner-ratified.

**Implementation leverage:** use the existing `membership_roles` records and append-only audit events; do not create a parallel delegation registry. A read-only reconciliation report/test fixture should be sufficient to establish the required evidence before any controlled remediation is proposed.

**Read-only tool cross-reference (not production-validated):** PR #499 (`feat(audit): add read-only seller-admin legacy reconciliation`, exact head `91df1b94104ce5d67b9d935fa73dea426a503ec1`) implements a read-only Node 24 report and synthetic fixtures for assignment provenance, historical actor-role reconstruction, audit-chain integrity and organization scope. All 10 exact-head GitHub checks, including the dedicated reconciliation workflow, were observed successful on 2026-12-30. The report has **not** been run against a real production snapshot because the authorized database/consistent backup is not accessible. Synthetic success is not production reconciliation; no current assignment population or production safety conclusion can be inferred.

## 6. Proposal command acceptance criteria

A future connected-seller submit command must verify, at the authoritative command boundary:

1. The bearer session is valid and bound to the exact tenant in the route.
2. The actor's active membership belongs to that tenant.
3. The actor has the approved Proposal-specific permission under current contextual-role state.
4. The seller participation belongs to the tenant's canonical organization and is APPROVED, active, and not suspended or revoked.
5. The Requirement is in a state that permits supplier responses.
6. The Invitation belongs to the Requirement and is addressed to the submitting seller participation.
7. The Invitation is still eligible and has not been withdrawn, expired or closed.
8. The submitted Requirement revision is current or explicitly accepted under the amendment/reconfirmation policy.
9. The expected aggregate version matches; stale writes return a conflict without mutation.
10. The idempotency key is present, bounded, scoped to seller/command, and replay-safe.
11. A new immutable Proposal version is created; submitted versions are never edited in place.
12. The command records append-only audit evidence atomically with the Proposal version.
13. A buyer, another supplier, a public profile viewer or a local-draft owner cannot submit on behalf of this seller.
14. No Proposal submission implicitly creates a Commerce Quote, Procurement Award/PO, seller Order, Payment, Inventory movement/reservation, Booking, Fulfillment or Logistics commitment.

## 7. Revocation and current-request behavior

- Revoking seller-admin must remove the role from the next request authenticated by `authenticateSessionToken`.
- A stale browser session display or cached client permission cannot authorize a command.
- The Proposal command must use the authenticated request's current server-resolved authority and must not trust client-supplied roles.
- A request already executing with an authenticated context is not retroactively rewritten. Define and test the command's transaction/authorization ordering so a concurrent revocation cannot produce an unintended authorization race.
- Do not add a parallel session-revocation service or identity provider mechanism.

## 8. Required regression matrix

| Test | Expected result |
| --- | --- |
| Owner assigns seller-admin to active same-tenant member | Allowed; one active row; audit |
| Owner reactivates revoked seller-admin | Allowed; one canonical row; audit |
| Manager passes generic route permission but assigns seller-admin | Store returns 403; no mutation or success audit |
| Manager reactivates revoked seller-admin | 403; no mutation or success audit |
| Owner revokes seller-admin | Revoked; audit |
| Manager passes generic route permission but revokes seller-admin | Store returns 403; assignment remains active |
| Manager assigns/revokes an unrelated role currently permitted | Existing behavior unchanged |
| Seller-admin LOCATION/RESOURCE scope | Rejected |
| Cross-tenant or inactive target | Denied |
| Seller staff submits Proposal | 403 |
| Manager without seller-admin submits Proposal | 403 |
| Owner submits for unapproved seller participation | Denied |
| Approved seller submits against another seller's Invitation | Denied |
| Buyer attempts seller Proposal command | Denied |
| Stale Requirement revision | Conflict/reconfirmation path; no silent acceptance |
| Stale expected aggregate version | Conflict; no mutation |
| Same idempotency key and same payload | Original result replayed |
| Same idempotency key and conflicting payload | Conflict; no second version |
| Role revoked, then next request submits | 403 |
| UI still shows stale submit control after revocation | Server returns 403 |
| Audit persistence fails | Proposal/role mutation rolls back atomically |
| Proposal submitted successfully | No Quote/Order/Procurement/Payment/Inventory/Booking/Fulfillment/Logistics side effects |

## 9. Implementation sequence and stop gates

1. Implement and test the approved owner-only contextual-role assignment/reactivation/revocation guard in the existing membership authority.
2. Add the purpose-specific permission to the existing central authorization authority, restricted to ORGANIZATION-scoped seller-admin assignments.
3. Complete legacy seller-admin assignment reconciliation and any required owner ratification before enabling the permission; do not bypass this gate because the production snapshot is currently inaccessible.
4. Add store-level and HTTP-level regression tests for role scope, tenant isolation, revocation and all Proposal command invariants.
5. Implement Requirement/Invitation/Proposal persistence only after lifecycle policy closure and server-verifiable buyer/seller ownership authorities are verified.
6. Implement Proposal → Commerce Quote handoff as a separate explicit step through the existing seller-side Quote command.

Stop if the existing command transaction cannot guarantee tenant isolation, current authorization, idempotency and audit atomicity. Do not compensate by creating a parallel authority.

## 10. Explicit non-goals

- Authentication/OIDC/provider changes, identity linking or buyer recovery.
- Public/tenantless connected-seller Proposal submission.
- Reusing Listing permissions for Proposal submission.
- Forcing independent sellers into Workspace or fabricating tenant, user, customer or Catalog records.
- Treating buyer-entered local response notes as supplier-authored Proposals.
- Automatic Quote creation or acceptance.
- Procurement Award/PO, Payment, Inventory, Booking, Fulfillment or Logistics side effects.
- AI/agent runtime.
- Production migrations, deployment, merge or production behavior changes.
