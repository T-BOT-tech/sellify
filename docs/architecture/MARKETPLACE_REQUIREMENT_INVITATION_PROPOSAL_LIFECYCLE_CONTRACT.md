# Marketplace Requirement, Invitation, Proposal and Clarification Lifecycle Contract

Status: proposed domain contract; documentation only; not implemented
Parent chain: Marketplace Buyer Requirement and Sourcing Journey Contract; Supplier Proposal Authority Readiness Audit; Supplier Proposal Submission Authorization Decision
Scope: buyer-facing Marketplace sourcing lifecycle through explicit Commerce Quote handoff

## 1. Purpose and design rule

Define one coherent Marketplace-owned lifecycle for buyer Requirements, seller Invitations, supplier-authored Proposals, clarifications, comparison and explicit handoff to the existing Commerce Quote authority.

This is not a new sourcing, discovery, pricing, procurement, order, payment or operational engine. Reuse existing authorities and preserve their boundaries.

The lifecycle must support:
- Public buyers who can browse and prepare local drafts without a Sellify Workspace.
- Connected sellers with verified tenant/organization authority.
- Independent sellers who remain discoverable and can respond through approved external channels without being forced into Workspace.
- Public, invited-supplier and private-buyer scopes.
- Human-controlled invitations, clarification, comparison and selection.
- Offline-first preparation with explicit provisional and server-accepted states.

No AI/agent runtime is required or introduced.

## 2. Canonical ownership

| Concept | Authority | Meaning |
| --- | --- | --- |
| Buyer Requirement | Marketplace | Buyer-authored statement of need, scope and response intent |
| Invitation | Marketplace | Buyer-controlled request for a named eligible supplier to respond |
| Supplier Proposal | Marketplace | Supplier-authored, versioned response made under proven seller authority |
| Clarification | Marketplace | Question/answer exchange linked to a Requirement and, where relevant, a Proposal version |
| Candidate discovery and fit signals | Unified Discovery / Supplier Network | Read-only candidates and source-governed evidence |
| Supplier capability, qualifications, capacity evidence and trust | Supplier Network | Supplier-owned evidence; capacity declarations are not commitments |
| Price calculation | Shared Pricing evaluator | Contextual evaluation only; no parallel evaluator |
| Commercial Quote and accepted commercial snapshot | Commerce | Canonical seller-issued commercial offer and accepted terms |
| Procurement Demand, RFQ, Award and PO | Procurement | Internal procurement process; not Marketplace Requirement/Invitation/Proposal |
| Payment and settlement | Payment Core | Separate authority |
| Inventory, Booking, Fulfillment and Logistics | Their respective domains | Operational availability, reservation, execution and delivery |

A local buyer response note, external message record, downloaded brief or manually recorded confirmation is not a supplier-authored Proposal.

A Proposal is not a Quote, accepted offer, Order, Procurement Award, PO, reservation, inventory commitment or payment instruction.

## 3. Actors and authority

### Buyer
- May browse public listings and public-safe supplier projections.
- May create, edit, compare and delete unsent local Requirement drafts without an account.
- May submit a durable Requirement only when an existing server-verifiable buyer ownership authority is available.
- Controls visibility, invitations, clarifications, closing, comparison and selection.
- Cannot author or alter supplier Proposals.

Do not resume buyer identity linking/recovery work or infer identity from email, phone, name, device or Telegram.

### Connected seller
- Must have a canonical organization/tenant context and a valid tenant session.
- Must have approved Marketplace seller participation.
- Must have the explicit Proposal submission authority accepted by the authorization decision; do not infer it from Listing management.
- Can author and submit only responses addressed to its seller participation and permitted by the Requirement/Invitation scope.
- Cannot edit buyer Requirements or other sellers' Proposals.

