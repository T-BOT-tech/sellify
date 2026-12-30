# Marketplace Lifecycle Policy Decision Register

Status: POL-01 and POL-02 accepted by project owner on 2026-12-28; POL-03–POL-15 remain recommendations or implementation gates as stated
Parent: PR #489 — Marketplace Lifecycle Implementation Readiness Matrix
Scope: policy closure required before durable Requirement, Invitation, connected-seller Proposal and external-seller response runtime
Baseline: source review on 2026-12-24; no runtime changes

## 1. Purpose

Turn the open policy questions in the lifecycle contract into explicit decisions, recommendations, consequences and implementation gates. POL-01 and POL-02 are accepted decisions recorded below; the remaining recommendations are not silently approved and may be amended.

The full Marketplace vision remains: public buyers, connected sellers, independent sellers, public and private sourcing, multi-channel commerce and a governed path to canonical Commerce Quotes. Policy sequencing must not force every participant into a Workspace or narrow the product to the current repository's capabilities.

## 2. Decision summary

| ID | Decision | Accepted policy / recommended default | Gate |
| --- | --- | --- | --- |
| POL-01 | Who may delegate Proposal submission? | **Accepted:** only canonical organization owners may assign/reactivate/revoke organization-scoped seller-admin; manager policy for unrelated roles is unchanged. Future scoped delegation requires separate approval. | Implement and test before Proposal permission |
| POL-02 | Which seller actors may submit Proposals? | **Accepted:** canonical owners and active ORGANIZATION-scoped marketplace_seller_admin; require APPROVED seller participation and command-time tenant/scope checks. Deny seller staff and ordinary managers. Future action-specific delegation requires separate approval. | Implement and validate before enablement |
| POL-03 | Who owns durable public Requirements? | Require existing server-verifiable buyer ownership authority; no identity matching or new auth provider work. If unavailable, retain local-only drafts. | Required before durable writes |
| POL-04 | What becomes public? | Default new Requirements to PRIVATE_BUYER; public indexing is explicit opt-in and moderation-gated. | Required before public indexing |
| POL-05 | Supplier contact disclosure? | No public contact details by default; use buyer-controlled invitations through approved adapters and explicit seller-safe disclosure rules. | Required before invitation delivery |
| POL-06 | Invitation delivery/view evidence? | State changes require provider evidence; generation, download, request acceptance or UI display do not prove SENT/DELIVERED/VIEWED. | Required |
| POL-07 | Response deadlines? | Store explicit timezone-aware instant plus display timezone; never infer from client locale or silently extend. | Required |
| POL-08 | Requirement amendments? | Material changes create immutable revisions and require affected suppliers to reconfirm against the new revision. | Required |
| POL-09 | Proposal validity/expiry? | Seller-provided validity is explicit; expiry is deterministic and auditable, never inferred from missing dates. | Required |
| POL-10 | Independent-seller responses? | External inquiries remain external evidence; no durable Proposal until separate proof-of-control and seller-authority design is approved. | Separate future gate |
| POL-11 | Mixed product/service requirements? | Allow typed requirement lines, but do not invent Catalog mappings or assume one fulfillment model. | Required before data contract |
| POL-12 | Retention, deletion, disputes and legal hold? | Define retention classes and dispute/legal-hold exceptions before durable records; preserve audit lineage while minimizing personal data. | Required before durable writes |
| POL-13 | Attachments and evidence? | Defer binary uploads from first runtime wave; design references, scanning, access control and retention before enabling. | Required before attachments |
| POL-14 | Abuse, moderation and appeals? | Rate-limit creation/invitations, provide report/block/moderation actions, and audit moderator interventions without rewriting authorship. | Required before public submission |
| POL-15 | Multiple Proposals / Quote behavior? | Permit multiple supplier Proposals; Quote preparation is seller-authorized and exact-version-specific; no automatic award or order. | Required before Quote handoff |

## 3. Authorization decisions

### POL-01 — Contextual-role delegation

Current source review shows contextual role assignment is guarded by membership:role:manage; persistence additionally requires an active canonical owner or manager and a same-tenant active target membership. The assignable-role allowlist includes marketplace_seller_admin and marketplace_seller_staff. Active contextual roles are loaded when a session is resolved, so revocation affects the next newly resolved request/session.

If marketplace_proposals:submit is granted to marketplace_seller_admin, the existing manager role administrator can indirectly delegate Proposal submission by assigning that contextual role. A rule that says "managers cannot submit" is therefore insufficient by itself.

