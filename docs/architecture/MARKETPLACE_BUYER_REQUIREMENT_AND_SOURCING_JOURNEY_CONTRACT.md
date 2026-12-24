# Marketplace Buyer Requirement and Sourcing Journey Contract

**Status:** Proposed architecture contract — review required  
**Tracking:** Issue #463  
**Baseline:** `main` at `a50af24f057047a0fdc3a9e5e507fd708d39b7da`  
**Scope:** Public Marketplace buyer requirement, sourcing orchestration and proposal journey. No authentication implementation.

## 1. Executive decision

Sellify should add a Marketplace-owned buyer requirement lifecycle that composes existing Discovery Fabric and Supplier Network evidence. It must not create a second sourcing engine, supplier registry, ranking engine, Procurement RFQ, Quote engine or Order authority.

The Marketplace experience starts from buyer intent. A buyer may search for a published proposition; when the exact proposition, quantity, location, timing or terms are unavailable or unsuitable, the buyer can express a requirement and ask the network to respond.

The Marketplace owns the buyer-facing requirement, its visibility, invitation and proposal lifecycle. Existing domains remain authoritative for the facts they own.

## 2. Evidence-backed current-state findings

The following facts were checked against the current `main` source snapshot:

1. `backend/lib/discovery/unified-discovery.js` composes `commerce.marketplace`, `commerce.organization` and `supplier-network`. It normalizes context, executes deterministic matching and explainable ranking, derives opportunities, and explicitly declares itself read-only, non-persistent and non-executing.
2. `backend/lib/discovery/marketplace-product-provider.js` reads the existing Marketplace listing authority. It emits view and checkout actions. Availability remains nullable/unknown when no assessment exists.
3. `backend/lib/discovery/supplier-network-provider.js` currently requires tenant `chatId` context and projects Supplier Network candidates, including declared capacity evidence. Its request-quote action targets the tenant Procurement RFQ route, not a public Marketplace requirement.
4. `backend/lib/discovery/opportunity-model.js` derives stable, provenance-bearing opportunities from eligible matches. It is persistence-free and delegates action execution to owning domains.
5. `docs/commerce/Marketplace-listing-and-availability-contract.md` explicitly separates Listing publication from operational availability and says unknown availability must not be coerced into available/unavailable.
6. `app/src/supplier-network/marketplace-integration-contract.js` declares a read-only integration and preserves separate Marketplace, organization and Supplier Network authorities.
7. Phase 21.9's regression verifies sourcing-to-Procurement and sourcing-to-Commerce handoffs are delegation-only. It does not create Procurement Demand, RFQs, Awards, POs, Commerce Orders, Inventory or Payments.
8. Existing Phase 17 Procurement owns Demand → RFQ → Supplier Response → Award → PO workflows. Phase 21.9 and Phase 22.5 preparation artifacts are not a public Marketplace buyer RFQ authority.
9. Existing Marketplace checkout and Commerce own buyer checkout, Quotes / accepted commercial snapshots and Orders. Payment Core and operational domains remain separate.
10. The current public product discovery provider and Supplier Network provider are not yet a complete public requirement-first sourcing experience. In particular, Supplier Network discovery's tenant context requirement prevents simply treating the existing provider call as an anonymous public search.

These facts establish an integration gap, not a lack of sourcing capability.

## 3. Canonical ownership

| Concept | Authority | Meaning |
|---|---|---|
| Buyer requirement / Marketplace RFQ | Marketplace | Buyer intent, scope, visibility, deadline, invitations and proposal lifecycle |
| Listing | Marketplace | Seller-published proposition and publication state |
| Product / service identity | Catalog | Canonical item identity |
| Offering and immutable version | Offering Composition | Configured commercial proposition |
| Candidate discovery / match | Discovery Fabric | Read-only candidate composition, deterministic match, explainability and derived opportunity |
| Supplier capability / qualification / trust / capacity evidence | Supplier Network | Supplier-side evidence and its provenance/freshness |
| Procurement Demand / RFQ / Award / PO | Procurement | Buy-side internal organizational procurement workflow |
| Quote / acceptance / Order | Commerce | Commercial offer, acceptance and canonical order record |
| Price evaluation | Shared Pricing evaluator | Contextual price calculation |
| Payment / settlement | Payment Core | Financial lifecycle |
| Inventory / booking / fulfillment / logistics | Owning operational domains | Availability, reservations and execution |