### Independent seller
- Remains discoverable through the public-safe Supplier Network projection where visibility permits.
- Can receive buyer-controlled inquiries through a separately approved external channel.
- A reply received outside Sellify remains buyer-recorded and unverified unless a seller-controlled authority/proof-of-control path is separately established.
- Must not be represented by fabricated tenant, user, customer, Catalog or Supplier Network records.
- Is not eligible for the connected-seller durable Proposal command described here.

### Sellify moderator / network operator
- May apply separately governed moderation and abuse controls.
- Moderation does not make an operator the buyer or supplier author.
- Must not silently rewrite Proposal content or commercial terms; interventions are separately audited and provenance-preserving.

## 4. Core aggregates and lifecycle

Use independent state machines with explicit relationships. Do not collapse Requirement, Invitation and Proposal into one status field.

### 4.1 Requirement

Proposed lifecycle:
- DRAFT_LOCAL — browser/device-local and unsent; not a server record.
- SUBMITTED — durable server Requirement accepted under valid buyer authority.
- OPEN — available for responses within its visibility and response window.
- PAUSED — buyer temporarily stops new invitations/responses.
- CLOSED — buyer closes response intake; existing records remain readable under policy.
- CANCELLED — buyer cancels the sourcing request.
- FULFILLED — buyer records that the need has been resolved; this is not proof of a Commerce Order or payment unless linked to canonical records.

DRAFT_LOCAL is a client state, not a server-accepted Marketplace state. A successful local save must never be displayed as SUBMITTED.

Only OPEN Requirements accept new Invitations or Proposal submissions. PAUSED/CLOSED/CANCELLED/FULFILLED block new responses; exact behavior for already-open Invitations is defined below.

A Requirement may be edited while DRAFT_LOCAL. After durable submission, material changes create a new Requirement revision or an explicit amendment event. Existing Proposals must retain the exact Requirement revision they answered. Do not silently rewrite the commercial context underneath a Proposal.

### 4.2 Invitation

Proposed lifecycle:
- DRAFT — buyer has prepared an invitation but has not issued it.
- SENT — invitation has been durably issued through an authorized Sellify channel.
- DELIVERED — only when a delivery adapter provides trustworthy delivery evidence.
- VIEWED — only when a verified seller actor or supported external channel provides a reliable view event.
- ACCEPTED — supplier explicitly accepts the invitation to respond; this is not acceptance of commercial terms.
- DECLINED — supplier declines.
- EXPIRED — response window ended.
- WITHDRAWN — buyer withdraws the invitation.
- CLOSED — invitation closed by Requirement lifecycle or moderation.

Do not infer DELIVERED or VIEWED from request success, browser display, email generation, downloaded text or buyer-entered notes.

For external inquiries, use a separate outbound communication record/adapter if later implemented. A locally generated text draft is not a SENT Invitation.

An Invitation is scoped to one seller participation or one explicit external inquiry target and one Requirement revision. Do not expose other suppliers' identities, proposals or private buyer notes.

### 4.3 Supplier Proposal

Proposed lifecycle:
- DRAFT — seller-authored work not yet submitted; visible only to the authorized seller.
- SUBMITTED — immutable version accepted by Marketplace under valid seller authority.
- UNDER_CLARIFICATION — a response is requested or pending; the submitted version remains immutable.
- SUPERSEDED — a newer submitted version replaces the current response for comparison; older versions remain auditable.
- WITHDRAWN — seller explicitly withdraws its response.
- EXPIRED — response validity window elapsed, if one was explicitly supplied and policy permits automatic expiry.
- DECLINED_BY_BUYER — buyer records that it will not proceed with this Proposal; it is not a rejection of the supplier generally.
- SELECTED_FOR_QUOTE — buyer selected this exact version for seller-side Quote preparation; this is not Quote creation or acceptance.
- CLOSED — terminal administrative closure under policy.