**Accepted decision (project owner, 2026-12-28):** restrict assignment, reactivation and revocation of organization-scoped `marketplace_seller_admin` to active canonical organization owners, using the existing membership-role command and persistence authority. Managers cannot grant or revoke this role; manager administration of unrelated contextual roles remains unchanged. Do not introduce a second role store or permission registry. Implement and test owner grant/reactivation/revocation, manager denial, cross-tenant denial and next-request revocation.

This is a targeted restriction of one high-impact contextual role, not a broad change to all membership administration. If the existing membership authority cannot enforce this narrowly, do not implement Proposal submission until a safe policy is designed.

### POL-02 — Proposal submit authority

**Accepted decision (project owner, 2026-12-28):** introduce `marketplace_proposals:submit` in the central authorization engine; grant it only to active ORGANIZATION-scoped `marketplace_seller_admin` for the initial connected-seller release, retain existing canonical-owner wildcard behavior, and deny `marketplace_seller_staff` and ordinary managers. Require APPROVED seller participation and recheck permission, participation, Requirement state, Invitation scope and tenant ownership inside the command transaction.

Listing management, Marketplace order operations, Supplier Network profile management and generic membership do not imply Proposal authorship.


**Initial-release boundary and future compatibility:** POL-01 and POL-02 are conservative first-release controls, not a permanent ceiling on how a business may organize commercial work. They must not be interpreted as granting authority to any additional role today. A later policy may introduce narrowly scoped delegation (for example, Proposal preparation, submission, revision or withdrawal) only after the project owner approves the relevant authority model and its evidence requirements. Do not assume these actions are interchangeable or grant a broad seller-commercial-admin permission by default.

The first release should reuse the existing canonical organization membership, contextual-role and authorization authorities. It must not create a Marketplace-only identity, membership or permission engine. Role assignment remains seller-participation/organization scoped; Proposal commands must evaluate the actual actor, represented seller, organization/tenant, active role, seller participation status, Requirement/Invitation scope and action permission at command time. Revocation must take effect on the next newly authorized command, including requests made through other channels or integrations.

**Future delegation compatibility requirements (not enabled by this recommendation):** any later extension should be capable of expressing, without requiring a redesign of Proposal records:
- who delegated authority, to whom, for which seller/organization;
- the permitted action(s), scope, purpose and any resource/record boundary;
- effective time, expiry where applicable, revocation and current status;
- whether further delegation is prohibited or explicitly allowed;
- the evidence/contract by which an external seller or partner establishes equivalent authority;
- immutable attribution of the human or external principal that actually performed each action.

Do not require a future external seller to become a Sellify organization member merely to participate. External identity or API credentials alone do not establish seller authority; a separately governed proof-of-control and delegated-authority contract is required. This preserves the Marketplace's connected-seller, independent-seller, Seller Portal and API participation paths without weakening the initial connected-seller gate.

**Usability boundary:** the user experience should explain why an action is unavailable and who can authorize it, avoid asking the owner to perform routine draft preparation, and make grant/revocation status understandable. However, UI affordances are guidance only; the server remains authoritative. The initial release may allow an authorized seller administrator to submit while other actors prepare drafts only if draft preparation itself does not create a seller-authored or externally visible Proposal. Otherwise, keep preparation within the same restricted boundary until a separate policy is approved.

## 4. Buyer ownership and public exposure

### POL-03 — Durable buyer ownership

A durable Requirement must have a server-verifiable owner. The browser's local draft key, device, email, phone, name, Telegram identity or user-supplied buyer ID is not proof. Do not resume identity linking/recovery work or introduce an authentication provider change to solve this gate.

**Recommendation:** if an already-approved buyer ownership authority is not present on the active target branch, do not accept durable public Requirement writes yet. Keep drafts local and make the absence explicit in UI. Revisit only after a separately authorized ownership authority exists.

### POL-04 — Public visibility and moderation

**Recommendation:** default to PRIVATE_BUYER. A buyer may explicitly request PUBLIC visibility, but public indexing is not immediate: it requires moderation/abuse checks, rate limits, field allowlists and a published visibility policy. INVITED_SUPPLIERS exposes only the exact Requirement revision and fields needed by the invited seller. Private notes, shortlist, other supplier identities, local response records and evidence assessments never cross the buyer boundary.

### POL-05 — Contact disclosure

**Recommendation:** do not expose buyer or supplier direct contact details in public discovery. Invitations should use approved delivery adapters and disclose only the minimum information needed for a supplier to respond. Any external-channel delivery must have an explicit consent and evidence contract. Do not infer contact destinations from profile metadata without a governed disclosure rule.

## 5. Lifecycle evidence and time

### POL-06 — Delivery and view states

**Recommendation:** distinguish command acceptance from channel delivery. SENT means an authorized adapter accepted a delivery command and returned a durable provider reference; DELIVERED and VIEWED require provider evidence with defined confidence. Email generation, copy/download, UI rendering, and buyer-entered interaction notes do not produce these states. Preserve unknown states when evidence is unavailable.

