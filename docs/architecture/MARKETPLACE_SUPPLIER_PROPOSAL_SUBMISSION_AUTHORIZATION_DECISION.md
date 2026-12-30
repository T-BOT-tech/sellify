# Marketplace Supplier Proposal Submission — Authorization Decision Proposal

Status: POL-01 and POL-02 approved by project owner on 2026-12-28; runtime permission not implemented or enabled
Parent: Marketplace Supplier Proposal Authority Readiness Audit
Scope: connected-seller Proposal submission only

## 1. Accepted policy

Introduce one purpose-specific permission:

`marketplace_proposals:submit`

Use the existing authorization engine in `backend/lib/authorization.js`. Do not create a Marketplace-specific permission registry, seller identity system, authentication provider, or parallel authorization service.

This is the accepted least-privilege policy, not an authorization change. Approval settles the policy choice only; runtime work remains gated by role-assignment and revocation implementation, regression evidence, legacy-assignment reconciliation, and the remaining lifecycle/ownership prerequisites.

## 2. Initial role policy

| Actor authority | Proposal submission |
| --- | --- |
| Canonical organization owner | Allowed by the existing owner wildcard, subject to all Marketplace command preconditions |
| Active, organization-scoped `marketplace_seller_admin` contextual role | Allowed to receive `marketplace_proposals:submit`, subject to APPROVED seller participation and all command-time checks |
| `marketplace_seller_staff` contextual role | Denied initially; may prepare internal work only if a separate non-submission capability is later justified |
| Canonical manager without the seller-admin contextual role | Denied |
| Buyer, viewer, cashier, ordinary staff, public visitor | Denied |
| Independent seller without connected seller authority | Not eligible for this connected-seller command; continue through external inquiry until a separate external-seller authority is designed and approved |

Rationale: submission creates a supplier-authored, externally visible commercial response. It is a higher-impact action than viewing or managing a Listing draft. Existing seller staff permissions cover Marketplace order operations and Listing view/manage; they do not prove delegated authority to make supplier proposals.

The owner wildcard is existing platform policy and is not changed here. All domain-level preconditions still apply to owners.

## 3. Required command-time checks

Every create, submit, revise, withdraw, and supersede command must enforce the applicable checks on the server. At minimum, Proposal submission must verify:

1. A valid tenant session with a server-established actor and canonical organization.
2. The actor's organization exactly matches the seller participation organization and seller tenant.
3. The actor has `marketplace_proposals:submit` under the existing authorization engine.
4. The seller participation exists, is `APPROVED`, and is not suspended, revoked, or otherwise ineligible.
5. The actor's seller role is currently effective for that organization; stale client/UI permission state is ignored.
6. The Requirement and Invitation are addressable by this seller, and their state, scope, and visibility permit a response.
7. The command is idempotent, version-checked, and audited with actor, organization, seller participation, Requirement, Invitation, and Proposal lineage.
8. The exact submitted Proposal version is immutable after submission; corrections create a new version.
9. Authorization and participation are rechecked within the same transactional boundary as the state transition, to prevent revocation or concurrent state changes from being bypassed.

A role grant alone never substitutes for approved seller participation. Approved participation alone never substitutes for actor authorization.

## 4. Permission placement

When implemented, add `marketplace_proposals:submit` to the existing `marketplace_seller_admin` contextual role only for the initial connected-seller release, and only for ORGANIZATION scope with a null scope ID. Existing owner wildcard authority remains subject to every domain precondition.

Do not add it to `marketplace_seller_staff`, the canonical `manager` role, or the general `marketplace_listings:manage` permission. Do not infer it from Listing management.

The existing authorization engine already combines the actor's canonical role and effective organization-scoped contextual roles. The implementation should use that mechanism and existing membership-role assignment/revocation paths. It must not accept role names or permissions supplied by the client.

POL-01 settles the delegation rule: only an active canonical organization owner may assign, reactivate, or revoke organization-scoped `marketplace_seller_admin`. Canonical managers may continue managing unrelated contextual roles under existing policy, but cannot grant or revoke this role. Enforce this restriction in the existing store command as well as any route-level checks. Revocation must affect the next newly authenticated command. Do not invent a second grant store.

## 5. Seller participation state

For durable supplier-authored Proposals, require `APPROVED` participation.

Do not copy the Listing draft rule that permits `PENDING_REVIEW` sellers to create and submit Listing drafts. A Listing awaiting moderation is not equivalent to authority to send a commercial response to a buyer.

Participation revocation, suspension, or rejection must deny new Proposal commands immediately. Existing Proposal versions remain immutable and auditable; their buyer visibility and lifecycle response must be governed by a separate explicit moderation/withdrawal policy, not silently deleted.

## 6. Separate independent-seller path

This permission is not a solution for independent sellers and must not be applied to public visitors or buyer browser sessions.

Independent sellers remain discoverable through approved public projections and can receive buyer-controlled inquiries through approved external channels. A reply received outside Sellify remains buyer-recorded and unverified. Do not create fake tenant, user, customer, Catalog, or Supplier Network records to simulate authorship.