Submission creates an immutable version with:
- Seller participation and canonical organization identity.
- Authenticated actor and effective Proposal permission evidence.
- Requirement ID and exact Requirement revision.
- Invitation ID and scope.
- Proposal ID and immutable version number.
- Supplier-authored response fields and attachments/evidence references.
- Submitted-at server timestamp.
- Explicit validity date/time if the supplier provided one.
- Idempotency key and audit lineage.

A correction creates a new version with a parent-version reference and a reason or correction note. Never mutate a submitted version in place.

Only one version per Proposal is current for buyer comparison; historical versions remain accessible according to visibility and retention policy.

### 4.4 Clarification

Clarification is a first-class, auditable exchange linked to:
- Requirement and revision;
- Invitation;
- Proposal and exact version, where relevant;
- Question author and recipient;
- message/answer versions;
- timestamps and delivery/view evidence when available.

A clarification request does not itself change Proposal commercial terms. A supplier changing terms must submit a new Proposal version. Buyer annotations and private notes remain buyer-private and cannot be promoted into supplier-authored answers.

Clarification may be:
- buyer question to one invited seller;
- supplier question to buyer;
- buyer request for a corrected or more complete Proposal;
- supplier answer or new Proposal version.

Keep private buyer assessments, notes, other suppliers' details and internal comparison commentary out of supplier-visible messages by construction.

## 5. Visibility and disclosure

Requirement visibility:
- PUBLIC — discoverable and response-eligible under moderation and public-safe policy.
- INVITED_SUPPLIERS — visible only to explicitly invited suppliers and authorized buyer actors.
- PRIVATE_BUYER — visible only to the buyer's authorized actors; no supplier discovery.

Invitation and Proposal visibility:
- Buyer and addressed seller only, plus authorized moderation/audit roles.
- One supplier must never see another supplier's Proposal, clarification, contact details or private buyer evaluation.
- Public Requirement indexing does not make Proposal contents public.
- Public supplier profiles do not prove seller control or grant Proposal authorship.

Apply source visibility at read time, not only at initial discovery. A supplier profile or evidence item becoming non-public must be removed from subsequent public projections. Existing Proposal records retain provenance but must obey the separately defined access/retention rules.

## 6. Time, expiry and lifecycle closure

Store authoritative timestamps in UTC and render in the user's locale. Distinguish:
- created_at;
- submitted_at;
- response_due_at;
- supplier_valid_until;
- invitation delivery/view evidence timestamps;
- buyer closed/cancelled timestamps.

Do not invent a default commercial validity period. A response deadline is buyer-authored; Proposal validity is supplier-authored. They are different facts.

At response_due_at, the Requirement or Invitation can stop accepting new responses according to the selected policy. Existing Proposals remain historical records and do not automatically become expired commercial offers unless their own supplier_valid_until has elapsed.

If supplier_valid_until elapses, mark the Proposal EXPIRED or show it as expired for comparison; never extend it silently. A supplier must submit a new version or renewed Proposal to restore current validity.

Open policy decision: whether deadline closure is automatic at the exact timestamp or requires an explicit buyer close command. Recommendation: enforce response_due_at for new submissions server-side, while retaining an explicit buyer-controlled close action for earlier closure. Use a scheduled task only if an existing platform scheduling pattern is available; do not introduce a new scheduler solely for this lifecycle.

## 7. Requirement amendments and seller fairness

A material Requirement amendment can change price, quantity, unit, delivery location, required-by date, specification, service scope or other commercial evaluation basis.

When a material amendment is issued:
1. Create an immutable Requirement revision.
2. Identify affected Invitations and Proposals.
3. Mark affected responses as NEEDS_RECONFIRMATION (a response-review flag, not a mutation of the historical Proposal).
4. Ask invited suppliers to confirm against the new revision or submit a new Proposal version.
5. Keep old versions comparable only against the revision they answered; do not compare unlike bases as though equivalent.

Non-material editorial corrections may be recorded without invalidating responses, but the exact classification policy requires domain review. Do not infer materiality with AI or heuristics in R1/R2.

## 8. Buyer comparison and selection