A Marketplace RFQ is not a Procurement RFQ. A Marketplace proposal is not a Procurement award. A Discovery Opportunity is not a quote or commitment.

## 4. Actor and experience model

- **Public buyer:** may browse without an account. Can prepare an unsent local requirement draft. A durable server-side requirement requires an established buyer principal or other currently supported buyer authority; this work does not introduce an authentication provider.
- **Buyer representative:** acts for a buyer business only within a verified, server-authorized relationship. Do not infer business authority from an email domain or contact detail.
- **Seller / supplier:** receives an invitation or responds to an explicitly public request according to visibility policy. Marketplace seller participation and Supplier Network supplier participation remain distinct relationships.
- **Marketplace Network Operations:** governs public request abuse, visibility exceptions and moderation using its separately designed platform authority. No reviewer identity implementation is in scope here.

No AI or agent runtime is required. Human buyer and supplier decisions remain explicit.

## 5. Requirement resource contract

Proposed resource name: `MarketplaceRequirement`.

### 5.1 Required fields

- `requirementId`: server-generated opaque identifier.
- `buyerPrincipalId`: server-derived buyer principal; never trusted from an untrusted client body.
- `version`: monotonically increasing optimistic-concurrency version.
- `status`: lifecycle state.
- `intentType`: `PRODUCT`, `SERVICE`, `CAPABILITY`, or `MIXED`.
- `description`: buyer-authored plain-text intent with bounded length.
- `items[]`: optional structured lines with Catalog reference when known, requested specification, quantity, unit and acceptable alternatives.
- `location`: structured delivery / service geography; precise address is optional and must be collected only when operationally necessary.
- `neededBy`: optional date/window with explicit timezone semantics.
- `commercialContext`: optional buyer-stated currency, budget range, delivery terms and payment preferences; these are buyer constraints, not accepted prices or payment instructions.
- `visibility`: `PUBLIC`, `INVITED_SUPPLIERS`, or `PRIVATE_BUYER`.
- `responseDeadline`: optional deadline.
- `createdAt`, `updatedAt`: server timestamps.

### 5.2 Data minimization

Do not require a buyer to know Sellify's internal Catalog taxonomy. Accept a human description first; enrich with structured fields progressively. Do not require exact coordinates, legal identity, business registration or full procurement metadata to express an initial requirement.

Keep confidential contact information and precise delivery details in restricted fields, not in public discovery projections. Public requirements must be reviewed for personal data leakage before publication.

### 5.3 Status lifecycle

Proposed states:

- `DRAFT`: local or server draft, not discoverable by suppliers.
- `OPEN`: visible according to the selected visibility policy and accepting responses.
- `PAUSED`: temporarily not accepting new invitations/responses.
- `CLOSED`: buyer has ended the response window.
- `CANCELLED`: buyer cancelled before commercial acceptance.
- `FULFILLED`: informational terminal state only after authoritative downstream evidence; not inferred from a proposal or Order alone.

Supplier invitation state is a separate resource/lifecycle, not a Requirement status. Proposal state is also separate.

Terminal-state reopening, retention and deletion policies require an explicit policy decision before runtime implementation.

## 6. Visibility and confidentiality

- `PUBLIC`: sanitized requirement projection may be discoverable by eligible suppliers and public buyers. Buyer identity/contact and sensitive details remain hidden unless explicitly disclosed by policy.
- `INVITED_SUPPLIERS`: only the buyer and explicitly invited eligible supplier principals can read the requirement and respond.
- `PRIVATE_BUYER`: only the buyer's authorized principal(s) can read it; no supplier discovery exposure.

Visibility must be enforced server-side on every read, search, invitation, proposal, attachment and event endpoint. Hiding a UI element is not authorization.

Changing visibility requires expected-version concurrency, audit and re-evaluation of existing invitations and responses. No public index may contain confidential payloads.

## 7. Discovery and candidate orchestration

