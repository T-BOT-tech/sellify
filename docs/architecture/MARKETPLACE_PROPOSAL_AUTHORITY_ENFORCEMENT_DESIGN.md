# Marketplace Proposal Authority Enforcement Design

Status: source-audited implementation design; no runtime implementation
Parent: PR #490 — Marketplace Lifecycle Policy Decision Register
Audit baseline: default branch source inspected 2026-12-24
Purpose: define the narrowest safe enforcement path for future connected-seller Proposal submission without creating a second authorization or membership authority.

## 1. Executive determination

The current contextual-role assignment store permits both canonical owners and managers to assign any role in the contextual-role allowlist, including `marketplace_seller_admin`. The manager restriction in the ordinary membership-role transition path (managers may assign only cashier, staff or viewer) does not apply to contextual-role assignment.

This distinction matters. If `marketplace_proposals:submit` is later granted to `marketplace_seller_admin`, a manager can currently delegate that permission indirectly by assigning the contextual role. A policy that denies managers direct Proposal submission would not close this delegation path.

**Recommended enforcement:** add a narrowly scoped owner-only guard for assigning and revoking the organization-scoped `marketplace_seller_admin` contextual role, inside the existing contextual-role store commands. Keep other contextual-role delegation unchanged. This is a proposed design, not an approved runtime change.

## 2. Source audit

Default-branch source inspected:

- `backend/lib/store-sqlite.js`
  - `CONTEXTUAL_ROLE_IDS` includes `marketplace_seller_admin` and `marketplace_seller_staff`.
  - `assignMembershipContextualRole(...)` calls `assertContextualRoleAssignable`, validates scope and target membership, then resolves the actor's active membership.
  - The actor guard accepts both `owner` and `manager`.
  - The function inserts/reactivates `membership_roles` and writes `membership.contextual_role.assigned` audit evidence.
  - This is the actual path that needs a role-specific restriction.
- `backend/lib/authorization.js`
  - Contextual seller roles currently grant Marketplace order operations, not Proposal submission.
  - The central permission catalog is the existing location for any future `marketplace_proposals:submit` permission and role grant.
- `backend/server.js`
  - B2B Quote commands resolve tenant context, require a tenant session and `b2b:quotes:manage`, require an idempotency key for creation, and delegate to canonical `createQuote`.
  - This remains the canonical Quote authority; it is not a public seller-response endpoint.
- `phase0/gap-5-iam-membership-contextual-role-regression.mjs`
  - Existing regression distinguishes ordinary membership-role transition rules from contextual-role assignment. New tests must exercise the contextual-role command itself, not infer its behavior from the ordinary role-change tests.

## 3. Proposed authorization contract

### Proposal command

A connected-seller Proposal submit command must require all of the following at command time:

1. Authenticated tenant session resolved for the exact seller tenant.
2. Actor's active membership in that tenant.
3. Central authorization permission `marketplace_proposals:submit`.
4. Active organization-scoped `marketplace_seller_admin` contextual role, or the existing canonical owner wildcard path if the approved policy retains it.
5. Seller participation status `APPROVED` and not suspended/revoked.
6. Requirement state permits responses.
7. Invitation is addressed to this seller participation and is still eligible.
8. Requirement revision and expected aggregate version match.
9. Idempotency key is valid and scoped to the authenticated seller/command.
10. Audit evidence is recorded atomically with the Proposal version.

Listing permissions, Marketplace order permissions, Supplier Network profile permissions and buyer-side actions do not satisfy this contract.

### Contextual-role delegation

Proposed narrow rule:

- Only an active canonical owner may assign or reactivate `marketplace_seller_admin`.
- Only an active canonical owner may revoke `marketplace_seller_admin`.
- A manager attempting either operation receives a stable 403 denial.
- Existing manager assignment/revocation of other contextual roles remains unchanged.
- Existing canonical owner wildcard behavior remains governed by central authorization; do not create an alternate role table.
- Scope must be organization-level for seller-admin. Reject LOCATION/RESOURCE scope for this role unless a separately approved policy defines its semantics.
- Assignment/revocation must retain existing membership tenant checks, target active membership checks and append-only audit behavior.

This rule must be enforced in the store layer, not only hidden in the UI or rejected in one HTTP handler. Any future route or internal caller of the store command must inherit the same guard.

## 4. Revocation and session semantics

Current contextual roles are loaded when a session is resolved. Therefore, a revoked role must be absent from the next newly resolved session/request. Do not assume an already-resolved in-memory request context changes retroactively.

Proposal submission must recheck the relevant authority inside the command's authoritative transaction or immediately at the store boundary, so a stale client-side role display cannot authorize a write.

If session tokens are long-lived, the implementation must ensure that the request path reloads or otherwise validates current membership-role status before accepting a Proposal. If the existing session resolver caches contextual roles, explicitly invalidate/reload that cache for the affected command. Do not invent a second revocation service.

## 5. Required regression matrix

| Scenario | Expected result |
| --- | --- |
| Owner assigns seller-admin to active same-tenant membership | Allowed; one active membership_roles row; audit records actor and target |
| Owner reactivates previously revoked seller-admin | Allowed; same canonical row reactivated; audit records change |
| Manager assigns seller-admin | 403; no row inserted/reactivated; no success audit |
| Manager revokes seller-admin | 403; role remains active; no success audit |
| Manager assigns an unrelated role already permitted by policy | Existing behavior unchanged |
| Owner assigns seller-staff | Existing policy behavior unchanged |
| Cross-tenant target membership | Denied; no mutation |
| Inactive target membership | Denied; no mutation |
| Seller-admin assigned with LOCATION or RESOURCE scope | Rejected unless explicitly approved contract supports it |
| Seller-admin revoked, next newly resolved request submits Proposal | 403 |
| Seller-admin revoked, stale browser still displays submit control | Server denies command |
| Seller participation PENDING_REVIEW/SUSPENDED/REVOKED | Proposal submission denied |
| Seller A uses Seller B invitation | Denied; no Proposal record |
| Buyer attempts seller Proposal command | Denied |
| Seller staff attempts Proposal submit | Denied unless a later explicit grant is approved |
| Duplicate idempotent submit | Same command result; no duplicate Proposal version |
| Same key with conflicting payload | Conflict; no second Proposal |
| Audit write failure | Entire Proposal/role mutation rolls back atomically |

## 6. Implementation sequence

1. Obtain explicit approval of the role-delegation policy and Proposal permission grant.
2. Add the central `marketplace_proposals:submit` permission and narrowly scoped role mapping in the existing authorization authority.
3. Add owner-only seller-admin assignment/revocation guard in the existing contextual-role store commands.
4. Add store regressions for allowed, denied, unchanged unrelated roles, tenant isolation and audit rollback.
5. Add HTTP regressions for tenant/session/permission/participation/Invitation/Requirement scope.
6. Implement Proposal persistence and immutable version commands only after the lifecycle and authority gates are accepted.
7. Preserve the existing Commerce Quote command as the only Quote creation authority.

Do not bundle unrelated role policy changes into this work. Do not make managers owner-like or restrict their ability to manage unrelated contextual roles.

## 7. Explicit non-goals

- No implementation in this document.
- No authentication/OIDC/provider changes or identity linking.
- No public/tenantless connected-seller Proposal endpoint.
- No duplicate authorization, membership, role, Proposal, Quote, Pricing or Catalog authority.
- No forced Workspace adoption for independent sellers.
- No AI/agent runtime.
- No schema migration, deployment, merge or production behavior change.