A future independent-seller Proposal path requires a separately reviewed proof-of-control, actor lifecycle, revocation, recovery, abuse/rate-limit, audit, privacy, and dispute model. No authentication provider is selected or changed by this proposal.

## 7. Required regression matrix

- Owner with valid seller organization and APPROVED participation can submit; owner without participation cannot.
- `marketplace_seller_admin` with valid organization-scoped assignment and APPROVED participation can submit.
- `marketplace_seller_staff` cannot submit, even if it can manage Listings and Marketplace orders.
- Canonical manager without explicit Proposal permission is denied.
- A role assignment scoped to another organization is denied.
- Revoked/removed contextual role is denied on the next command.
- PENDING_REVIEW, SUSPENDED, REJECTED, or revoked seller participation is denied.
- Public profile, public Listing, declared capacity, or buyer-local response cannot establish seller authorship.
- Buyer, tenantless, cross-tenant, and unauthenticated callers are denied.
- Requirement/Invitation scope and visibility are enforced.
- Concurrent role/participation revocation and submission cannot produce an unauthorized accepted state.
- Idempotency replay, payload conflict, expected-version conflict, immutable versions, and append-only audit are verified.
- No implicit Commerce Quote, Order, Procurement Award/PO, Payment, Inventory, Booking, Fulfillment, or Logistics side effect occurs.

## 8. Explicit non-goals

- No code or authorization matrix changes in this proposal.
- No authentication/OIDC/provider, buyer identity, or identity-linking work.
- No public or tenantless Proposal submission.
- No independent-seller identity or proof-of-control implementation.
- No widening of Listing permissions.
- No Quote creation or acceptance from Proposal submission.
- No AI/agent runtime.
- No migration, deployment, merge, or production behavior change.

## 9. Accepted decision and remaining runtime gates

The project owner approved POL-01 and POL-02 on 2026-12-28:

1. The purpose-specific permission is `marketplace_proposals:submit`.
2. Initial connected-seller submission authority is limited to canonical organization owners (under existing owner wildcard authority) and active, ORGANIZATION-scoped `marketplace_seller_admin` assignments.
3. Only canonical organization owners may assign, reactivate, or revoke organization-scoped `marketplace_seller_admin`; canonical managers cannot do so. Manager administration of unrelated contextual roles remains unchanged.
4. `marketplace_seller_staff` and ordinary managers without seller-admin authority are denied.
5. Durable Proposal submission requires APPROVED, active seller participation and all tenant, Requirement, Invitation, version, idempotency, and audit checks at command time.
6. Existing membership-role and central authorization authorities must be reused; no parallel authority is permitted.

**Approval is not implementation or enablement.** Keep Proposal submission disabled until the owner-only store guard and regressions are implemented, organization-only permission scope is enforced, existing active seller-admin assignments are reconciled against historical audit evidence and owner-ratified where required, and the Proposal command/lifecycle prerequisites are proven. Production reconciliation has not been completed because an authorized consistent production database snapshot is not currently accessible.


## 10. Source-audited role delegation and revocation behavior

A follow-up inspection of the current membership implementation confirms:

- Contextual role assignment is exposed through the existing membership-contextual-role command and guarded by `membership:role:manage`.
- The persistence layer additionally requires the assigning actor to be an active canonical `owner` or `manager`, and the target to be an active membership in the same tenant.
- The existing assignable-role allowlist includes `marketplace_seller_admin` and `marketplace_seller_staff`; the role assignment is stored in the existing `membership_roles` authority and audited.
- Contextual roles are loaded from active `membership_roles` rows when the session is resolved. Revocation therefore affects authorization on the next newly resolved request/session, rather than relying on a client-held role claim.

**Delegation consequence:** although a canonical manager without `marketplace_seller_admin` is denied the Proposal command itself, the current membership policy allows that manager to assign `marketplace_seller_admin` to another active member. That assignment indirectly delegates Proposal submission if the proposed permission is added to the role.

This is an explicit policy choice that must be settled before runtime implementation:

- **Option A — manager delegation allowed:** preserve the existing owner/manager contextual-role assignment model. Any active owner or manager may assign/revoke `marketplace_seller_admin`; only members with that effective role (or the existing owner wildcard) can submit Proposals, subject to APPROVED seller participation and all command checks.
- **Option B — owner-only seller-admin delegation:** add a narrowly scoped restriction within the existing membership-role assignment authority so only an owner may assign/revoke `marketplace_seller_admin`. Do not create a separate role-grant table or bypass the existing membership audit path.

Recommendation: Option A is the lower-change, consistent reuse of the current organization delegation model, provided the organization accepts managers as trusted role administrators. If that trust boundary is too broad, choose Option B explicitly before enabling Proposal submission.

The source also resolves active contextual-role assignments from the database when a session is resolved, so revocation is reflected on the next request that resolves the session. A Proposal command must still perform its authorization and participation checks server-side at command time; it must not trust a previously rendered UI permission.
