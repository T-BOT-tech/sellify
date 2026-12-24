# Marketplace Supplier Proposal — Authority Readiness and Implementation Gate

Status: source-audited architecture decision; no runtime behavior changed  
Prepared against: Sellify `main` source snapshot and the current unmerged Marketplace implementation stack  
Scope: seller-authored Marketplace Proposal ownership, authorization readiness, and safe handoff to existing Commerce Quote

## 1. Decision

Do not implement durable supplier-authored Marketplace Proposal submission until the Marketplace can establish a trustworthy supplier actor and seller participation authority for the submitting action.

The existing B2B Quote API is a tenant-scoped seller capability. It is not a public supplier-response endpoint and must not be repurposed as one.

Marketplace Proposal must remain a Marketplace-owned, versioned supplier response. Commerce Quote remains the canonical commercial proposal and accepted-terms snapshot. The handoff is an explicit seller-controlled command, not an automatic conversion of buyer-entered response notes.

This is a sequencing gate, not a reduction in Sellify's intended marketplace scope. Independent sellers remain first-class participants in discovery and buyer inquiry without being forced into a Workspace or fabricated Catalog identity.

## 2. Source findings — current `main`

### 2.1 Existing B2B Quote authority

The current `backend/server.js` route `handleB2BQuotes`:

1. Resolves a tenant using the route's `:chatId`.
2. Requires a session scoped to that tenant.
3. Applies `b2b:quotes:view` for reads and `b2b:quotes:manage` for writes.
4. Requires an `Idempotency-Key` header for Quote creation.
5. Delegates to the existing `createQuote(chatId, { ...body, idempotencyKey }, session)` capability.

The route therefore requires a canonical tenant context, an authenticated tenant session, and the existing B2B Quote permission. It is not callable as a public or tenantless Marketplace seller response route.

The existing Quote authority also resolves commercial inputs against seller-side customer and Catalog/Pricing authorities. It must not accept a public buyer's browser-supplied identity or price as authority.

### 2.2 Existing accepted-Quote conversion

The existing B4 contract documents the separate seller-side conversion of an already ACCEPTED B2B Quote into a canonical Commerce Order. It requires:

- the seller tenant session and existing `b2b:quotes:manage` permission;
- Quote ownership by the seller organization and ACCEPTED state;
- explicit, operator-recorded acceptance evidence;
- idempotency and one conversion per Quote;
- immutable accepted Quote snapshots;
- canonical UNPAID payment linkage only;
- no implicit Inventory movement, Booking, Payment capture, Procurement PO, or Marketplace checkout side effect.

The acceptance evidence is an operator-recorded reference/attestation, not independent verification of an underlying message or document. Marketplace must preserve this same evidence honesty.

### 2.3 Marketplace participation is not seller commercial authority

The unmerged PR #451 implementation adds connected-seller participation and Listing draft routes. Those routes require a tenant session and the `marketplace_listings:view/manage` permissions. Its `marketplace_seller_admin` and `marketplace_seller_staff` contextual roles are granted Listing view/manage permissions (alongside existing Marketplace order operations); they do not define a Marketplace Proposal submission permission or seller-response lifecycle.

This is a meaningful connected-seller foundation, but it is not sufficient authority for supplier-authored Proposal submission. Listing management and responding to a buyer Requirement are different capabilities. Do not silently reuse `marketplace_listings:manage` for Proposal submission. A separately reviewed, narrowly scoped Proposal command authorization decision is required before implementation. This audit does not add that permission or change authorization code.

A Marketplace seller participation record or a public Supplier Network profile does not, by itself, grant permission to create a tenant-scoped Commerce Quote.

The public Supplier Network projection is a read-only, PUBLIC-field projection. Its declared capacity and qualification evidence do not authorize a seller response or establish availability.

### 2.4 Current durable Marketplace Proposal gap

The current `main` source inspected for this audit does not provide a durable Marketplace Requirement → Invitation → supplier-authored Proposal lifecycle with a seller actor authorization contract.