### POL-07 — Deadlines

**Recommendation:** persist an absolute timezone-aware deadline instant and the buyer's selected display timezone. Reject invalid/ambiguous dates. Do not silently derive a deadline from the browser locale, and do not extend deadlines after a material Requirement revision without recording an explicit amendment.

### POL-08 — Material amendments

**Recommendation:** define a versioned materiality policy before implementation. At minimum, changes to item/service scope, quantity, unit, location/service area, needed-by date, required compliance, commercial basis or response deadline create a new Requirement revision. Existing Proposals remain linked to the old revision and require explicit supplier reconfirmation before comparison as current responses. Do not mutate history.

### POL-09 — Proposal validity

**Recommendation:** store validity only when explicitly supplied by the seller, including timezone/instant semantics. A missing validity date means unknown, not indefinite and not expired. If automatic expiry is introduced, it must be a deterministic server-side transition with audit evidence and clear timezone behavior.

## 6. Seller model and requirement composition

### POL-10 — Independent sellers

Independent sellers remain a first-class Marketplace participant without forced Workspace onboarding. Public discovery does not prove seller control. A buyer-recorded external message or reply remains unverified. Do not fabricate tenants, users, customers, Catalog products or Supplier Network participants. A future independent-seller response path needs proof-of-control, actor lifecycle, revocation/recovery, abuse controls, audit, privacy and dispute policy.

### POL-11 — Mixed requirements

**Recommendation:** model requirement lines with explicit PRODUCT, SERVICE or OTHER/UNCLASSIFIED type and preserve buyer language. Do not force every request into Catalog IDs. A connected seller's eventual Quote handoff requires an explicit supported Catalog mapping or external-offer snapshot contract. Mixed product/service scope must not imply shared inventory or fulfillment behavior.

### POL-15 — Multiple Proposals and Quote behavior

**Recommendation:** allow multiple supplier Proposals against the same Requirement/Invitation scope. Buyer selection records one exact Proposal version for Quote preparation; it does not create a Quote or constitute an award. Seller-side Quote creation remains a separate authorized action under the existing Commerce Quote authority. No auto-acceptance, direct Order, Procurement Award/PO, Payment, Inventory, Booking, Fulfillment or Logistics side effects.

## 7. Data governance and safety

### POL-12 — Retention, deletion, disputes and legal hold

**Recommendation:** define retention by record class (Requirement, Invitation, Proposal versions, clarification, delivery evidence, audit and attachments). Support privacy deletion where legally permissible while preserving minimal non-content audit evidence and any active legal hold/dispute obligations. Do not invent retention durations; they require jurisdiction and business policy review.

### POL-13 — Attachments

**Recommendation:** keep attachments out of the first durable lifecycle wave. Before enabling, specify upload authorization, file type/size limits, malware scanning, private/public access controls, immutable version references, retention/deletion and audit. An attachment must not be public merely because its parent Requirement is public.

### POL-14 — Abuse and moderation

**Recommendation:** before public submission, define rate limits, duplicate/spam handling, report/block controls, moderation queue, appeal path, sanctions and moderator audit. Moderators may hide or restrict content under policy but must not rewrite author content or impersonate buyer/seller actions.

## 8. Implementation gates and sequence

1. POL-01 and POL-02 are accepted. Implement their owner-only delegation guard and organization-scoped Proposal permission, with required regression coverage; do not enable Proposal submission until legacy assignments and all other gates are satisfied.
2. Prove a buyer ownership authority exists before durable Requirement writes; otherwise keep local drafts.
3. Close POL-04, POL-05, POL-06, POL-07, POL-08, POL-12 and POL-14 before public durable submission/invitations.
4. Close POL-10 before any independent-seller durable Proposal capability.
5. Close POL-11 and POL-15 before mixed-scope Quote handoff.
6. Close POL-13 before attachment upload or public evidence exposure.
7. For each wave, add adversarial HTTP/store regressions before enabling commands.

No runtime implementation should bypass an unresolved gate. Accepted POL-01/POL-02 settle the policy only; this document does not authorize production data changes or enable runtime behavior. Other policy recommendations remain unapproved until separately accepted.

## 9. Explicit non-goals

- No authentication/OIDC/provider or identity-linking work.
- No public/tenantless connected-seller Proposal endpoint.
- No forced Workspace onboarding for independent sellers.
- No parallel role/permission, Discovery, Supplier Network, Pricing, Catalog, Quote or Procurement engine.
- No AI/agent runtime.
- No automatic ranking, availability, feasibility or commitment claims.
- No schema migration, runtime code, deployment, merge or production behavior change in this document.