Use the existing Discovery Fabric as a read-only candidate source. Do not let Discovery persist requirements or invitations.

The existing Supplier Network provider currently requires tenant context. Therefore, do not remove that guard or expose tenant-scoped supplier data publicly as a shortcut. Wave 0 implementation must identify a narrowly scoped, authorization-safe federation contract that can expose only supplier-approved discoverability fields to public Marketplace matching.

Candidate result should include:
- source authority and entity reference;
- match rank and deterministic explanation;
- hard-constraint pass/fail/unknown;
- capability, qualification and trust evidence references with freshness;
- capacity declarations with their validity window and self-reported/verified quality;
- explicit unknown or stale markers;
- why a candidate was excluded, where safe to disclose.

A candidate match is not a supplier endorsement. A declared capacity signal is not confirmed stock, availability or a commitment. Never rank a candidate as eligible when a mandatory hard constraint is unknown or failed; represent it as conditional or excluded.

No new search index or ranking engine. Extend existing provider contracts only where the evidence audit proves necessary.

## 8. Invitations and supplier responses

### Invitation

Buyer-controlled, explicit, idempotent command. Invitation records must preserve requirement version, recipient supplier principal, visibility, invited-by buyer principal, sent time, expiry and status. Do not send an invitation automatically to every discovery candidate.

Suggested states: `PENDING`, `SENT`, `ACCEPTED`, `DECLINED`, `EXPIRED`, `REVOKED`, `FAILED`.

An invitation is not a supplier commitment.

### Proposal

A supplier response is a proposal, not an Order, Quote acceptance, Procurement Award or capacity reservation.

Each proposal version should preserve:
- supplier principal and relevant Marketplace/Supplier Network relationship provenance;
- requirement version answered;
- offered line/specification, quantity and unit;
- price and currency, validity period, taxes/fees and delivery/service terms;
- lead time / proposed schedule;
- substitutions and exclusions;
- capacity evidence reference, observed time, validity and quality;
- attachments/evidence references under controlled access;
- revision number, submitted time and explicit supplier attestation.

Unknown values remain unknown. Do not fabricate comparability when units, currency, scope, tax treatment or delivery terms differ. The comparison view must show non-comparable dimensions and require clarification where necessary.

## 9. Commerce handoff

Selecting a proposal records the buyer's selection intent and triggers the existing owning-domain flow. It does not itself accept a Quote or create an Order.

The seller must provide or confirm a canonical Commerce Quote with current pricing evaluation and immutable Offering / line snapshots. The buyer explicitly accepts through existing Commerce acceptance authority. Commerce creates the canonical Order.

No direct write to Orders from Marketplace Requirement code. No duplicate quote or order tables.

No automatic Payment capture, Inventory reservation, Booking, Fulfillment or Logistics execution. Those occur only through their existing explicit domain workflows and preconditions.

## 10. Reliability, concurrency and audit

All mutating commands require:
- server-derived actor / buyer principal and server-side authorization;
- idempotency key scoped to actor + command + resource;
- expected version for concurrent updates;
- transactionally consistent state changes;
- append-only audit event with actor, action, resource, before/after version, reason where required, timestamp and correlation ID;
- safe replay semantics and explicit conflict responses;
- bounded request sizes and attachment controls.

Never trust client-supplied buyer principal, supplier organization, reviewer, status, match score, price or availability as authoritative.

## 11. Offline and provisional semantics

A client may prepare a local draft offline. It is visibly local and not submitted, discoverable, invited or accepted until server acknowledgement.

Queued submit/invite/proposal actions remain pending until server reconciliation. A timeout or lost response must not be displayed as success. Replays use the same idempotency key. Conflicts require a reviewable reconciliation path; do not silently overwrite another actor's changes.

## 12. Delivery sequence and leverage

### Wave 0 — complete evidence audit
- Map route handlers, stores, migrations, audit and auth policy for Marketplace buyer activity and supplier discovery.
- Determine what buyer-principal branch work is available and its dependency order.
- Identify safe public Supplier Network federation fields and authorization.
- Map existing notification/channel adapters; channels are replaceable delivery adapters, not the requirement authority.
- Record source hashes / regression constraints before editing protected files.