Comparison must:
- Compare supplier-authored Proposal versions, not buyer-entered response notes as if they were formal offers.
- Display source, version, timestamp, validity, currency, price unit, quantity basis, included costs, tax treatment, delivery/service terms, conditions and missing fields.
- Reuse shared Pricing evaluator only when all required inputs and mapping are supported.
- Keep incompatible terms explicitly non-comparable; never normalize units, taxes, landed cost or currencies by guess.
- Separate public supplier capacity declarations from confirmed availability and commitments.
- Avoid opaque supplier rankings or suitability claims.
- Preserve buyer's private notes and assessments as private, separate data.

Selection is an explicit buyer decision for a specific Proposal version. Selection means only "proceed to Quote preparation". It does not accept the Proposal, reserve inventory, create an Order, award a Procurement RFQ or authorize payment.

## 9. Commerce Quote handoff

The handoff is a controlled command, not an automatic conversion.

Preconditions:
1. Proposal is supplier-authored under valid seller authority and its exact version is current and not withdrawn/expired.
2. Seller participation remains APPROVED and actor has the accepted Proposal/Quote authority.
3. Seller organization has valid canonical tenant context for the existing seller-side B2B Quote route.
4. Buyer customer record exists in the seller organization or an explicit approved customer-claim/provisioning workflow is completed. Never auto-link by email, phone, name, device or channel.
5. Product/Service target is mapped to canonical Catalog identity, or an explicitly supported external-offer snapshot contract exists. Never fabricate Catalog records for independent sellers.
6. Shared Pricing evaluator is used where applicable; seller confirms the final Quote snapshot.
7. Quote creation records source lineage: Requirement ID/revision, Invitation ID, Proposal ID/version, buyer selection and actor.
8. Existing Quote idempotency, tenant authorization, transaction and audit patterns are used.

After Quote creation:
- Commerce Quote is the canonical seller commercial offer.
- Proposal remains immutable source evidence and is linked to the Quote.
- Only explicit acceptance of the canonical Quote can proceed through existing accepted-Quote-to-seller-Order path.
- No Procurement Award/PO, buyer PO, Payment capture, Inventory reservation, Booking, Fulfillment or Logistics side effect occurs merely because a Proposal was selected or a Quote was created.

If any precondition fails, retain the Proposal and explain the specific missing authority/mapping; do not silently create placeholder records.

## 10. Offline and uncertain network behavior

- Local Requirement drafts, local notes and local comparison work may be edited offline.
- Local state is explicitly marked LOCAL / NOT SUBMITTED.
- A queued command is not server accepted.
- A successful server response is required before showing durable SUBMITTED/SENT/ACCEPTED states.
- Commands use stable idempotency keys and expected versions.
- On timeout/uncertain outcome, reconcile by idempotency key and fetch authoritative server state before retrying.
- Never create duplicate Invitations, Proposal versions, Clarification messages or Quotes after uncertain outcomes.
- Conflicts preserve the local draft and show the server version; do not silently overwrite either side.
- Offline edits to already submitted Proposals cannot mutate them; prepare a new local correction draft for later submission.

Do not add an offline sync engine specific to Marketplace if existing local persistence/sync abstractions can be reused.

## 11. Abuse, moderation, privacy and retention

Before public durable submission, define:
- Requirement and Proposal content moderation rules;
- invitation and message rate limits;
- supplier/buyer blocking and reporting;
- spam, impersonation and fraudulent offer handling;
- attachment type, size, scanning and retention policy;
- contact disclosure policy;
- deletion, legal hold and audit retention behavior;
- appeal and dispute workflow.

Do not expose internal trust evidence or private relationship data. Do not log raw sensitive message bodies or unnecessary contact data. Preserve legally required audit lineage without treating an audit log as a substitute for user-visible dispute handling.

Moderation may suspend visibility or participation but must not rewrite historical authorship. All moderation actions are actor-attributed and auditable.

