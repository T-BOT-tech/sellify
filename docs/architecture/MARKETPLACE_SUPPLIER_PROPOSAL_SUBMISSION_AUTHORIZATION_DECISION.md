# Marketplace Supplier Proposal Submission — Authorization Decision Proposal

Status: proposed policy for review; not implemented
Parent: Marketplace Supplier Proposal Authority Readiness Audit
Scope: connected-seller Proposal submission only

## 1. Recommendation

Introduce one purpose-specific permission:

`marketplace_proposals:submit`

Use the existing authorization engine in `backend/lib/authorization.js`. Do not create a Marketplace-specific permission registry, seller identity system, authentication provider, or parallel authorization service.

This is a proposed least-privilege policy, not an authorization change. Runtime work must wait until this policy is accepted and its role-assignment and revocation behavior is covered by tests.

## 2. Initial role policy

| Actor authority | Proposal submission |
| --- | --- |
| Canonical organization owner | Allowed by the existing owner wildcard, subject to all Marketplace command preconditions |
| `marketplace_seller_admin` contextual role | Recommended to receive `marketplace_proposals:submit` |
| `marketplace_seller_staff` contextual role | Denied initially; may prepare internal work only if a separate non-submission capability is later justified |
| Canonical manager without the seller-admin contextual role | Denied unless a separately reviewed policy explicitly grants the permission |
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

If accepted, add `marketplace_proposals:submit` to the existing `marketplace_seller_admin` contextual role only for the initial connected-seller release.

Do not add it to `marketplace_seller_staff`, the canonical `manager` role, or the general `marketplace_listings:manage` permission. Do not infer it from Listing management.

The existing authorization engine already combines the actor's canonical role and effective organization-scoped contextual roles. The implementation should use that mechanism and existing membership-role assignment/revocation paths. It must not accept role names or permissions supplied by the client.

Before implementation, verify that contextual role assignment is itself restricted to authorized organization administrators and that removal takes effect on the next command. If either condition is not proven, stop and resolve it within the existing membership/authorization authority; do not invent a second grant store.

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

## 9. Decision required before runtime implementation

Review and accept or amend:

1. The permission name `marketplace_proposals:submit`.
2. Initial grant to `marketplace_seller_admin` only, with existing owner wildcard retained.
3. Explicit denial for `marketplace_seller_staff` and canonical manager unless separately granted.
4. APPROVED-only seller participation for durable Proposal submission.
5. Reuse of existing organization-scoped contextual role assignment and revocation.

Until these points are accepted and source-verified, keep Proposal submission design-only. This preserves a narrow, testable path without weakening the independent-seller marketplace model.