### Wave 1 — contract and read-only UX
- Finalize Requirement, Invitation and Proposal schemas/state machines.
- Define public/supplier-safe projection.
- Add a "Can't find what you need? Describe your requirement" entry from empty search / no exact listing and category pages.
- Allow local unsent draft with progressive prompts; avoid blocking discovery.
- Do not yet invite suppliers or create commerce records.

### Wave 2 — persistence and buyer lifecycle
- Add Marketplace-owned requirement persistence and HTTP commands with authorization, idempotency, expected version and audit.
- Support create, read, update draft, submit/open, pause, close and cancel.
- Add visibility-safe buyer activity integration.

### Wave 3 — candidate discovery and invitations
- Federate safe supplier discovery into public requirement matching.
- Present explainable candidates, unknown/stale evidence and exclusions.
- Buyer selects invitees; implement invitation lifecycle and delivery adapters.

### Wave 4 — supplier proposals and comparison
- Add supplier response, clarification and versioned proposal lifecycle.
- Build a comparable comparison model that preserves unknown/non-comparable values.

### Wave 5 — Commerce handoff
- Create/confirm existing canonical Commerce Quote and explicit acceptance path.
- Reuse existing immutable quote/order snapshots; no direct order creation.

### Wave 6 — full proof and rollout readiness
- Isolated HTTP/SQLite regression; no production migration.
- Run existing Marketplace, Buyer Principal, Discovery, Supplier Network, Procurement, Pricing, Quote/Order, Payment and operational regression suites.
- Add privacy/authorization adversarial tests and load tests for discovery fan-out.
- Provide a reversible feature-flagged rollout plan; no deployment without approval.

## 13. Required tests

- Public browse and requirement draft work without sign-in.
- Server submission requires a valid existing buyer principal; spoofed IDs are rejected/ignored.
- Visibility isolation across public, invited and private requirements.
- No contact/address leakage through search, provider, logs or events.
- Supplier Network tenant boundary remains intact; public federation exposes only explicitly approved fields.
- Stale/unknown/conditional capacity is never rendered as confirmed supply.
- Hard constraints, ranking explanation and exclusions are deterministic and reproducible.
- Invitations are buyer-controlled, idempotent, revocable and auditable.
- Suppliers cannot read other suppliers' private proposals.
- Proposal revision and clarification preserve history.
- Non-comparable currency/unit/scope is visibly flagged.
- Proposal selection cannot directly create Quote acceptance, Order, Procurement Award/PO, Payment, reservation or fulfillment.
- Commerce handoff preserves canonical immutable commercial snapshots.
- Concurrent updates return conflict; idempotent replay does not duplicate side effects.
- Offline draft / queued submit never appears server-accepted before reconciliation.
- Existing domain regression suites remain green.

## 14. Explicit exclusions

- No OIDC or authentication-provider work.
- No AI/agent runtime or AI-based ranking in R1/R2.
- No mandatory Business Workspace for public buyers or independent sellers.
- No second sourcing/RFQ/procurement/quote/order engine.
- No automatic supplier invitations or commitments.
- No inferred inventory, capacity, booking, delivery or payment facts.
- No production migration, deployment, merge or production behavior change without explicit approval.

## 15. Open decisions for review

1. Whether public requirements are indexed by default or require moderation for selected categories/markets.
2. Which supplier-approved fields can be exposed to public requirement matching without tenant context.
3. Whether buyer contact is disclosed only after supplier selection, after mutual interest, or only through a controlled message relay.
4. Response deadline defaults and extension policy.
5. Requirement and proposal retention/deletion policy.
6. Whether mixed product/service requirements are one requirement with typed lines or multiple linked requirements.
7. Which existing notification adapters can be reused without making any one channel mandatory.

These decisions should be resolved from user value, privacy, trust and operational evidence—not from whichever implementation is easiest.

## 16. Follow-up source audit — public route and persistence seams

A second source pass checked the public Marketplace route handlers, unified discovery handler, current-main store source, and Marketplace empty state. This section records implementation facts beyond the initial provider-level audit.

### 16.1 Public discovery can already compose a safe provider subset