## 12. State transition invariants

- Local drafts are never server submissions.
- Only OPEN Requirement + eligible Invitation + authorized seller actor can accept a new Proposal submission.
- A Proposal version is immutable once SUBMITTED.
- A correction is a new version; a withdrawal is an explicit event.
- Clarification does not rewrite Proposal terms.
- Requirement amendments do not rewrite historical response context.
- One seller cannot see another seller's response.
- A selected Proposal version does not become a Quote automatically.
- Only an accepted Commerce Quote can follow existing Order conversion.
- A declared capacity value is not availability, reservation or commitment.
- Public profile visibility is not proof of seller control.
- Buyer-entered local response data is not supplier authorship.
- No automatic identity linking or fabricated Workspace/Catalog records.
- Payment, Inventory, Booking, Fulfillment, Logistics and Procurement remain independent authorities.

## 13. Required implementation waves

### Wave 0 — Contract and decision closure
- Review visibility, moderation, deadline, material amendment, retention and independent-seller response decisions.
- Accept or amend the Proposal submission permission and role delegation policy.
- Confirm current buyer ownership authority constraints without resuming identity work.

### Wave 1 — Durable Requirement and Invitation
- Implement only when buyer ownership authority exists.
- Reuse existing Marketplace patterns, audit, idempotency and optimistic concurrency.
- Keep local draft path functional without login.

### Wave 2 — Connected-seller Proposal versions
- Require approved seller participation and accepted purpose-specific authorization.
- Implement immutable versions, submit/revise/withdraw, scope checks and audit.
- No public or tenantless supplier Proposal endpoint.

### Wave 3 — Clarification and comparison
- Add scoped buyer/seller clarification, private buyer notes and version-aware comparison.
- Preserve visibility and non-comparability rules.

### Wave 4 — Quote handoff
- Implement preflight and seller-confirmed canonical Quote creation.
- Preserve exact Proposal version lineage.
- Reuse existing Quote and accepted-Quote-to-Order behavior.

### Wave 5 — Independent seller authority (separate design)
- Design proof-of-control, seller actor lifecycle, revocation, recovery, abuse, dispute and privacy.
- Do not force Workspace adoption or fake records.
- No runtime until this separate authority is accepted.

## 14. Open decisions that must remain explicit

1. Public Requirement moderation and indexing: what fields may be indexed, and which categories require pre-publication review?
2. Independent seller response: which external channels are acceptable evidence of seller control, and how is a seller-controlled response distinguished from a buyer-entered record?
3. Contact disclosure: when may buyer/seller contact details be disclosed, and under whose consent?
4. Deadline semantics: exact close behavior, timezone presentation and grace handling.
5. Material amendment classification and supplier reconfirmation policy.
6. Mixed product/service Requirements and whether one Requirement may lead to multiple seller Quotes.
7. Proposal expiry and renewal semantics.
8. Retention, deletion, legal hold and dispute evidence.
9. Attachment scanning, size, type and storage governance.
10. Moderation, blocking, reporting, abuse and appeals.
11. Buyer customer provisioning when a seller receives a public buyer Requirement.
12. Whether manager assignment of `marketplace_seller_admin` is accepted or should be owner-only.

These are explicit policy decisions, not reasons to narrow the Marketplace vision. Implement the stable boundaries first and preserve extension points for later validated policies.

## 15. Non-goals

- No new Discovery, Supplier Network, Pricing, Catalog, Commerce Quote, Procurement, Payment or operational engine.
- No buyer identity linking/recovery or authentication/OIDC/provider change.
- No public/tenantless connected-seller Proposal command.
- No forced Workspace adoption by independent sellers.
- No automatic Proposal acceptance, Quote creation, Order, payment or stock/booking reservation.
- No AI/agent runtime.
- No speculative automatic supplier ranking or feasibility claims.
- No schema migration, runtime code, merge, deployment or production behavior change in this contract PR.