The current buyer-side sourcing additions are local/device-only and deliberately do not create server-side Requirements, supplier invitations, supplier-authored Proposals, Commerce Quotes, or Orders.

The buyer's manually transcribed supplier response, receipt provenance, evidence follow-up, correction history, and private dossier are buyer-owned records. They are not a supplier-authored Proposal and must never be promoted into one by a conversion button.

## 3. Branch and PR state distinction

The following are unmerged proposals and must not be treated as deployed or current-main capabilities:

- PR #441: channel-neutral buyer principal/session work. It is not merged and buyer identity linking/recovery remains out of scope for this work.
- PR #451: connected seller participation and Catalog-backed Listing draft runtime. Its tenant-session Listing routes and seller contextual roles cover Listing view/manage, not supplier Proposal submission. It is not merged and does not establish public supplier Proposal submission authority.
- PR #464: Marketplace buyer Requirement and sourcing journey contract.
- PR #467: public-safe Supplier Network discovery projection.
- PR #481: supplier Proposal → Commerce Quote handoff contract, stacked on the buyer sourcing work.

These proposals are useful architecture inputs, but their existence does not make their runtime available on `main`. No PR in this sequence should be merged as a shortcut to bypass ownership or authorization gaps.

## 4. Required authority model

### 4.1 Marketplace Proposal ownership

Marketplace owns:

- Requirement and Invitation references;
- Proposal identity and lifecycle;
- supplier authorship and actor provenance;
- immutable Proposal versions;
- submitted commercial-term snapshots;
- clarification and supersession lineage;
- buyer-visible comparison projection;
- the explicit request for seller-side Quote handoff.

Marketplace does not own canonical Quote pricing, accepted commercial facts, Orders, Payments, stock, bookings, fulfillment, or logistics.

### 4.2 Supplier actor authority

A persisted Proposal submission must bind to all of:

- a server-established actor identity;
- a Marketplace Seller Participation record;
- the seller participation's canonical seller organization or an explicitly designed external-seller authority;
- the exact Requirement/Invitation scope and allowed response visibility;
- an authorization decision made by the backend at command time;
- actor and seller provenance in the immutable Proposal version and audit event.

Do not infer seller identity from email, phone, display name, browser/device, Telegram handle, public profile text, or a buyer's local notes.

Do not treat a public Supplier Network profile, public catalog listing, or declared capacity as proof that the current submitter controls that supplier.

### 4.3 Connected and independent seller paths

**Connected seller:** may enter the canonical seller-side Quote workflow only through an authenticated actor with the existing seller organization/tenant authority and relevant B2B Quote permission. Marketplace seller participation is an additional Marketplace relationship, not a replacement for tenant authorization.

**Independent seller:** may be discoverable and receive buyer-controlled inquiry through an explicitly approved external channel without a Workspace. A response received outside Sellify remains external and buyer-recorded/unverified unless and until an explicit seller-controlled authority is established. Do not create a fake tenant, user, customer, Catalog Product, or supplier account to make the flow appear complete.

A future external-seller response authority would require its own reviewed actor proof, seller control, revocation, recovery, rate limiting, audit, privacy and abuse controls. This document does not choose or implement an authentication provider or change authentication.

## 5. Safe implementation sequence