Current `backend/server.js` exposes:
- `GET /api/marketplace/search`, which calls `searchMarketplaceListings()` and returns the listing feed.
- `GET /api/discovery/products`, a public, read-only Marketplace Product provider route with query inputs for search, category, currency and seller.
- `GET /api/discovery` and `POST /api/discovery`, which delegate to Unified Discovery.

The unified handler defaults to all providers, including `supplier-network`. When Supplier Network is included, it requires a tenant `chatId`, tenant session and `supplier-network:discovery:discover` authorization. However, the handler accepts an explicit provider subset. If the caller requests only `commerce.marketplace` and `commerce.organization`, the Supplier Network authorization branch is not entered; those public providers can be composed without inventing another discovery API.

**Leverage decision:** use the existing unified endpoint with an explicit public provider allowlist for public buyer discovery. Do not call the default provider set from an anonymous public page. Keep Supplier Network out of that request until its public-safe federation contract is implemented and reviewed.

Example public read contract:

```http
GET /api/discovery?providers=commerce.marketplace,commerce.organization&search=coffee&limit=30
```

The exact accepted filter vocabulary remains the existing Discovery market-context contract; this example is an integration shape, not a new API implementation.

### 16.2 Supplier Network is not made public by removing one guard

The current Supplier Network provider calls `discoverSupplierNetwork(chatId, input, actor)`. The HTTP route also requires a tenant session and authorization. Phase 18.10 handoff and trust/qualification visibility regression establish that discoverability and evidence visibility are deliberately governed:
- supplier participation/discoverability controls network eligibility;
- public/network/relationship visibility are distinct;
- PRIVATE and CONFIDENTIAL qualification evidence must not be promoted;
- later source-visibility tightening must also hide previously projected evidence;
- a non-discoverable supplier is relationship-scoped, not globally discoverable.

Therefore, a public Marketplace adapter must be a narrow server-side projection with an explicit supplier-approved field allowlist and source-visibility rechecks. It must not reuse a buyer tenant's `chatId`, impersonate a tenant actor, or return the full Supplier Network discovery row.

### 16.3 Main does not yet contain a durable Marketplace Requirement authority

The inspected current-main `backend/lib/store-sqlite.js` has no Marketplace Requirement, Marketplace RFQ, or buyer-principal persistence contract. The public Marketplace checkout still accepts buyer contact / buyer reference inputs for its existing order flow; that is not a durable buyer-owned requirement lifecycle and must not be treated as buyer identity or requirement ownership.

The current public Marketplace empty-search branch in `app/src/marketplace/listings.js` only renders a no-results message and search tips. There is no buyer requirement CTA or requirement composer in the current public Marketplace UI.

The buyer-principal implementation exists as separate unmerged work (PR #441 at the time of this audit), not as current-main capability. This Marketplace work does not change or extend authentication. Durable requirement submission must depend on an already-approved buyer ownership authority; until then, the safe first increment is an explicitly local, unsent draft.

### 16.4 Minimal implementation order

1. **Public discovery improvement:** route public Marketplace search and no-result recovery through Unified Discovery with an explicit `commerce.marketplace,commerce.organization` provider allowlist. Preserve the existing listing search/checkout contracts and do not expose Supplier Network.
2. **Local draft-first buyer UX:** add a progressive requirement composer from the empty state and relevant discovery surfaces. Persist only as a local provisional draft using the existing browser storage abstraction. Label it clearly as “saved on this device — not sent”; provide edit, resume and delete. Do not claim that suppliers were contacted or that a requirement is open.
3. **Durable Requirement API:** only after a valid buyer-ownership authority is available, add Marketplace-owned persistence and commands with server-derived ownership, visibility enforcement, idempotency, expected version and audit. This step must not introduce an auth provider.
4. **Supplier federation:** separately add the narrow public-safe Supplier Network projection and adversarial privacy tests. This is not a prerequisite for local draft capture or public product discovery.
5. **Invitations, proposals and Commerce handoff:** proceed only after the requirement persistence and supplier visibility contracts pass their isolated regressions.

This sequence gives the public Marketplace an immediate “search → discover → describe what is missing” path while avoiding premature public supplier data exposure, anonymous server-side ownership ambiguity, and duplicate sourcing authority.