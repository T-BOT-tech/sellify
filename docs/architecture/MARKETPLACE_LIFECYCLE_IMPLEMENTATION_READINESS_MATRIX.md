# Marketplace Lifecycle Implementation Readiness Matrix

Status: source-audited implementation planning; documentation only; not implemented
Audit baseline: repository default branch source inspected on 2026-12-24; lifecycle contract PR #488 and its unmerged dependency stack reviewed.
Parent: PR #488 — Marketplace Requirement, Invitation, Proposal and Clarification Lifecycle Contract.
Purpose: identify what can be reused, what is missing, what is blocked by authority/policy, and the safest first implementation sequence without narrowing the Marketplace vision.

## 1. Executive determination

The full Marketplace sourcing lifecycle is architecturally coherent, but **durable Requirement → Invitation → supplier-authored Proposal runtime is not yet ready to implement safely**.

The main blockers are not UI limitations:
1. The current public buyer journey does not establish a durable buyer ownership authority. The buyer-principal work in PR #441 is unmerged and must not be assumed to exist on main; identity linking/recovery remains out of scope.
2. Connected-seller Listing participation/runtime work in PR #451 is unmerged. Even that work grants Listing management, not Proposal authorship.
3. The purpose-specific `marketplace_proposals:submit` permission and its role-delegation policy are proposed in PR #487, not accepted or implemented.
4. Public Requirement moderation, indexing, abuse, contact disclosure, retention, deadline and dispute policies remain open.
5. Independent sellers still need a separately governed proof-of-control and response-authority design. Public profile visibility or a buyer-recorded external reply is not seller authorship.

Therefore, do not start durable Requirement, Invitation or Proposal migrations/handlers yet. Continue with source-audited contracts, local-first UX, public-safe discovery, privacy controls and regression specifications. This is sequencing, not scope reduction.

## 2. Source baseline and verified reuse

The following were inspected on the repository default branch, not inferred from the draft PR stack:

| Area | Existing source evidence | Reuse decision |
| --- | --- | --- |
| Central authorization | `backend/lib/authorization.js` defines the central role/permission policy and contextual roles. | Extend the existing authorization authority only after a policy decision; do not add a parallel permission registry. |
| Seller-side Commerce Quote | `backend/server.js` resolves tenant context, requires a tenant session, checks `b2b:quotes:view/manage`, requires `Idempotency-Key` for creation, then delegates to `createQuote(chatId, ...)`. | Reuse as the only canonical Quote handoff. It is not a public/tenantless supplier response endpoint. |
| Offering Composition | `backend/lib/offerings-store.js` provides validated commands, bounded idempotency keys, tenant Catalog checks, versioned composition patterns and injected audit/database dependencies. | Reuse the established command/store conventions where they fit; do not create a second Offering or Pricing engine. |
| Marketplace discovery | Existing Unified Discovery and public-safe Marketplace/Supplier Network providers are read-only candidate sources. | Reuse the existing discovery fabric; keep discovery separate from durable Requirements and transaction commands. |
| Existing local buyer work | Local requirement composer, supplier shortlist, notes, briefs, comparison and dossier work are represented in the unmerged PR stack (#465–#485). | Treat these as proposed changes until merged. Preserve device-local, unsent semantics and private-data boundaries. |
| Connected seller participation/listing | PR #451 proposes tenant-scoped seller participation and Listing draft APIs; it is unmerged. | Do not assume its tables/routes exist on main. Listing authority is not Proposal authority. |
| Buyer principal | PR #441 proposes buyer-principal/session behavior; it is unmerged. | Do not assume durable buyer ownership exists on main; do not resume identity linking/recovery. |

The Quote route's tenant session and permission boundary is a hard architectural constraint. A Proposal must not bypass it or call the Quote store directly from a public route.

## 3. Command-to-authority and persistence matrix

| Command / capability | Canonical authority | Persistence / pattern | Side effects | Readiness |
| --- | --- | --- | --- | --- |
| Create/edit/delete unsent Requirement draft | Browser/device-local Marketplace UX | Existing local persistence abstraction proposed in PR #465 | Local storage only | **Reusable; safe to continue** |
| Search public listings and public suppliers | Unified Discovery + Marketplace/Supplier Network public projections | Read-only provider composition; source visibility rechecked | No writes | **Reusable after relevant PR stack is merged and validated** |
| Compare public supplier fit | Marketplace presentation over public discovery evidence | Deterministic, conservative comparison; no inferred availability | No writes | **Reusable after PR stack is merged and validated** |
| Save shortlist, notes, questions, response records and dossier | Buyer-owned local workspace | Existing local requirement draft persistence | Local storage/download only | **Reusable; remain private and explicitly unverified** |
| Submit durable Requirement | Marketplace | New durable aggregate, revisions, idempotency, expected version and audit | Server write; possible public indexing/moderation | **Blocked: buyer ownership authority and public-submission policy** |
| Issue Invitation | Marketplace | Durable invitation linked to Requirement revision and seller target | Delivery only through approved adapter with evidence | **Blocked: durable Requirement, seller target authority, contact/disclosure and delivery policy** |
| Record DELIVERED / VIEWED | Marketplace event projection, grounded in channel evidence | Provider event/idempotent receipt | Evidence only | **Blocked: no inference from request success, preview or download** |
| Submit connected-seller Proposal | Marketplace | Immutable Proposal/version aggregate, idempotency, expected version, audit | Durable seller-authored response | **Blocked: approved seller participation, accepted Proposal-specific permission, policy and tenant-bound actor** |
| Clarification exchange | Marketplace | Versioned, scoped message records linked to Requirement/Invitation/Proposal version | Notification only through approved adapter | **Blocked: durable parent records, privacy/contact policy, abuse/retention policy** |
| Compare formal Proposals | Marketplace read model over supplier-authored versions | Exact version and Requirement revision lineage | No commercial acceptance | **Blocked until Proposal runtime exists** |
| Select Proposal for Quote preparation | Marketplace | Buyer decision record for exact Proposal version | No Quote/Order/payment/stock effect | **Blocked until durable buyer authority and Proposal records exist** |
| Create canonical Commerce Quote | Commerce | Existing tenant-scoped Quote command, idempotency, transaction and audit | Creates Quote only | **Existing authority reusable; handoff preflight blocked by source records/customer mapping** |
| Accept Quote / create seller Order | Existing Commerce lifecycle | Existing accepted-Quote-to-Order path | Existing canonical Order behavior | **Do not duplicate or bypass; outside this implementation wave** |
| Independent seller response | Separate future seller-authority design | External inquiry evidence remains external/unverified until proof-of-control | No durable Proposal until authority is proven | **Blocked by separate design; do not force Workspace or fabricate records** |

## 4. Proposal authorization decision: required before runtime

The proposed permission is `marketplace_proposals:submit`. It must remain distinct from:
- `marketplace_listings:manage`;
- `marketplace_orders:update`;
- Supplier Network capability/catalog management;
- generic tenant membership or manager status.

The PR #451 Listing routes use tenant sessions and Listing permissions. The contextual seller roles grant Listing operations; they do not, by themselves, establish authority to author a commercial Proposal. Do not silently reuse Listing management.

PR #487 proposes granting Proposal submission to `marketplace_seller_admin` and not `marketplace_seller_staff`, while leaving owner wildcard behavior unchanged. Its delegation question remains open: canonical managers currently have membership role-management authority and may be able to assign contextual seller-admin roles. The policy must explicitly choose whether that delegation is accepted or whether seller-admin assignment must be owner-only through an approved change to existing membership authority.

**No-go until accepted:** exact permission name, role grant, assignment/delegation policy, revocation behavior, scope enforcement and adversarial regression cases.

## 5. First safe implementation sequence

### Wave A — Continue local-first buyer experience

Can proceed without server identity or new domain persistence:
1. Finish and validate local Requirement drafts, private supplier shortlist and evidence review.
2. Keep local buyer-entered responses explicitly unverified and distinct from supplier-authored Proposals.
3. Preserve private notes, questions, provenance and evidence-review state outside supplier-facing exports.
4. Improve local comparison and dossier completeness without adding rankings, unit conversion, tax/FX or landed-cost inference.
5. Keep every local artifact clearly marked unsent and device-local.

This wave can deliver meaningful buyer value while preserving the path to durable Marketplace sourcing.

### Wave B — Public discovery and public-safe supplier comparison

After the relevant unmerged PR stack is integrated and validated:
1. Compose public Marketplace, public organization and `supplier-network.public` providers through Unified Discovery.
2. Recheck PUBLIC visibility at read time for every supplier profile/evidence projection.
3. Retain strict public field allowlists; omit contacts, private relationships, internal trust evidence and Marketplace stock/price projection.
4. Treat declared capacity as declaration only; availability remains UNASSESSED and commitment false.
5. Match buyer requirement text conservatively; do not claim that quantity/location context is verified filtering unless the provider actually supports it.

### Wave C — Authority and policy closure

Before any durable lifecycle schema:
1. Decide buyer durable ownership based only on an existing approved authority; do not resume identity linking/recovery.
2. Accept or amend PR #487's Proposal permission and contextual-role delegation policy.
3. Confirm the seller participation approval lifecycle and revocation semantics.
4. Decide public Requirement indexing/moderation, rate limits, abuse/reporting, contact disclosure, retention/deletion/legal hold and disputes.
5. Decide deadline semantics, material amendments, mixed product/service requirements and multiple seller Quote behavior.
6. Define evidence rules for external-channel invitations and delivery/view states.

### Wave D — Durable Requirement and Invitation

Only after Wave C gates pass:
1. Implement Requirement ownership and immutable revisions.
2. Add server idempotency, expected-version conflict handling and actor-attributed append-only audit.
3. Keep local draft and durable submission states visibly distinct.
4. Implement invitation scope and seller-target authorization.
5. Add delivery states only when a trusted adapter provides evidence.
6. Add tenant isolation, privacy, abuse, idempotency replay and uncertain-outcome regressions before enabling writes.

### Wave E — Connected-seller Proposal

Only after seller participation and Proposal authority are accepted:
1. Implement tenant-scoped seller Proposal draft and submission commands.
2. Bind every Proposal to an OPEN Requirement, eligible Invitation, exact Requirement revision, seller participation and authenticated actor.
3. Create immutable submitted versions; corrections create new versions.
4. Add explicit withdraw, expiry and clarification state transitions.
5. Ensure seller A cannot read seller B's Proposal or clarification.
6. Prove revocation and cross-tenant denial in HTTP regressions.

### Wave F — Quote handoff

Reuse the existing Commerce Quote route; do not create a Marketplace Quote engine:
1. Preflight current Proposal version, seller authority and approved participation.
2. Verify canonical seller tenant and valid buyer customer mapping or an explicitly approved provisioning flow.
3. Require Catalog mapping or a supported external-offer snapshot contract; never fabricate Catalog records.
4. Reuse shared Pricing evaluation where applicable and require seller confirmation.
5. Record Requirement/Invitation/Proposal exact-version lineage.
6. Use existing Quote idempotency, transaction, audit and accepted-Quote-to-Order behavior.

## 6. Required regression gates

Before durable Requirement/Invitation:
- Local draft save never reports server submission.
- Buyer ownership is server-verified; client-supplied buyer IDs are ignored.
- Public, invited and private scopes cannot be crossed.
- Idempotency replay returns the original command result; conflicting payload replay is rejected.
- Expected-version conflicts preserve both local and server state.
- Moderation and rate limits apply before public indexing.
- Uncertain network outcomes reconcile without duplicate records.
- Private notes, supplier shortlist and other suppliers' data never leak.

Before Proposal:
- Buyer cannot submit as seller.
- Public profile visibility is not proof of seller control.
- Listing management does not grant Proposal submission.
- Only approved seller participation and explicit Proposal permission can submit.
- Seller cannot respond to another seller's Invitation.
- Revoked role/participation denies the next newly authorized command.
- Submitted versions are immutable; correction creates a new version.
- One seller cannot read another seller's Proposal or clarification.
- Capacity declaration is never projected as availability or commitment.

Before Quote handoff:
- No automatic customer matching by email/phone/name/device/channel.
- No fabricated tenant, user, customer or Catalog records.
- Quote source lineage points to the exact Proposal version and Requirement revision.
- Quote creation is idempotent and seller-authorized.
- Proposal selection does not create Quote automatically.
- No implicit Order, Payment, Inventory, Booking, Fulfillment, Logistics or Procurement side effects.

## 7. Explicit non-goals and safeguards

- No authentication/OIDC/provider changes, identity linking or buyer recovery work.
- No public/tenantless connected-seller Proposal endpoint.
- No forced Workspace adoption by independent sellers.
- No fake seller/customer/Catalog records.
- No new Discovery, Supplier Network, Pricing, Catalog, Commerce Quote or Procurement engine.
- No AI/agent runtime.
- No automatic ranking, feasibility, availability or commitment claims.
- No merge, deployment, production migration or production behavior change in this readiness document.

## 8. Decision

**Proceed now:** local-first buyer experience, public-safe read-only discovery, deterministic evidence presentation, source-audited contracts and regressions.

**Do not proceed yet:** durable buyer Requirement/Invitation writes, connected-seller Proposal commands, or Proposal-to-Quote runtime integration.

The first durable server-side vertical should be selected only after the authority and policy gates above are explicitly closed. This preserves the full public Marketplace, independent-seller, connected-seller and B2B sourcing vision while preventing unowned records or unauthorized commercial commitments.