1. **Finish and validate local buyer preparation.** Preserve private buyer notes, snapshots, response provenance and evidence-review states as device-local. Do not send them to suppliers.
2. **Establish the Marketplace seller response command contract.** Define exact actor, participation, Requirement/Invitation, visibility, version, idempotency, concurrency, audit, revocation and abuse invariants before adding persistence.
3. **Decide a narrowly scoped connected-seller Proposal submission authorization before implementation.** PR #451's `marketplace_listings:manage` is not Proposal authority. The command must check the existing tenant session, seller participation and a purpose-specific authorization policy together server-side; do not create a parallel seller identity or permission registry, and do not broaden Listing permissions by implication.
4. **Keep independent sellers on the external inquiry path until an explicit external-seller authority is separately approved.** Do not silently broaden connected-seller authorization to public actors.
5. **Add buyer-side durable Requirement/Invitation only when a valid buyer ownership authority is available.** Do not bypass the buyer-principal gap or resume identity linking/recovery work under this scope.
6. **Implement immutable Proposal versions and buyer comparison.** Selection means negotiation intent only; it is not acceptance, award, Quote, or commitment.
7. **Add explicit seller-controlled Quote handoff.** Recheck actor, seller organization, customer mapping, Proposal version, Catalog/Offering mapping and Pricing requirements inside the transaction.
8. **Use existing Commerce Quote creation.** Preserve source lineage to Requirement, Invitation, Proposal and exact Proposal version. Do not create a parallel Quote or Pricing engine.
9. **Use the existing accepted-Quote-to-Commerce-Order conversion only after the Quote is accepted.** Preserve its evidence, idempotency, audit, immutable snapshots, UNPAID semantics and no-operations-side-effects contract.

## 6. Quote handoff preflight contract

Before the seller can create a canonical Quote, the backend must confirm:

- seller actor is authorized for the canonical seller organization;
- seller has the existing `b2b:quotes:manage` authority;
- Marketplace Proposal is persisted, supplier-authored, current, and version-exact;
- Proposal belongs to the seller participation and is eligible for handoff;
- buyer is represented by a valid customer record in that seller organization, or a separately approved explicit customer-claim/provisioning workflow;
- every line maps to a canonical Catalog Product/Service or an explicitly supported external-offer snapshot contract;
- quantity/unit precision and currency are explicit;
- shared server-side Pricing evaluates where applicable;
- seller explicitly reviews and confirms the final Quote snapshot;
- request is idempotent and source lineage is recorded atomically.

If any precondition fails, keep the Proposal and show the exact unresolved condition. Do not create a partial Quote.

## 7. Required regressions before durable Proposal rollout

- Unauthenticated and tenantless public callers cannot submit supplier-authored Proposals.
- A buyer cannot submit a Proposal for a supplier.
- A public profile or Listing cannot be used as proof of seller control.
- Connected seller actor must belong to the exact seller organization and hold the required permission.
- Cross-tenant Proposal, Requirement, Invitation and seller participation access is denied.
- Seller participation revocation immediately prevents new Proposal commands.
- Invitation scope and visibility are enforced on every command.
- Idempotent replay returns the same Proposal version; changed payload under the same key conflicts.
- Concurrent writes cannot fork or overwrite Proposal versions.
- Proposal corrections create immutable new versions with actor/time provenance.
- Buyer local responses cannot be promoted to supplier-authored Proposals.
- Independent sellers remain discoverable/respondable without fabricated tenant, Catalog or identity records.
- No automatic buyer/seller linking by email, phone, name, device or Telegram.
- Quote handoff rechecks seller authority, customer mapping, Catalog mapping, Pricing, and exact Proposal version.
- Existing Quote acceptance and B4 conversion regressions remain unchanged.
- No implicit Procurement Award/PO, Order, Payment capture, Inventory reservation, Booking, Fulfillment or Logistics effects.
- Buyer-private dossiers, notes, assessments, interaction logs and evidence-review history never leak into seller-facing payloads or audit metadata.

## 8. Explicit non-goals

- No new authentication provider, OIDC change, identity linking or recovery workflow.
- No public or tenantless access to the B2B Quote API.
- No parallel Quote, Pricing, Catalog, Supplier Network, or Discovery engine.
- No forced Workspace onboarding for independent sellers.
- No automatic Quote creation or acceptance from a Proposal.
- No automatic buyer or seller identity matching.
- No AI/agent runtime.
- No production migration, deployment, merge, or live provider integration in this audit.

## 9. Exit decision

The next runtime implementation may begin only after the seller actor and participation authorization path is proven in source and regression tests. Until then, the highest-value safe progress is buyer-side local evidence quality and architecture-level readiness work. This gate protects both independent-seller reach and the integrity of canonical Commerce transactions.
