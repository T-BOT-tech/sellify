# MKT-AUD-11E — Discovery Fabric, Public Marketplace and Requirement-First Sourcing Integration Audit

**Date:** 2026-12-28  
**Repository:** `T-BOT-tech/sellify`  
**Audited main baseline:** `56ce6332571670af1a42bc9bf952aa28dac81014`  
**Audit type:** Cross-workstream architecture, source and unmerged-branch reconciliation  
**Status:** Focused source audit complete; full mobile/end-to-end runtime validation not performed  
**Scope:** Public Marketplace discovery, seller/supplier/capability result types, requirement-first buyer journey, Discovery Fabric, Phase 21 sourcing projections, local-first preparation, durable Requirement/Invitation/Proposal lifecycle and Commerce handoff  
**Related work:** [Issue #463](https://github.com/T-BOT-tech/sellify/issues/463), [Issue #446](https://github.com/T-BOT-tech/sellify/issues/446), [PR #464](https://github.com/T-BOT-tech/sellify/pull/464), [PR #465](https://github.com/T-BOT-tech/sellify/pull/465), [PR #466](https://github.com/T-BOT-tech/sellify/pull/466), [PR #467](https://github.com/T-BOT-tech/sellify/pull/467), [PR #488](https://github.com/T-BOT-tech/sellify/pull/488), [PR #489](https://github.com/T-BOT-tech/sellify/pull/489), [PR #490](https://github.com/T-BOT-tech/sellify/pull/490), [PR #491](https://github.com/T-BOT-tech/sellify/pull/491), [PR #492](https://github.com/T-BOT-tech/sellify/pull/492), [MKT-AUD-11D / PR #494](https://github.com/T-BOT-tech/sellify/pull/494)

---

## 1. Executive conclusion

Sellify's Marketplace must serve both sides of the commercial network:

- **Supply discovery:** find published products, services, sellers, suppliers, capabilities and eligible propositions.
- **Demand expression:** allow a buyer to describe a need even when no suitable proposition exists.
- **Coordination:** identify possible suppliers, explain evidence and fit, invite selected participants, receive proposals and clarify.
- **Commercial commitment:** hand the buyer's explicit selection to canonical Commerce Quote and Order authorities.
- **Execution:** preserve the separate authorities for Payment, Inventory, Booking, Fulfillment, Logistics and external providers.

The current repository already contains much of the underlying discovery and sourcing intelligence. The missing work is not a second discovery or sourcing engine. It is the complete, independently governed public Marketplace journey that connects these foundations safely.

The most important architecture decision is:

> **Discovery opportunities are derived matches; Marketplace Requirements are buyer-owned commercial intent; Listings are seller-owned publication representations; Proposals are supplier-authored responses; Quotes and Orders remain Commerce authority.**

These objects must be connected by explicit references, provenance and handoffs. They must not be collapsed into one generic Listing, Opportunity, RFQ, Proposal or Order lifecycle.

This audit confirms five distinct layers:

1. Canonical source authorities (Catalog, Marketplace Listing, Supplier Network, Procurement, Commerce and operational domains).
2. A derived, federated Discovery Fabric.
3. A rebuildable search/read projection when justified by scale and freshness needs.
4. Marketplace-owned buyer Requirements, Invitations, Proposals and Clarifications.
5. Purpose-built public Marketplace and participant experiences.

**No runtime, schema, migration, authentication, policy, production or deployment change is authorized by this audit.** It records evidence, reconciles existing work and defines bounded tasks only.

### 1.1 Audit purpose, scope discipline and priority control

This audit exists to make better product and engineering decisions—not to maximize the number of findings, appendices, architectural concepts or implementation tasks.

The governing source hierarchy is vision → product/experience → commerce-domain architecture → technology/operations → repository assessment → delivery sequencing. Repository contents, old documents, open PRs, passing tests and existing limitations are evidence; none automatically defines the product or earns priority.

The Capability Leverage Blueprint states the investment objective directly:

> Maximize valuable business outcomes delivered per unit of architectural complexity, implementation effort, and operational risk.

Part 2 reinforces three constraints:
- Stage 9B prioritizes complete, usable participant journeys over isolated screens.
- Its release horizons preserve the full 2033 destination while sequencing R1/R2 around reliable commercial foundations, complete first journeys, independent Marketplace/Workspace experiences, seller participation, direct commerce and sourcing.
- Stage 9C capability priorities describe strategic leverage, not proof that a capability is missing from the repository.

**The objective of this Marketplace pilot audit** is therefore to establish, with evidence, whether the current Marketplace can support a coherent first valuable buyer/seller journey and identify only the minimum justified improvements across experience, channels, capabilities, data, authority, integrations, operations and failure/recovery. Demand-first sourcing remains part of the target Marketplace; it must not become an excuse to design every future sourcing, identity, trust or orchestration capability before the first journey is verified.

#### Mandatory priority test

A finding becomes a priority only when all applicable questions have evidence-backed answers:

1. **Participant outcome:** Which real participant is blocked or materially underserved, and what commercial outcome is affected?
2. **Observed evidence:** Which current-main source, route, test, browser/runtime observation or concrete failure demonstrates the gap? Is it current, or only an old document, proposed PR or target-state requirement?
3. **Authority:** Which domain owns the fact and consequential state transition? Does the proposed work preserve that ownership?
4. **Leverage:** Does it improve a complete journey or safely unlock reuse across experiences/channels, rather than add abstract flexibility?
5. **Proportionality:** Is this the smallest sufficient change? Can an existing capability, adapter, configuration or process solve it?
6. **Readiness and risk:** Are dependencies, identity/authority, data, migration, privacy, operations and recovery sufficiently understood to define a bounded task?
7. **Priority displacement:** What more valuable work would be delayed by doing this now?

If the participant outcome, evidence or authority is unknown, the item is an **open question**, not a build task. If its value is plausible but not presently needed, it is **deferred**. If it is duplicated, overcomplicated or unrelated to the pilot, it is **excluded**. Strategic target-state inclusion does not itself make an item an immediate delivery priority.

#### Explicit anti-drift rules

- Do not create a task merely because a field, table, API, permission, service, pattern or document could exist.
- Do not convert every unresolved design question into a new subsystem or schema.
- Do not follow an unmerged PR's scope as if it were an approved product requirement.
- Do not treat a source-code absence as a customer problem without connecting it to a required journey.
- Do not reopen an already implemented and verified capability unless new evidence shows a real defect or unmet outcome.
- Do not pursue a new identity provider, universal party registry, second Customer database, relationship-mapping subsystem, graph database, universal workflow/event engine, microservice split or AI/agent runtime without a specific validated need and an approved dependency path.
- Stop a line of investigation when its answer would not change the next product or engineering decision.
- Keep one concise decision/evidence record; do not multiply overlapping architecture documents or appendices to preserve every speculation.

#### Current focus correction

The audit has accumulated detailed design analysis around Discovery contracts, public supplier projections, Requirement/Proposal lifecycles, public references, Quote handoff and Customer association. These are useful boundary investigations, but their presence in this document does not prove that all are immediate work.

The current source evidence narrows the next decision:
- PR #465 is an **open, draft, unmerged** proposal. Its Requirement draft stores only a local draft ID, need, quantity, location, needed-by date, details and timestamps in the browser/device storage path. It does not collect buyer person/Organization identity, contact details or channel identity, and it does not submit a Requirement to the server.
- Current main has no durable Marketplace Requirement submission route or Marketplace Requirement persistence path identified in the inspected server/store source. The local draft must not be described as a server-owned Requirement.
- PR #488 is a documentation-only lifecycle proposal, not an implemented buyer-principal or durable Requirement API.
- Current tenant sessions are tenant-scoped. The inspected session path is based on existing Telegram authentication and tenant membership; it is not evidence of a general public Marketplace buyer/Organization principal. The existing Marketplace checkout's optional body buyer_id fallback is not, by itself, proof of buyer identity or represented-Organization authority.
- The existing Customer domain is seller-Organization-owned. Its contact-based natural-key matching is deduplication, not proof that a Marketplace actor represents that Customer or buyer Organization.

**Decision:** Do not start MKT-SOURCE-01 as a Customer relationship schema or identity project. Keep it blocked as a future handoff question until a real durable Requirement journey and its trusted buyer principal/represented-party authority are established. Reuse the existing Customer domain if and when a seller-side Quote handoff actually needs it; do not design a mapping subsystem in advance.

#### Immediate audit work and stop condition

Return focus to the Marketplace pilot journey itself:
1. Verify the current public Marketplace experience and source-backed listing/search behavior.
2. Verify the direct-purchase/cart/checkout journey and its participant, channel, authority and recovery boundaries.
3. Verify the PR #465 local Requirement-draft experience only as a local preparation/recovery adjunct; preserve its honest local-only state.
4. Record actual mobile/browser preview and end-to-end validation status. Do not claim it is verified when it has not been run.
5. Produce a short evidence-backed disposition and a small number of bounded tasks only where a demonstrated gap blocks the pilot.

Do not expand durable sourcing, supplier invitations, Proposal submission, buyer identity, Customer mapping, cross-seller federation or advanced orchestration until the above pilot evidence shows which one is the next necessary dependency. This is sequencing, not a reduction of the 2033 vision.

### 1.2 Direct-purchase checkpoint — buyer-confirmed price and currency

**Why this is in scope:** A buyer's displayed commercial terms must remain consistent with the terms accepted at checkout. This is a concrete purchase-journey trust requirement, not a proposal for a new pricing engine.

**Current-main evidence (baseline `56ce6332571670af1a42bc9bf952aa28dac81014`):**

| Evidence | What the source establishes |
|---|---|
| `app/src/marketplace/checkout.js` (blob `67020e8a6d0f8af226c800045253f3cbe690cc5a`) | Builds each checkout line with the displayed `price` and `currency`, alongside seller/item references and quantity. |
| `app/src/marketplace/listings.js` (blob `90789d378e0f056cefa804850cedc4c82978d592`) | Refreshes listings and rebases compatible cart entries to the current listing. It explicitly warns about unit, precision and delivery-rule changes, but no equivalent buyer-review warning is present for price/currency changes. |
| `backend/server.js` (blob `3a9eb659639604d015e1e9456aa5c04ccaf7dce5`) | Passes the request's item array to `createMarketplaceOrder`; it does not itself enforce a submitted-price/currency precondition. |
| `backend/lib/store-sqlite.js` (blob `d605e67c52c571b1a574c13c9a633c35fde16dfa`) | Resolves the canonical Catalog row and uses `row.price_minor` and seller Organization currency. The inspected request hash covers buyer identity/name/phone, seller/item/quantity and delivery details; it does not include the buyer's submitted price/currency. The returned order contains canonical totals. |
| `phase0/marketplace-fractional-cart-ui-regression.mjs` (blob `8f3faba21415d2f47f058bb5f088e0e9b52f98b7`) | Checks that the UI handles `MARKETPLACE_PRICE_CHANGED` and `MARKETPLACE_CURRENCY_CHANGED`, but these assertions are source-shape checks, not proof the server emits those conditions. |
| `phase0/phase11.4-marketplace-integrity-regression.mjs` (blob `e580ba96e56a602176d828ffd2aead7e1b34e263`) | Covers canonical server-side price calculation, idempotency, multi-currency totals, inventory and Payment Core boundaries. The inspected cases do not exercise a buyer-submitted price/currency snapshot that becomes stale before checkout. |

**Finding:** The server correctly refuses to trust browser-authored prices as commercial truth. However, the current inspected path does not demonstrate that it rejects a stale buyer quote before committing the order. The UI's expected stale-price/currency error handling is not connected to an identified server-side precondition. A buyer may therefore see one cart total while the server creates the order using a newer Catalog price or seller currency, without a demonstrated explicit reconfirmation step.

**Confidence and limits:** This is a source-level contract gap with a concrete test-coverage gap, not a verified production incident. No runtime checkout or mobile browser test was run in this audit. Do not describe the behavior as a confirmed customer loss or exploit.

**Disposition:** PRIORITIZE a narrow contract-validation step before treating direct Marketplace checkout as pilot-verified. Do not replace Pricing, Catalog, checkout, Inventory or Payment. Do not create a new service or schema merely for this issue.

**Bounded validation:** Exercise the actual buyer flow with (a) unchanged price/currency, (b) Catalog price changed after the buyer loads/adds the item, (c) seller currency changed, (d) retry after an ambiguous response, (e) legacy Telegram handoff and any older client payloads. Establish whether the server must reject stale commercial snapshots with a definitive conflict, refresh the authoritative listing, require buyer review/reconfirmation, and then accept a new idempotent intent. Verify rejected stale intents create no order, SALE movement, inventory reservation, payment allocation or settlement. Verify accepted order totals/currency match the terms shown at the final buyer confirmation. Keep legacy compatibility explicit; never infer a missing buyer snapshot is a match.

**Potential smallest solution, only if validation confirms it:** Treat the client-supplied price/currency as an untrusted *comparison snapshot*, never as a price input. Compare it to the server's current Catalog/Organization values, return a stable conflict on mismatch, and let the existing UI refresh and obtain explicit buyer confirmation before creating a new idempotent intent. This is a candidate, not an implementation instruction or authorization.

## 2. Governing product direction

The governing source is Sellify Part 2 (Stages 9B–9G), which supersedes earlier sequencing where they differ. It establishes that Marketplace search is broader than product search and must support intents such as:

- Buy a product.
- Find a supplier for a specification.
- Find a service provider in a geography.
- Compare offers for a quantity.
- Find a provider with a capability.
- Request a solution when no Listing exists.
- Find supply that can reach a delivery destination.
- Find rental, subscription or recurring-service propositions.

A product, seller, service, supplier capability, sourcing opportunity and ecosystem capability are different result kinds. Search results must identify what kind of object is being shown and what action is actually supported.

Part 2 also establishes requirement-first discovery: when suitable supply is missing, the buyer can express a structured need and choose its visibility/sourcing scope. Sellify can then identify eligible suppliers or invite responses without inventing supply or claiming a commitment.

The Commercial Architecture Refinement v1.1 reinforces that a coherent proposition may span canonical components and multiple operational lifecycles, while each domain retains its own authority.

The working rule remains:

**One governed capability, many purpose-built experiences, multiple interoperable channels, and one consistent source of commercial truth.**

## 3. Evidence baseline and method

### 3.1 Repository baseline

Current `main` was rechecked. The latest main commit returned by repository commit search was:

`56ce6332571670af1a42bc9bf952aa28dac81014`

The source files below were inspected on this baseline. The unmerged PR branches were inspected separately and are labelled as proposals, not current-main implementation.

### 3.2 Main-branch source evidence

| Source | Confirmed responsibility |
|---|---|
| [Discovery provider registry](https://github.com/T-BOT-tech/sellify/blob/56ce6332571670af1a42bc9bf952aa28dac81014/backend/lib/discovery/provider-registry.js) | Process-local provider registry; no entity persistence or authorization authority. |
| [Discovery Fabric bootstrap](https://github.com/T-BOT-tech/sellify/blob/56ce6332571670af1a42bc9bf952aa28dac81014/backend/lib/discovery/index.js) | Composes Marketplace product, organization and tenant-scoped Supplier Network providers, matching, ranking, opportunity and intent-translation modules. |
| [Unified Discovery](https://github.com/T-BOT-tech/sellify/blob/56ce6332571670af1a42bc9bf952aa28dac81014/backend/lib/discovery/unified-discovery.js) | Federates selected providers, normalizes market context, matches/ranks deterministically and returns derived non-persistent opportunities. |
| [Marketplace product provider](https://github.com/T-BOT-tech/sellify/blob/56ce6332571670af1a42bc9bf952aa28dac81014/backend/lib/discovery/marketplace-product-provider.js) | Read-only Catalog-backed Marketplace discovery projection, with source authority and action links. |
| [Marketplace organization provider](https://github.com/T-BOT-tech/sellify/blob/56ce6332571670af1a42bc9bf952aa28dac81014/backend/lib/discovery/marketplace-organization-provider.js) | Read-only discovery of canonical Organizations with current Catalog Marketplace presence. |
| [Tenant Supplier Network provider](https://github.com/T-BOT-tech/sellify/blob/56ce6332571670af1a42bc9bf952aa28dac81014/backend/lib/discovery/supplier-network-provider.js) | Federates existing Supplier Network discovery; requires tenant context and actor; its request-quote action targets Procurement RFQ. |
| [Opportunity model](https://github.com/T-BOT-tech/sellify/blob/56ce6332571670af1a42bc9bf952aa28dac81014/backend/lib/discovery/opportunity-model.js) | Deterministic, provenance-bearing derived opportunity; no persistence and no action execution. |
| [AI intent translation boundary](https://github.com/T-BOT-tech/sellify/blob/56ce6332571670af1a42bc9bf952aa28dac81014/backend/lib/discovery/ai-intent-translation.js) | Injected translator boundary only; AI can translate natural language to allowlisted structured intent, not generate candidates, rank, score trust, authorize or execute. |
| [Discovery matching](https://github.com/T-BOT-tech/sellify/blob/56ce6332571670af1a42bc9bf952aa28dac81014/backend/lib/discovery/matching-contract.js) | Hard eligibility constraints before soft deterministic match score; score is distinct from trust. |
| [Explainable ranking](https://github.com/T-BOT-tech/sellify/blob/56ce6332571670af1a42bc9bf952aa28dac81014/backend/lib/discovery/explainable-ranking.js) | Ranks eligible candidates and explains factors; does not own trust, source truth or execution. |
| [Phase 19.12 handoff](https://github.com/T-BOT-tech/sellify/blob/56ce6332571670af1a42bc9bf952aa28dac81014/PHASE19.12_IMPLEMENTATION_HANDOFF.md) | Discovery Fabric cumulative exit record; read-only, derived, non-persistent, non-executing. |
| [Phase 19.12 structural regression](https://github.com/T-BOT-tech/sellify/blob/56ce6332571670af1a42bc9bf952aa28dac81014/phase0/phase19.12-full-ecosystem-discovery-exit-regression.mjs) | Structural assertions for provider, matching, ranking, opportunity, unified API and AI boundary. |
| [Phase 21 sourcing opportunity](https://github.com/T-BOT-tech/sellify/blob/56ce6332571670af1a42bc9bf952aa28dac81014/app/src/phase21-sourcing-opportunity.js) | Derived opportunity over Agriculture commodity, Procurement demand and Supplier Network capability/supply. |
| [Phase 21 supply gap](https://github.com/T-BOT-tech/sellify/blob/56ce6332571670af1a42bc9bf952aa28dac81014/app/src/phase21-supply-gap-alternative-sourcing.js) | Derived supply-gap and alternative-sourcing projection; no Inventory fact, reservation, award or transaction authority. |
| [Phase 21 handoff](https://github.com/T-BOT-tech/sellify/blob/56ce6332571670af1a42bc9bf952aa28dac81014/PHASE21.9_IMPLEMENTATION_HANDOFF.md) | Delegation-only handoff to existing Procurement and Commerce authorities. |

### 3.3 Unmerged work inspected

The following work is open/draft and must not be described as shipped:

| PR | Branch / relationship | Current proposal |
|---|---|---|
| #464 | Direct from older main baseline `a50af24...` | Marketplace Buyer Requirement and Sourcing Journey contract. |
| #465 | Direct from older main baseline `a50af24...` | Local-first buyer requirement drafts in the existing public Marketplace. |
| #466 | Stacked on #465 | Public seller/organization discovery in Marketplace buyer search. |
| #467 | Stacked on #466 | Public-safe Supplier Network discovery provider and Marketplace supplier cards. |
| #484–#485 | Earlier sourcing-response branch chain | Buyer-private sourcing decision dossier and buyer-recorded response evidence follow-up. |
| #486 | Stacked on #485 | Supplier Proposal authority readiness audit. |
| #487 | Stacked on #486 | Proposed purpose-specific connected-seller Proposal-submit authorization. |
| #488 | Stacked on #487 | Requirement → Invitation → Proposal → Clarification → comparison → Commerce Quote handoff lifecycle contract. |
| #489 | Stacked on #488 | Lifecycle implementation-readiness matrix. |
| #490 | Stacked on #489 | Policy decision register and recommended defaults. |
| #491 | Direct from current main baseline | Proposal authority acceptance criteria; policy proposal, not implementation. |
| #492 | Direct from current main baseline | Contextual-role mutation/audit atomicity implementation with reported exact-head CI validation; still open/draft/unmerged. |
| #493 | Direct from current main baseline | Current-versus-target Listing projection correction. |
| #494 | Direct from current main baseline | MKT-AUD-11D Listing target and Offering lifecycle audit. |

### 3.4 Verification limits

This audit inspected current-main source, regression definitions, relevant unmerged PR diffs and branch contents. It did not run these regressions, browser tests, live HTTP journeys, a mobile preview or production checks. PR descriptions and existing handoff reports are not a substitute for re-running tests on an accepted integration head.

## 4. Current-state findings

### MKT-11E-01 — Discovery Fabric is already a reusable federation and matching layer

**Status:** Implemented on current main; Phase 19.12 handoff reports cumulative exit PASS.

The Discovery Fabric currently composes:
- `commerce.marketplace` product discovery.
- `commerce.organization` discovery for organizations with public Marketplace presence.
- `supplier-network` tenant-scoped Supplier Network discovery.

It normalizes market context, applies hard eligibility constraints before ranking, ranks deterministically, explains the factors, preserves source authority/evidence/action references and derives opportunity objects.

The Discovery Opportunity model explicitly declares:
- `derived: true`
- `persistent: false`
- `executableHere: false`
- `owningDomainRequired: true`
- AI ranking disabled.

**Leverage:** Reuse this fabric as the common discovery composition and match layer. Do not create a second Marketplace search/ranking/sourcing engine.

**Boundary:** Discovery does not own canonical Listings, supplier profiles, requirements, proposals, Quotes, Orders or operational commitments.

### MKT-11E-02 — Public and tenant-scoped Supplier Network discovery must remain separate providers

**Status:** Tenant-scoped provider is current main; public-safe provider is proposed in PR #467.

The current `supplier-network` provider requires `chatId` and an actor, delegates to existing tenant-scoped Supplier Network discovery, and returns a request-quote action targeting the tenant Procurement RFQ route. It is not an anonymous public supplier search endpoint.

The server's unified discovery handler checks whether the requested provider set includes `supplier-network`. When it does, the handler requires a tenant, session and `supplier-network:discovery:discover` permission. The default unified provider set includes this provider. Consequently, public Marketplace callers must pass an explicit public provider allowlist rather than call the default provider set.

PR #466 already proposes an explicit allowlist of:
- `commerce.marketplace`
- `commerce.organization`

PR #467 adds a distinct `supplier-network.public` provider. Its inspected branch source:
- Reads through `discoverPublicSupplierNetwork()`.
- Requires the supplier to be active/discoverable and the profile to be explicitly `PUBLIC`.
- Filters each supplier-owned Catalog/capability/service-area record by its own public visibility.
- Uses a buyer-safe field projection.
- Omits private relationship data, private contact references, supplier SKU and private evidence identifiers.
- Exposes declared capacity as `DECLARED`/self-reported or `UNKNOWN`, not operational availability.
- Sets `operationalAvailability: 'UNASSESSED'` and `commitment: false`.
- Exposes no actions from the public supplier provider.

The branch regression specifically tests PUBLIC versus NETWORK visibility, inactive discoverability, record-level visibility filtering, private-field leakage, read-only behavior and continued tenant-scoped discovery requirements.

**Disposition:** KEEP the two Supplier Network providers separate. REUSE the new public-safe projection if its branch is reviewed, rebased, tested and accepted. Never remove tenant authorization to make the private provider appear public.

### MKT-11E-03 — Public Marketplace search currently has more than one discovery surface

**Status:** Current main has separate listing and Discovery endpoints; public seller/supplier experience enhancements are unmerged.

Current public product search remains `GET /api/marketplace/search`, which reads Catalog-flag-backed Marketplace listings.

The Discovery Fabric has a separate `/api/discovery` route and provider selection. Public product/organization discovery can be composed without tenant authentication by selecting only public providers. Supplier Network federation requires an authenticated tenant context unless the separate public provider is used.

PR #466 proposes a public Marketplace UI integration:
- Explicit public provider allowlist.
- Debounced search.
- Stale-response protection.
- Seller organization cards.
- Clear description that these are organizations with Catalog items currently marked for Marketplace presence.
- No unsupported seller click-through route.
- No transaction or identity side effect.

PR #467 extends this with public Supplier Network profile cards and a distinct public provider.

**Gap:** These public seller/supplier cards are additional discovery result sections; they do not yet establish a complete unified result experience for every target result kind or a canonical detail/action journey.

**Disposition:** ADAPT the existing Marketplace search experience and Discovery Fabric composition. Do not replace the current listing endpoint or add a duplicate search engine.

### MKT-11E-04 — Marketplace Requirement is a separate durable buyer-intent authority, not a Discovery Opportunity

**Status:** Target contract in PR #464 and #488; no durable public Marketplace Requirement runtime established on current main by this review.

PR #464 defines a Marketplace-owned Requirement resource and lifecycle. PR #488 refines the complete Requirement/Invitation/Proposal/Clarification model and distinguishes:
- `DRAFT_LOCAL`: unsent browser/device-local state.
- `SUBMITTED`: server-accepted Requirement under verified buyer authority.
- `OPEN`, `PAUSED`, `CLOSED`, `CANCELLED`, and an informational `FULFILLED` state.
- Separate Invitation and Proposal lifecycles.
- Exact Requirement revisions answered by Proposals.
- Buyer-controlled visibility and invitation.
- Explicit, immutable Proposal versions and clarifications.
- Selection as a precondition to Quote preparation, not Quote acceptance.

The current Discovery Opportunity is a derived, non-persistent match between an intent and a candidate. It is not a buyer-authored request, a durable Requirement, an Invitation, a Proposal, a Quote or a commitment.

**Critical distinction:**

| Object | Meaning | Persistence / owner |
|---|---|---|
| Search intent | What the buyer is asking the search system to find now | Transient query context |
| Discovery candidate | A source-backed seller, product, supplier or other result | Read projection from source authority |
| Discovery Opportunity | A deterministic eligible match with evidence and action links | Derived/non-persistent Discovery Fabric output |
| Local Requirement draft | Buyer-prepared need not yet submitted | Device-local provisional state |
| Marketplace Requirement | Buyer-owned durable sourcing request and visibility | Marketplace |
| Invitation | Buyer-controlled request to a named eligible supplier | Marketplace |
| Supplier Proposal | Supplier-authored response under proven authority | Marketplace |
| Commerce Quote | Canonical seller-issued commercial offer | Commerce |
| Order | Accepted commercial transaction | Commerce |

**Leverage:** Reuse Discovery Fabric outputs to help populate and explain candidates for a Requirement. Preserve the original buyer Requirement as its own immutable/revisioned intent record. Do not persist every search query or derived opportunity as a Requirement.

### MKT-11E-05 — Local-first Requirement preparation is a valuable low-friction first stage

**Status:** Proposed implementation in PR #465; not on current main.

PR #465 adds a requirement recovery composer directly into the existing Marketplace buyer surface:
- Appears when no Listings match.
- Remains available even when Listings exist, because a buyer may need more specific terms.
- Captures a human description, quantity/scale, location, needed-by date and optional details.
- Saves locally through existing asynchronous IndexedDB storage with the existing localStorage fallback.
- Allows resume/edit/delete.
- Caps stored drafts and does not silently discard older drafts.
- Does not collect contact details or infer channel identity.
- Clearly says the draft is private to the browser/device and is not sent to Sellify or a supplier; it is not an RFQ, Quote or Order.

Its regression checks local-only behavior, input normalization, bounds, storage hydration, no network call, no contact/identity capture and both no-results and results-present entry points.

**Leverage:** This is a strong first-release capability because it captures unmet demand without waiting for durable buyer identity, supplier invitations or moderation authority.

**Limit:** Device-local drafts do not automatically synchronize across devices, browser profiles or channels. They are not server-accepted Requirements. UI must preserve this truth and must not label a saved local draft as submitted.

**Disposition:** REUSE the existing Marketplace surface and IndexedDB abstraction. Avoid a parallel local draft store or premature server submission.

### MKT-11E-06 — Phase 21 is useful but specialized; it is not the generic Marketplace Requirement engine

**Status:** Implemented derived sourcing modules on current main.

Phase 21 provides:
- Demand/requirement projections.
- Deterministic commodity matching.
- Sourcing opportunities.
- Supply-gap and alternative-sourcing projections.
- Discovery ranking integration.
- Delegation-only Procurement and Commerce handoff contracts.

However, its canonical references are explicitly specialized:
- Demand reference authority: `procurement`.
- Commodity reference authority: `agriculture`.
- Supplier/capability reference authority: `supplier_network`.

Phase 21's `deriveSupplyGap()` and `createSourcingOpportunity()` are pure derived projections with no persistence, authorization, award, inventory reservation, order, payment or provider execution authority. Its handoff contract delegates to existing Procurement or Commerce authorities and creates no records itself.

**Conclusion:** Phase 21 is a reusable pattern and a specialized sourcing capability, not a generic Marketplace buyer Requirement or RFQ authority.

**Leverage:** Reuse its deterministic matching, evidence, alternative-sourcing, supply-gap and safe handoff patterns where relevant. For agriculture/commodity scenarios, a Marketplace Requirement may reference or adapt the specialized capability through an explicit contract. Do not rewrite its Procurement/Agriculture references into generic Marketplace semantics or force every service/product/rental requirement through commodity matching.

### MKT-11E-07 — Requirement → Invitation → Proposal is a Marketplace lifecycle, not Procurement RFQ

**Status:** Architecture contract in PR #488; runtime not established on current main.

PR #488 defines:
- Marketplace Requirement and revision lifecycle.
- Buyer-controlled Invitation lifecycle.
- Supplier-authored, immutable Proposal versions.
- Clarification linked to Requirement and Proposal revisions.
- Proposal expiry, withdrawal, supersession and buyer selection.
- Public, invited-supplier and private-buyer visibility.
- Offline/provisional states, idempotency, concurrency and conflict behavior.
- Explicit handoff to canonical seller-side Commerce Quote.

The contract explicitly says:
- A local buyer response note or manually recorded external response is not a supplier-authored Proposal.
- A Proposal is not a Quote, accepted offer, Order, Procurement Award, PO, reservation, inventory commitment or payment instruction.
- A Marketplace Requirement is not Procurement Demand/RFQ.
- Supplier response is not Procurement Award.
- The buyer's selection does not automatically create a Quote or Order.

**Disposition:** REUSE PR #488 as the lifecycle contract after its dependency stack and policy decisions are reconciled. Do not create another RFQ or proposal engine.

### MKT-11E-08 — Durable buyer Requirement and connected-seller Proposal submission are blocked by real authority gates

**Status:** Confirmed readiness blockers in PRs #486, #489, #490 and #491; authentication/provider implementation remains paused.

The buyer must have a server-verifiable ownership authority before Sellify accepts a durable Requirement, private activity or confidential sourcing request. A device ID, name, email, phone, Telegram identifier or arbitrary client-supplied buyer ID is not proof of buyer authority.

The current project boundary explicitly pauses OIDC/provider/session implementation. This audit does not resume it or introduce another identity system.

Connected seller Proposal submission is also not ready merely because a user has a seller role:
- Current `marketplace_seller_admin` and `marketplace_seller_staff` contextual roles grant existing Marketplace order operations, not Proposal authorship.
- No current-main `marketplace_proposals:submit` permission is established.
- Existing contextual-role assignment/revocation allows active owners and managers through the generic membership-role management path.
- Granting Proposal submission to seller-admin without considering delegation would allow managers to indirectly delegate that capability.
- PR #487 proposes a purpose-specific permission and a decision on owner-only versus owner/manager delegation.
- PR #490 recommends conservative policy defaults but does not approve them.
- PR #491 converts the proposed rule into acceptance criteria; it does not implement the policy.

PR #492 addresses a separate integrity issue: contextual-role mutation and audit append atomicity. Its issue update reports full Sellify CI and focused checks passing on exact head `dd039b715e912032ef5530fd3e2d594b4fa8cff0`. The PR remains open/draft/unmerged and preserves current owner/manager authorization behavior; it does not implement owner-only delegation or Proposal-submit permission.

Independent sellers remain on an approved external inquiry path until a separately reviewed proof-of-control and seller-authorship contract exists. Buyer-entered notes or manually received messages must remain clearly unverified.

**Disposition:** Keep durable Requirement submission and supplier-authored Proposal runtime gated. Do not use spoofable actor IDs, static reviewer allowlists, tenant roles as platform authority or workarounds to the paused identity track.

### MKT-11E-09 — Public supplier evidence must be presented without turning declarations into verified capacity

**Status:** Existing Supplier Network evidence plus proposed public-safe projection.

PR #467's public supplier projection intentionally preserves:
- Supplier profile and capability source authority.
- Public record visibility.
- Capacity quantity/unit/period where explicitly public.
- Declared evidence quality and observation/validity times.
- `operationalAvailability: 'UNASSESSED'`.
- `commitment: false`.
- No direct transaction actions.

This aligns with Part 2's requirement to distinguish evidence, availability, seller verification, Listing publication and operational commitment.

**Required UI language:** Public profile, declared capability, supplier-stated capacity, stale/unknown evidence, and verified evidence must be visibly distinct. A verified qualification does not verify every product or capacity claim. A published profile does not establish active Marketplace seller participation or Listing approval.

**Disposition:** REUSE source provenance and field allowlists. Never collapse Supplier Network qualification, seller verification, public profile visibility, Marketplace participation and Listing publication into one badge or status.

### MKT-11E-10 — Discovery action links must be target- and authority-aware

**Status:** Existing source action links; target contract must be extended for the broader Marketplace model.

Current Marketplace Product provider returns a `checkout` action to the existing Marketplace checkout path. The tenant Supplier Network provider returns a Procurement RFQ action. The proposed public Supplier Network provider returns no action.

These are not interchangeable:
- A Catalog Product/Service result may offer the existing checkout route, subject to server-side revalidation.
- An Offering-version Listing needs a version-aware configure/Quote action before direct purchase can be claimed.
- An external offer snapshot may support inquiry or a governed handoff, not necessarily checkout.
- A public Supplier Network profile may be informational only until a valid inquiry/invitation path exists.
- A derived Opportunity can link to an owning-domain action but cannot execute it.
- A Marketplace Requirement invitation is a buyer-controlled Marketplace command, not a Procurement RFQ action.

**Required contract:** Each candidate/result must carry a typed result kind, source authority, source entity reference, evidence/provenance, freshness, visibility, and a list of actions with explicit preconditions and owning authority. The client must render only actions returned by the trusted server contract and must not infer them from card type or URL availability.

**Disposition:** ADAPT action contracts as typed targets and lifecycle capabilities are introduced. Never attach a generic `checkout` or `request-quote` action to every discovery candidate.

### MKT-11E-11 — Search/read model and Discovery Fabric are complementary, not competing systems

**Status:** Part 2 target architecture; current main Discovery Fabric is live provider composition, not a dedicated persisted search index.

Part 2 calls for a dedicated Marketplace search/read model separated from canonical business records. It is a derived, rebuildable representation and must not mutate canonical Product, Seller, Price or Availability truth.

Current Phase 19 is a process-level provider registry and live federated composition. It declares no Discovery Opportunity persistence. These statements do not conflict:
- Discovery Fabric composes providers, evaluates intent, matches, ranks and derives current opportunities.
- A future search/read projection may provide fast, filtered retrieval from approved public source projections.
- The search/read projection is derived and rebuildable, not a canonical authority.
- Discovery Opportunity remains ephemeral unless a separate domain has a reason to persist a business record.
- Marketplace Requirement/Invitation/Proposal are durable Marketplace-owned business records.

**Recommendation:** Do not add a dedicated index just because Part 2 describes the target. First validate scale, latency, filtering, geography, freshness, pagination and operational cost against the current provider model. When justified, add a rebuildable projection behind existing provider contracts, with source revision, publication visibility and invalidation semantics. Do not add a second registry, ranking stack or authority.

### MKT-11E-12 — Current public Marketplace UI integration is incomplete as an end-to-end journey

**Status:** Main has product Listing search/cart/checkout; local Requirement drafts and public seller/supplier cards are proposed on stacked unmerged branches.

The proposed #465–#467 work provides valuable entry points:
- Search existing Listings.
- Describe unmet need.
- Save a private local draft.
- Discover seller organizations.
- Discover public Supplier Network profiles.

But it does not yet prove:
- A public buyer can submit a durable Requirement.
- Supplier candidates can be invited through a trusted Marketplace command.
- A supplier can authenticate/prove authorship and submit a durable Proposal.
- Clarification, comparison and revision can be completed.
- A selected Proposal can become a canonical Commerce Quote.
- The Quote can be accepted into an Order and followed through Payment/operational outcomes.
- The whole journey works in an Android browser with offline, timeout, retry, stale-data and identity continuity behavior.

**Disposition:** Keep the existing Marketplace experience as the public entry point; add progressive requirement-first capability without forcing Workspace. Build and verify the full journey as a functioning mobile preview before claiming completion.

## 5. Unified target model and journey

### 5.1 Authority chain

`Canonical source domains → governed public projections → Discovery Fabric → buyer decision → Marketplace Requirement/Invitation/Proposal → Commerce Quote → accepted Commerce Order → owning operational domains`

Each arrow is a typed, validated handoff. A downstream object must preserve references to the exact upstream source revisions that informed it.

### 5.2 Distinct aggregates

| Aggregate / projection | Owner | Lifecycle |
|---|---|---|
| Catalog Product/Service | Catalog | Canonical item lifecycle |
| Offering and immutable Offering version | Offering Composition | Draft, publish, supersede, suspend, retire |
| Marketplace Listing | Marketplace | Draft, submit, review, publish, withdraw, suspend, retire |
| Supplier profile/capability/qualification/capacity | Supplier Network | Source-owned lifecycle and evidence status |
| External offer snapshot | Marketplace adapter / external source | Immutable captured revisions, refresh, expiry, withdrawal |
| Discovery candidate/opportunity | Discovery Fabric | Derived per query/evaluation; non-persistent |
| Search/read projection | Discovery/search infrastructure | Rebuildable derived projection |
| Buyer Requirement | Marketplace | Local draft then durable submitted/open/paused/closed/cancelled lifecycle |
| Invitation | Marketplace | Draft/sent/delivered/viewed/accepted/declined/expired/withdrawn/closed |
| Supplier Proposal | Marketplace | Draft/submitted/clarification/superseded/withdrawn/expired/selected/closed |
| Clarification | Marketplace | Version-linked question/answer lifecycle |
| Quote and accepted commercial snapshot | Commerce | Seller-issued Quote and explicit acceptance |
| Order | Commerce | Canonical accepted transaction |
| Payment/Inventory/Booking/Fulfillment/Logistics | Respective domains | Independent execution and evidence |

### 5.3 End-to-end buyer journey

1. Buyer searches public Marketplace without a mandatory account.
2. Search returns typed results: product/service Listing, seller organization, public supplier profile/capability and other eligible result kinds.
3. Result cards show source, seller, commercial meaning, provenance, freshness and action eligibility.
4. If supply is absent or unsuitable, buyer opens the Requirement composer.
5. Buyer saves a local-only draft; UI clearly states that it has not been sent.
6. When trusted buyer ownership and policy gates are satisfied, buyer may submit a durable Requirement with explicit visibility.
7. Discovery Fabric identifies candidates using only providers allowed for the Requirement's visibility and buyer authority.
8. Buyer reviews match explanations, evidence and unknowns; no automatic invitation or supplier commitment.
9. Buyer chooses recipients and sends governed Invitations.
10. Connected sellers respond only under approved seller participation and Proposal-submit authority. Independent sellers may respond through a separately approved external inquiry path; manually recorded external replies remain unverified.
11. Proposals preserve exact Requirement revisions, supplier identity, authorship, evidence and commercial basis.
12. Buyer requests clarifications and compares comparable fields; unknown or stale evidence remains explicit.
13. Buyer selects an exact Proposal version for Quote preparation.
14. Authorized seller creates a canonical Commerce Quote through existing Pricing and Commerce authorities.
15. Buyer explicitly accepts the Quote; Commerce creates the canonical accepted commercial snapshot and Order.
16. Payment, Inventory, Booking, Fulfillment and Logistics proceed only through their owning authorities.
17. Buyer and seller experiences display progress from canonical source records and preserve unknown/pending/reconciliation states.

## 6. Public and private provider policy

The public Marketplace must use an explicit public provider set. The tenant-scoped Supplier Network provider must never be included in an anonymous request.

Recommended public provider policy:

| Provider | Public Marketplace | Authenticated Workspace |
|---|---|---|
| `commerce.marketplace` | Yes, subject to public Listing visibility | Yes, with contextual access policy |
| `commerce.organization` | Yes, only organizations with public Marketplace presence | Yes, subject to scope |
| `supplier-network.public` | Yes, only explicitly PUBLIC supplier/profile/record fields | Yes, as public projection where useful |
| `supplier-network` | No | Yes, with tenant session and explicit discovery permission |
| Future external-offer provider | Only if source and participant visibility permit | Only within granted integration scope |

Do not use the Discovery Fabric's default provider set for anonymous public browsing if that set includes the tenant-scoped provider. Continue to pass explicit provider IDs from public UI and validate provider selection server-side.

## 7. Reuse and leverage opportunities

### LVR-11E-01 — One Discovery Fabric, multiple purpose-built result experiences

Reuse provider registry, canonical market context, deterministic matching, explainable ranking and derived opportunities. Public Marketplace, Workspace sourcing and partner experiences can request different provider sets and render different journeys without creating new discovery engines.

### LVR-11E-02 — One public-safe Supplier Network projection

Reuse the exact PUBLIC visibility filter and field allowlist from the proposed `supplier-network.public` adapter. This enables independent supplier discovery without exposing tenant relationships or weakening private Supplier Network authorization.

### LVR-11E-03 — Requirement capture at the moment of unmet demand

Reuse the Marketplace surface and IndexedDB storage for local drafts. This captures demand while the buyer is already searching, including when Listings exist but do not satisfy exact specifications.

### LVR-11E-04 — One Marketplace Requirement lifecycle across categories

A single Marketplace Requirement aggregate can support product, service, capability and mixed intent through typed requirement lines and contextual attributes. It must not require every business model to use Agriculture commodity semantics or Procurement records.

### LVR-11E-05 — Specialized capability adapters

Phase 21's commodity/supply-gap logic can remain a specialized provider/adapter for Agriculture and other matching domains can be added only when justified. This expands coverage without turning Phase 21 into the generic requirement engine.

### LVR-11E-06 — One proposal-to-Quote handoff

Reuse the existing seller-side Commerce Quote authority and accepted Quote → Order conversion. A selected Proposal is a preflight input, not a Quote. Preserve the exact Proposal revision and commercial basis through Quote creation.

### LVR-11E-07 — One source evidence model across UI and AI-agent-ready engineering records

Each result, Requirement, Invitation, Proposal and handoff can be represented with stable IDs, source authority, revision, evidence, visibility, actor/authority and action eligibility. This supports later audit automation and agent-ready tasks without shipping an AI runtime to customers.

### LVR-11E-08 — A progressive search read model

Start with existing provider composition. If measured scale requires it, add a derived/rebuildable index behind the same provider contract. This avoids prematurely adopting a second search stack while preserving the 2033 architecture direction.

## 8. Required invariants and regression matrix

| Area | Required cases |
|---|---|
| Public provider selection | Anonymous public request includes only public providers; private tenant provider is rejected or requires tenant session and permission |
| Provider privacy | PUBLIC vs NETWORK/PRIVATE/CONFIDENTIAL profile and record; private contacts, evidence, relationship IDs and SKU never leak |
| Result typing | Product, seller, supplier, capability, sourcing opportunity and future result kinds remain distinguishable |
| Action eligibility | Catalog checkout, Offering configure/Quote, supplier inquiry, invitation and Procurement RFQ actions are not conflated |
| Discovery provenance | Source authority, entity reference, source revision/time and evidence quality are preserved |
| Availability | Declared capacity is not operational availability; stale/unknown evidence cannot satisfy hard constraints |
| Local Requirement draft | IndexedDB persistence, localStorage fallback, resume/edit/delete, size limits, offline reload, device-local disclaimer, no network writes |
| Durable Requirement | Buyer principal ownership, server-side visibility, privacy, revision, idempotency, concurrency, cancellation and abuse policy |
| Invitation | Buyer authority, selected recipient, visibility, delivery evidence, idempotency, withdrawal and expiry |
| Proposal | Connected seller actor/participation/permission, immutable revision, exact Requirement/Invitation scope, no cross-supplier leakage |
| Independent seller | External inquiry path, no fake tenant/user/customer/Catalog identity, buyer-recorded reply never mislabelled supplier-authored |
| Clarification/comparison | Proposal revision binding, comparable basis, unknowns/stale evidence, correction and withdrawal |
| Commerce handoff | Seller authority, customer relationship, Pricing evaluation, exact Proposal lineage, idempotency, explicit acceptance, immutable Quote/Order snapshot |
| Procurement separation | No automatic Procurement Demand/RFQ/Award/PO from Marketplace Requirement or Proposal |
| Operations | No Inventory/Booking/Payment/Fulfillment/Logistics mutation from discovery, invitation or Proposal selection |
| Mobile journey | Android viewport/touch, responsive UI, keyboard, accessibility, loading/empty/error states, offline drafts, stale responses, retry and recovery |
| End-to-end | Anonymous browse → local draft → durable Requirement when authorized → invite → Proposal → clarification → comparison → Quote → accepted Order |

## 9. Prioritized implementation-ready tasks

These tasks are recommendations, not implementation authorization.

### MKT-DISC-01 — Reconcile and integrate the public discovery branch stack

**Outcome:** One accepted public Marketplace provider/UI change based on current main.

**Work:** Reconcile PR #465 → #466 → #467 against current main `56ce6332571670af1a42bc9bf952aa28dac81014`. PR #465 and #464 are based on older `a50af24...`; #466 is stacked on #465; #467 is stacked on #466. Preserve the exact provider allowlist, stale-response handling, PUBLIC record filtering, field allowlist and local-only semantics.

**Acceptance:** Clean current-main ancestry; no duplicate UI handlers or providers; focused regression and HTTP authorization tests run on exact final head; public requests do not invoke tenant-only provider; all public supplier data is allowlisted.

**Non-goals:** No durable Requirement, invitation, Proposal, auth/OIDC or platform moderation implementation.

### MKT-DISC-02 — Finalize typed Discovery result and action contract

**Outcome:** A versioned, typed candidate/result contract that safely supports current and future result kinds.

**Work:** Specify result kind, source authority, source entity/revision, provenance, visibility, freshness, evidence quality, match explanation and supported actions/preconditions. Ensure actions are target-aware.

**Acceptance:** Tests prove no generic checkout/quote action leaks to suppliers, capabilities, external offers or derived opportunities; every action routes to the owning authority and revalidates at execution.

**Dependency:** MKT-DISC-01 and MKT-AUD-11D.

### MKT-DISC-03 — Preserve and complete the local-first Requirement entry

**Outcome:** A buyer can save and resume an unsent Requirement draft in the public Marketplace.

**Work:** Review PR #465's implementation and regression, reconcile on current main, then verify in a functioning Android browser preview. Keep no-results and results-present entry points.

**Acceptance:** Device-local state is resilient, clearly provisional, accessible, and never represented as submitted or shared.

**Dependency:** MKT-DISC-01.

### MKT-DISC-04 — Reconcile Requirement lifecycle contracts and policy decisions

**Outcome:** One canonical Marketplace Requirement/Invitation/Proposal/Clarification contract without duplicate documents or contradictory state semantics.

**Work:** Reconcile #464, #488, #489 and #490; confirm which document is the canonical current contract and link the others as evidence/decision history. Resolve material amendments, deadlines, retention, attachments, moderation, contact disclosure, mixed requirements and independent-seller response rules.

**Acceptance:** One agreed lifecycle/state model, visibility matrix, source/actor authority matrix, privacy policy, error/recovery contract and versioned handoff to Commerce. Recommendations are explicitly accepted or rejected by the appropriate authority; no silent policy activation.

**Dependency:** MKT-DISC-02 and separate policy approval.

### MKT-DISC-05 — Close the buyer-ownership and seller-authorship authority gates

**Outcome:** Trusted buyer Requirement submission and connected-seller Proposal authorship become implementable without identity shortcuts.

**Work:** Respect the paused authentication/OIDC boundary. Reconcile PR #491 policy proposal, PR #492 atomicity change and the current role assignment behavior. Do not widen Marketplace order roles or use client-supplied actor IDs.

**Acceptance:** Server-derived actor and represented-party authority, scope, purpose, delegation, revocation and audit are explicitly governed and adversarially tested. Independent seller proof-of-control remains separately designed.

**Dependency:** Explicit policy and identity/platform authority authorization. Until then, durable Requirement and Proposal commands remain gated.

### MKT-DISC-06 — Integrate discovery candidates with Marketplace Requirements

**Outcome:** A durable Requirement can invoke public-safe Discovery with its visibility and context applied.

**Work:** Reuse Discovery Fabric; map typed Requirement intent into normalized market context; select public/private provider sets; preserve match factors, exclusions, evidence freshness and candidate references; let the buyer choose invitations.

**Acceptance:** No hidden supplier is revealed; no automatic invitation; no source evidence becomes a commitment; no persistent Opportunity is created merely by a search. Requirement and candidate snapshots remain traceable.

**Dependency:** MKT-DISC-02, MKT-DISC-04 and MKT-DISC-05 for durable/private requests.

### MKT-DISC-07 — Implement Invitation and Proposal runtime only after authority gates

**Outcome:** Buyer-controlled Invitations and supplier-authored immutable Proposals.

**Work:** Use the #488 lifecycle; connected sellers require approved participation and purpose-specific Proposal permission; external sellers use a separately approved channel/proof path. Preserve delivery evidence, revisions, expiry, clarification and confidentiality.

**Acceptance:** Idempotent, auditable state transitions; no false delivery/view claims; no cross-supplier disclosure; buyer-recorded external replies never become verified Proposals.

**Dependency:** MKT-DISC-04 and MKT-DISC-05.

### MKT-DISC-08 — Complete Proposal comparison and canonical Commerce Quote handoff

**Outcome:** Explicit buyer selection of an exact Proposal version leads to authorized seller-side Quote preparation.

**Work:** Reuse shared Pricing and canonical Commerce Quote/Order; map customer relationship and commercial basis; preserve Proposal and Requirement revision references; do not route Marketplace sourcing into Procurement Award/PO.

**Acceptance:** No client-trusted total, automatic acceptance or Order creation; immutable accepted commercial snapshot; retries and unknown outcomes recover safely.

**Dependency:** MKT-DISC-07.

### MKT-DISC-09 — Decide whether/when a persistent search read model is justified

**Outcome:** Evidence-based decision on live provider composition versus a derived search index.

**Work:** Measure query latency, candidate volume, filter complexity, geography, freshness, provider failure, pagination, rebuild and operational cost. If required, define a rebuildable read projection behind existing provider contracts.

**Acceptance:** Decision supported by measured thresholds and recovery design. No new search/index authority or duplicated ranking stack.

**Dependency:** MKT-DISC-01 and real scale/performance evidence.

### MKT-DISC-10 — Deliver complete Android-accessible end-to-end preview

**Outcome:** Working public buyer and seller sourcing experience with isolated test data.

**Work:** Exercise browse, seller/supplier discovery, local draft, authorized Requirement, invitation, Proposal, clarification, comparison, Quote, accepted Order and canonical downstream status. Include disconnected, stale, timeout, retry, revoked authority and partial outcome paths.

**Acceptance:** Source-connected, responsive, accessible preview; actual journey evidence; accurate distinction between local, server-accepted, pending, unknown and completed states.

**Dependency:** MKT-DISC-01 through MKT-DISC-08 as each gated capability becomes available.

## 10. Readiness assessment

| Gate | Result | Reason |
|---|---|---|
| Discovery Fabric foundation | **Passed as source-inspected current-main capability** | Phase 19 provider/matching/ranking/opportunity source and exit artifacts exist. This audit did not rerun tests. |
| Public seller discovery | **Proposed / not on main** | PR #466 adds public organization cards; PR #467 adds public-safe Supplier Network projection. |
| Local Requirement capture | **Proposed / not on main** | PR #465 adds device-local draft capture; no server submission. |
| Durable Marketplace Requirement | **Not ready** | Buyer ownership, policy and server-side lifecycle gates remain. |
| Connected seller Proposal | **Not ready** | Purpose-specific permission and delegation policy not approved/implemented. |
| Independent seller Proposal | **Not ready** | External proof-of-control and authored-response authority remain unresolved. |
| Commerce Quote handoff | **Contracted, not end-to-end verified here** | Existing Quote authority is reusable; complete Marketplace Proposal preflight is not verified by this audit. |
| Dedicated search/read index | **Defer pending evidence** | Current live Discovery Fabric exists; no measured need for another persistent projection established. |
| Android end-to-end preview | **Not verified** | No phone-accessible full-stack journey was exercised. |
| Implementation readiness (Gate C) | **Not passed** | Current-main integration/rebase, policy and actor authority, complete action contract and end-to-end proof remain outstanding. |

## 11. Explicit non-goals and stop conditions

Do not:
- Create a second search, ranking, matching, sourcing, Supplier Network, Procurement RFQ, Proposal, Quote or Order engine.
- Treat Discovery Opportunity as a durable Requirement or business commitment.
- Treat a local draft as a submitted Requirement.
- Include tenant-scoped `supplier-network` in anonymous public discovery.
- Expose NETWORK/PRIVATE/CONFIDENTIAL supplier records through a public profile.
- Treat declared capacity, qualification, public profile or Listing publication as operational availability or commitment.
- Reuse Agriculture/Procurement-specific Phase 21 models as the universal Marketplace Requirement model.
- Add AI/agent runtime to R1/R2; the existing injected AI intent boundary does not require activation.
- Resume OIDC/provider/session implementation or invent buyer/seller authority shortcuts.
- Merge stacked PRs without exact current-main rebase, dependency order, source review and exact-head checks.
- Add a persistent search index without measured scale/freshness need.
- Claim the complete Marketplace buyer journey or Android preview works without end-to-end evidence.

Stop implementation when participant authority, Requirement visibility, public data allowlists, seller authorship, policy, Quote mapping or migration/branch ancestry remains unresolved.

## 12. Final disposition

| Capability | Disposition |
|---|---|
| Phase 19 Discovery Fabric | KEEP and REUSE |
| Phase 21 sourcing/supply-gap modules | KEEP as specialized, derived capability; ADAPT through explicit domain adapter where relevant |
| Public Marketplace Listing search | KEEP; evolve through governed Listing projection from MKT-AUD-11D |
| Public seller organization discovery | REUSE PR #466 proposal after branch reconciliation and validation |
| Public Supplier Network discovery | REUSE PR #467 public-safe provider; preserve tenant-scoped provider separately |
| Local Requirement drafts | REUSE PR #465 proposal and existing IndexedDB abstraction |
| Marketplace Requirement lifecycle | REUSE #464/#488 contracts after policy reconciliation |
| Invitations/Proposals/Clarifications | BUILD only after buyer/seller authority and policy gates |
| Commerce Quote handoff | REUSE canonical Commerce and Pricing |
| Search index | DEFER until measured need |
| AI intent translation | KEEP as optional injected boundary; no R1/R2 runtime dependency |
| Mobile end-to-end preview | BUILD and verify progressively |

**Governing conclusion:** Sellify should let a buyer begin with a need, not only with an existing Listing. Discovery helps the buyer find possible supply; a Requirement records the buyer's actual intent; Invitations and Proposals coordinate the network; Commerce owns accepted commercial terms. One connected architecture can support products, services, capabilities, sourcing, rentals, subscriptions and future propositions without duplicating the authorities that make them real.

---

## Appendix A — Exact branch ancestry observed

| PR | Base branch | Base SHA | Head branch | Head SHA |
|---|---|---|---|---|
| #464 | `main` | `a50af24f057047a0fdc3a9e5e507fd708d39b7da` | `architecture/marketplace-buyer-requirement-contract` | `0157394efa6c79d7edf118be947abfe849204549` |
| #465 | `main` | `a50af24f057047a0fdc3a9e5e507fd708d39b7da` | `marketplace/local-requirement-drafts` | `f8e89aa526fedb1b8db53813e4dadd57a104e826` |
| #466 | `marketplace/local-requirement-drafts` | `f8e89aa526fedb1b8db53813e4dadd57a104e826` | `marketplace/unified-public-seller-discovery` | `23397d1e369a2581467cbdfe0227d6ed4172f013` |
| #467 | `marketplace/unified-public-seller-discovery` | `23397d1e369a2581467cbdfe0227d6ed4172f013` | `marketplace/public-supplier-discovery` | `d39600b8b014a167810be80e84fe62e8a5d2ea07` |
| #488 | `architecture/marketplace-proposal-submit-authorization` | `58cbb31a49ff92a9585b23e79795cb6a6113e7e6` | `architecture/marketplace-requirement-proposal-lifecycle` | `436cd1fc047f22b84c7c4be8fe44f1eb0f42a5f3` |
| #489 | `architecture/marketplace-requirement-proposal-lifecycle` | `436cd1fc047f22b84c7c4be8fe44f1eb0f42a5f3` | `architecture/marketplace-lifecycle-implementation-readiness` | `d08c7cbc28c8f47db0c13650201dd6a2d309c1bf` |
| #490 | `architecture/marketplace-lifecycle-implementation-readiness` | `d08c7cbc28c8f47db0c13650201dd6a2d309c1bf` | `architecture/marketplace-lifecycle-policy-decision-register` | `f5a18f3636d985158a1991997dfa19ce57eee27b` |
| #491 | `main` | `56ce6332571670af1a42bc9bf952aa28dac81014` | `architecture/marketplace-proposal-authority-acceptance` | `687ac2e80180832f8b09ba4058c8331c5c44f5f7` |
| #492 | `main` | `56ce6332571670af1a42bc9bf952aa28dac81014` | `fix/contextual-role-audit-atomicity` | `dd039b715e912032ef5530fd3e2d594b4fa8cff0` |
| #493 | `main` | `56ce6332571670af1a42bc9bf952aa28dac81014` | `docs/marketplace-listing-projection-current-vs-target` | `eacc7894543b912f7737a7c84952f11a37738c13` |
| #494 | `main` | `56ce6332571670af1a42bc9bf952aa28dac81014` | `docs/marketplace-target-offering-audit-20261228` | `a4ecf0e2a4d43027a73203a5d2f3534cf8a4ad30` |

The PRs above were open/draft at the time of this audit. The older `a50af24...` base must be reconciled against current main before integration. PR branch ancestry is evidence, not proof of merge readiness.

## Appendix B — Audit change classification

Documentation only. No application code, database schema, migration, permission, authentication, provider, workflow, test, deployment or production behavior was changed by this audit.


---

## Appendix C — MKT-DISC-01 exact branch reconciliation follow-up (2026-12-28)

**Verification status:** GitHub metadata, exact branch ancestry, PR patches, changed-file lists, branch source and recorded Actions run results inspected. No branch was rebased, retargeted, edited or merged as part of this follow-up. No local browser or Android preview was executed.

### C.1 Exact current-main comparison

Current `main` was re-read at `56ce6332571670af1a42bc9bf952aa28dac81014`.

The three PR branches share base `a50af24f057047a0fdc3a9e5e507fd708d39b7da`. Comparing that base to current main returns exactly three commits ahead and one changed file:

- `docs/architecture/MARKETPLACE_PROPOSAL_AUTHORITY_ENFORCEMENT_DESIGN.md` — 119 additions, no deletions.
- No application, backend, schema, migration, authorization or test source changed between the shared base and current main.

Therefore the three-commit divergence is documentation-only, not a source-code conflict demonstrated by the comparison. GitHub currently reports each PR as open, draft, unmerged and `mergeable: true`. This is not an independent approval or proof of behavioral readiness.

### C.2 Confirmed linear stack

| PR | Base branch / SHA | Head branch / SHA | Commits in PR |
|---|---|---|---:|
| #465 | `main` / `a50af24f057047a0fdc3a9e5e507fd708d39b7da` | `marketplace/local-requirement-drafts` / `f8e89aa526fedb1b8db53813e4dadd57a104e826` | 8 |
| #466 | `marketplace/local-requirement-drafts` / `f8e89aa526fedb1b8db53813e4dadd57a104e826` | `marketplace/unified-public-seller-discovery` / `23397d1e369a2581467cbdfe0227d6ed4172f013` | 13 |
| #467 | `marketplace/unified-public-seller-discovery` / `23397d1e369a2581467cbdfe0227d6ed4172f013` | `marketplace/public-supplier-discovery` / `d39600b8b014a167810be80e84fe62e8a5d2ea07` | 12 |

The stack is incremental and ordered #465 → #466 → #467. Comparing each head to current main reports 8, 21 and 33 commits respectively because each later branch includes its predecessor(s). Do not treat those cumulative counts as independent work.

### C.3 Recorded exact-head Actions results

The Actions runs associated with each exact head SHA were retrieved. All returned runs were completed with conclusion `success`.

- #465: Marketplace Local Requirement Drafts, Supplier Network discovery HTTP authorization regression, Marketplace Cart Currency Integrity, Repository Security Checks, Sellify CI and Perplexity audit inventory.
- #466: Marketplace Public Seller Discovery, Marketplace Local Requirement Drafts, Supplier Network discovery HTTP authorization regression, Marketplace Cart Currency Integrity, Sellify CI and Perplexity audit inventory.
- #467: Marketplace Public Supplier Discovery, Marketplace Public Seller Discovery, Marketplace Local Requirement Drafts, Supplier Network discovery HTTP authorization regression, Supplier Network activation authorization, Supplier Network capacity evidence lifecycle, Supplier Network performance visibility, Supplier Network trust qualification visibility, Marketplace Cart Currency Integrity, B2B Pricing Regression, Sellify CI and Perplexity audit inventory.

These are recorded CI results for the PR heads, not a fresh rerun by this audit on a post-integration main head. CodeRabbit comments on all three PRs state that draft PRs were not automatically reviewed; no substantive CodeRabbit review was observed in the fetched PR comments.

### C.4 Source-level findings and required corrections

**MKT-DISC-01-F1 — #465 is correctly local-only, but its regression is not a browser persistence test.**

The implementation uses the existing `loadJSONAsync` / `saveJSONAsync` abstraction, IndexedDB with the existing localStorage fallback, a 50-draft cap, edit/resume/delete, and no network submission. The UI explicitly says the draft is local to the browser and is not sent to Sellify or a supplier.

The focused regression exercises the normalizer and source-level assertions. It does not instantiate the browser UI or verify IndexedDB save → reload → resume → edit → delete behavior. Add a browser-level test or an equivalent deterministic storage/DOM harness before describing the complete local draft journey as verified. The `neededBy` normalizer checks the YYYY-MM-DD shape, not calendar validity; browser date input validation helps normal use, but imported/tampered local data should be normalized defensively.

**MKT-DISC-01-F2 — #466 adds discovery cards, not seller detail or contact journeys.**

The UI explicitly selects `commerce.marketplace,commerce.organization`, debounces search, invalidates stale in-flight responses, renders seller organization cards and deliberately does not claim a click-through route. Keep that limitation explicit. A card is a discovery result, not a verified seller detail page, contact channel, invitation or transaction action.

**MKT-DISC-01-F3 — #467 preserves the public/private provider boundary.**

The new `supplier-network.public` provider is separate from tenant-scoped `supplier-network`. The store query requires an ACTIVE supplier participant, `discoverable=1`, PUBLISHED profile and exact `PUBLIC` profile visibility; each nested Catalog, capability, service-area, capacity, commercial-term and qualification record is separately visibility-filtered. The provider emits no actions, marks capacity as declared/unknown, and sets operational availability to UNASSESSED and commitment to false. The branch tests PUBLIC versus NETWORK visibility, non-discoverable suppliers, nested record visibility, read-only behavior and continued tenant-scoped authorization.

Do not collapse these two providers or make the tenant provider anonymous.

**MKT-DISC-01-F4 — public provider filter declaration exceeds the implemented filter behavior.**

The public provider advertises `unit`, `availabilityFrom` and `availabilityTo` filters. The inspected `discoverSupplierNetworkWithVisibility(..., { publicOnly: true })` implementation applies product/capability/geography, minimum quantity, currency, wholesale/bulk and qualification filters, but does not apply the requested unit or availability date window. The tenant discovery audit payload records unit/date fields, but the public path does not execute those predicates. Either implement and test these filters before advertising them, or remove them from the public provider's supported-filter contract until implemented. Do not silently accept a filter that has no effect.

**Follow-up verification (2026-12-28; PR #467 branch only):** the advertised filters are now implemented in `backend/lib/store-sqlite.js` (commit `7aa5d61cbaeefde8417e11574f79355452bffb90`). `unit` matching is case-insensitive; `availabilityFrom`/`availabilityTo` require the declared capacity period to cover the requested window, not merely overlap it. The existing public supplier regression was extended with positive/negative unit cases, covered/uncovered date-window cases, and invalid-window rejection (commit `cc6d626c1edbc7071d23637563ca844e795064d0`). GitHub Actions run `52356319021` completed successfully; its job log confirms Node.js 24.24.0 and `Marketplace public Supplier Network discovery regression: PASS`. This closes F4 on the PR branch only; it is not merged or released. The full Sellify CI run `52356319030` was still in progress at this update.

**MKT-DISC-01-F5 — publication timestamp transport (resolved on PR #467 branch; not merged).**

**Resolved on PR #467 branch (not merged):** the store projection carries the selected `p.published_at` as `profile.publishedAt`; the provider emits it as `evidence[].publishedAt`, not `observedAt`. Exact-head public Supplier Network regression `52359183390` and anonymous HTTP regression `52359183395` passed; full Sellify CI `52359183324` passed all five jobs. This proves publication timestamp transport only. Observation time and evidence freshness remain UNKNOWN.

**Follow-up implementation (2026-12-28; PR #467 branch only):** `discoverSupplierNetworkWithVisibility` now carries the already-selected `p.published_at` into the public profile projection as `profile.publishedAt` (commit `8b97b841efeb6a188b11c38eb673f08308b2d2a4`). The public provider now emits that value as `evidence[].publishedAt`, not `observedAt` (commit `9f5a774c230bdb668ad04831275872a85b87a008`). Regression assertions verify the field is present and that publication time is not mislabeled as evidence observation time. Exact-head public Supplier Network regression run `52359183390` passed on Node.js 24, including the publication-time semantic assertions; anonymous HTTP regression run `52359183395` passed. Full Sellify CI run `52359183324` completed successfully; all five jobs passed, including baseline (24), logistics exit certification, logistics L18, phase 13.10.24 and Phase 21 capacity evidence. This confirms CI for this exact PR #467 head, not release or business validation. This establishes publication-time transport only, not evidence observation time or freshness.

**MKT-DISC-01-F6 — anonymous public supplier identifier exposure (resolved on PR #467 branch; not merged).**

**Resolved for the anonymous supplier projection on PR #467 branch (not merged):** candidates omit `sourceEntityId`, `organizationId`, `organization.id`, `catalog[].productId` and `capacitySignals[].subjectId`. A server-side-only `discoveryIdentity` supports opportunity derivation and is stripped before candidate serialization; derived public opportunities contain no internal source/organization IDs. No replacement registry was introduced. Exact-head public Supplier Network regression `52359183390`, anonymous HTTP regression `52359183395` and full Sellify CI `52359183324` passed. Other public Marketplace result kinds and the tenant-scoped Supplier Network contract were not changed by this remediation.

**Follow-up implementation (2026-12-28; PR #467 branch only):** the anonymous supplier candidate now omits all five reviewed internal identifier paths: `sourceEntityId`, `organizationId`, `organization.id`, `catalog[].productId` and `capacitySignals[].subjectId`. Internal organization identity is retained only in a private normalization field during server-side matching and is removed before candidate serialization. The derived opportunity retains a deterministic opaque opportunity ID but emits null source/organization ID fields; no internal ID or replacement registry is exposed. The dependent #468 regression now locates the supplier by its public display name rather than organization ID. Candidate/opportunity and anonymous HTTP regressions were extended. Exact-head public Supplier Network regression run `52359183390` and anonymous HTTP regression run `52359183395` both passed on Node.js 24. Full Sellify CI run `52359183324` completed successfully; all five jobs passed, including baseline (24), logistics exit certification, logistics L18, phase 13.10.24 and Phase 21 capacity evidence. This confirms CI for this exact PR #467 head, not release or business validation. This closes the identified identifier leak on the branch only, not in `main`.

**MKT-DISC-01-F7 — supplier candidate scan has a bounded completeness ceiling.**

The public store query reads at most 500 supplier participants ordered by organization name before matching and ranking, then returns up to the requested result limit. Above that population, eligible suppliers beyond the first 500 are not considered. This is a real completeness boundary for broad discovery, not proof that a persistent index is already required. Document/measure the limit, add pagination or a bounded candidate-selection strategy when justified, and include it in MKT-DISC-09 performance/freshness evaluation.

### C.5 Recommended integration sequence

Do not merge the cumulative #467 branch as if it were a single isolated change while leaving the two predecessor PRs unresolved. The least ambiguous sequence is:

1. Review and strengthen #465's browser-level local draft persistence/recovery coverage.
2. Integrate #465 into main.
3. Retarget #466 to main after #465 is integrated; verify its diff contains only its incremental seller-discovery changes, then run exact-head checks.
4. Integrate #466.
5. Retarget #467 to main after #466 is integrated; verify its diff contains only its incremental public Supplier Network changes.
6. Resolve F4–F6, retain F7 as a documented bounded-scale constraint or implement an explicit pagination/candidate-selection solution, then run focused provider, HTTP authorization, privacy, full CI and Android preview validation.
7. Only then consider #467 for integration.

Because the branches are stacked, preserve the ancestry deliberately. If using merge commits, merge each predecessor in order and retarget the next PR to main after the merge. If using squash/rebase, rebase the remaining stack so predecessor changes are not reintroduced as duplicate PR diffs. Never merge all three by guessing from GitHub's `mergeable` flag.

**Follow-up stack and browser-test verification (2026-12-28):** PR #468 was restacked onto PR #467 head `0e7541b4270b3d8939f975ada49f1793d38520c7`. The latest compare confirms 10 incremental commits ahead / 0 behind and eight changed paths (six consumer files, browser regression, dedicated workflow). Existing focused matching run `52359263976`, HTTP run `52359263968` and full Sellify CI `52359263911` passed on the earlier six-commit head. The first mobile-viewport browser workflow `52360584534` failed because the guest-mode Settings modal intercepted the test's click on the requirement composer; the failure occurred in test navigation before persistence assertions. Follow-up test commits `0702e4f9e6239db83b2d1893a43c7dc1276c78fb` and `fa1dc5ff03b0172f7df2161fe8a9bcc68938206a` explicitly close the Settings dialog before interacting. No exact-head rerun is currently available for those fixes, so browser persistence remains unverified. The test uses Playwright Chromium at 390×844; it is not physical Android certification. Latest full CI `52360584319` and HTTP regression `52360584272` were pending at the last check.

### C.6 Revised task disposition

| Task | Updated disposition |
|---|---|
| MKT-DISC-01 | **Source reconciliation complete; integration not authorized/performed.** Linear stack confirmed; exact-main delta is documentation-only; sequential integration required. |
| MKT-DISC-03 | **Browser regression added; not yet passing.** First run `52360584534` failed at navigation because the Settings modal intercepted the click. Follow-up test fixes committed; exact-head rerun still needed. Physical Android certification remains unverified. |
| MKT-DISC-02 | **Still required.** Add source revision/freshness/provenance and action preconditions to typed result contract; include public supplier publication evidence. |
| MKT-DISC-09 | **Add explicit 500-candidate completeness ceiling** to search-scale and pagination evaluation. |
| MKT-DISC-10 | **Not yet accepted.** Mobile-viewport Playwright journey is added but its first run failed before persistence assertions; rerun after fixture correction and physical Android preview are still required. Full buyer-to-supplier commercial lifecycle remains unverified. |

**Follow-up classification:** Documentation-only audit update. No runtime source, schema, migration, permission, authentication, workflow, test, deployment or production behavior was changed by this follow-up.


---

## Appendix D — MKT-DISC-02 typed Discovery result and action contract audit (2026-12-28)

**Baseline:** current main `56ce6332571670af1a42bc9bf952aa28dac81014`.  
**Source files inspected:** `backend/lib/discovery/provider-registry.js`, `market-context.js`, `unified-discovery.js`, `matching-contract.js`, `explainable-ranking.js`, `opportunity-model.js`, `marketplace-product-provider.js`, `marketplace-organization-provider.js`, `supplier-network-provider.js`, and the `handleUnifiedDiscovery` / Marketplace checkout handlers in `backend/server.js`.  
**Scope:** source inspection and GitHub code-search for consumers; no local execution, test rerun, browser preview, schema or runtime change.

### D.1 Current contract inventory

Current main already has useful versioned subcontracts:

- Provider registry: provider ID/version, entity types, capabilities, filter names and required functions.
- Market context: normalized search, category, product/capability, geography, currency, quantity, commercial mode, availability window and limit.
- Matching: hard eligibility constraints before soft deterministic score.
- Ranking: rank, match score, factors, hard-constraint explanation and explicit distinction between match score and trust score.
- Opportunity: deterministic, derived, non-persistent candidate/match/evidence/action projection.
- Unified response: `discoveryVersion: '1.0'`, deterministic/AI/persistence flags, context, provider summary, counts, candidate list, opportunity list and no-action-execution declaration.

These are good foundations. MKT-DISC-02 should compose and strengthen them, not replace the Discovery Fabric or create a second registry.

### D.2 Confirmed gaps in the unified result

**MKT-DISC-02-F1 — Result typing is not yet a versioned discriminated result contract.**

Providers declare `entityTypes`, and current candidates carry `entityType`, but the unified response does not publish a versioned supported-result schema or validate a provider's normalized candidate against its declared entity type. Current kinds include `marketplace_product`, `seller_organization` and `supplier`; future Offering, external-offer and capability results need explicit types rather than an unbounded generic candidate object.

**MKT-DISC-02-F2 — Source identity is present, but source revision is absent.**

Candidates expose `source`, `sourceAuthority` and `sourceEntityId`; provider summaries expose provider ID/version. The inspected providers do not attach a canonical source-record revision/version to candidates. No `sourceRevision` field was found in the current discovery code search. A provider version is not a source-record revision: it identifies adapter behavior, not the freshness of the underlying Catalog, Organization, Listing or Supplier Network record.

**MKT-DISC-02-F3 — Evidence timestamps are incomplete or null.**

The Marketplace product and organization providers emit evidence with `observedAt: null`; the tenant Supplier Network provider also emits a null discovery observation timestamp. The public Supplier Network branch has a publication timestamp projection defect separately recorded in Appendix C. The response has an evaluation time in normalized context, but does not make source-observation time, source revision, evidence validity and evaluation time distinct fields.

**MKT-DISC-02-F4 — Freshness and confidence are not explicit result-level dimensions.**

Availability and some evidence fields may be present, but there is no common freshness state such as FRESH, STALE or UNKNOWN with an evidence-based assessment time and validity window. Missing timestamps must remain UNKNOWN, not be converted into FRESH. Match score, evidence quality, trust and operational availability must remain separate concepts.

**MKT-DISC-02-F5 — Visibility is implicit in provider behavior rather than explicit in the normalized result envelope.**

Public/private provider selection and provider-level filtering are important safeguards, but the unified result does not expose a normalized visibility classification/audience scope for each result. The UI should not infer that an entity is public merely because it arrived through a particular screen. The public-safe Supplier Network adapter remains separate from tenant-scoped Supplier Network discovery.

**MKT-DISC-02-F6 — Action objects are route hints, not a complete safe action contract.**

The current opportunity model normalizes an action to `action`, `method`, `path`, `sourceAuthority`, `sourceEntityId` and optional `requires`. It only checks that a path begins with `/`; it does not define an action type, version, supported channel, server permission, actor/represented-party context, precondition evaluation, idempotency contract, stale-revision behavior or owning-domain response semantics. The discovery layer correctly does not execute actions, but consumers cannot safely infer that a route hint is an executable command.

Two concrete mismatches illustrate the problem:

- The Marketplace product provider advertises `POST /api/marketplace/checkout` with `requires: { sellerId, productId }`. The inspected checkout handler consumes an `items` collection, buyer/context fields and an idempotency key; the action contract does not define how its `requires` object becomes a valid request. A result card must not call this command directly based on the route hint.
- The organization provider advertises a `view` action pointing to `GET /api/marketplace/search`, which is a search endpoint, not a seller-specific detail resource. It does not establish a canonical seller detail journey.

GitHub code search found no product/UI consumer of `opportunity.actions` or `candidate.actions` beyond the discovery model, server response composition and regression references inspected. This reduces evidence of current exposure but does not make the contract safe for future clients.

The path check also accepts any string beginning with `/`, including a network-path reference beginning `//`; no current consumer was found, so this is recorded as a contract-hardening defect, not a demonstrated exploit. Do not let future UI clients execute arbitrary provider-supplied method/path pairs.

### D.3 Proposed target contract — additive and authority-preserving

Adopt a versioned result envelope and a discriminated result payload. Keep existing subcontracts for context, matching, ranking and opportunities. The new envelope should include:

| Envelope area | Required meaning |
|---|---|
| `contractVersion` | Version of the normalized result/action contract, independent of provider version. |
| `evaluatedAt` | Server evaluation instant; never substitute for source observation. |
| `provider` | Provider ID and adapter version, plus bounded provider status/count metadata. |
| `resultId` | Opaque stable presentation key; not a canonical business identity and not a raw database ID. |
| `kind` | Explicit discriminant, validated against provider registration. |
| `source` | Owning authority, provider, source entity type, safe entity reference and source revision when the authority supplies one. |
| `visibility` | Explicit PUBLIC / NETWORK / TENANT / PRIVATE / CONFIDENTIAL classification and permitted audience/scope where applicable. |
| `freshness` | FRESH / STALE / UNKNOWN with observedAt, validUntil and assessedAt; UNKNOWN when evidence is missing or cannot be trusted. |
| `evidence` | Typed evidence references with issuer/authority, status/quality, observed time, validity and provenance; no private evidence payload by default. |
| `match` | Existing deterministic rank, score, factors and hard-constraint explanation; keep trust and evidence quality separate. |
| `data` | Kind-specific validated payload, not an unbounded bag of optional fields. |
| `affordances` | Typed possible next steps with owner and preconditions; not executable instructions. |

Initial result kinds should map current source types without pretending future types are already implemented:

- `MARKETPLACE_PRODUCT` — current `marketplace_product`.
- `SELLER_ORGANIZATION` — current `seller_organization`.
- `SUPPLIER_PROFILE` — current `supplier`, with separate public and tenant-scoped provider visibility.
- `CAPABILITY`, `OFFERING`, `EXTERNAL_OFFER` — future provider types only when their owning source contracts exist.
- `DISCOVERY_OPPORTUNITY` — remains a derived projection, not a canonical source entity or persisted business record.

For each kind, define only the fields that its owning authority can support. A product listing may carry its canonical product/listing references and commercial presentation; a supplier profile may carry public capability summaries and declared evidence; neither should inherit fields or actions from the other.

### D.4 Action/affordance safety model

Evolve legacy `actions` into typed `affordances` through an additive compatibility path. An affordance should declare:

- stable action ID and semantic kind: `NAVIGATE`, `PREPARE_LOCAL`, `REQUEST_AUTHORIZED_COMMAND`, or `CONTACT_EXTERNAL`;
- owning authority and target entity reference/revision;
- eligible experience/channel(s);
- required participant/represented-party context and permission identifier where known;
- explicit preconditions and whether they are satisfied, unsatisfied or unknown at discovery time;
- stale-target behavior and mandatory server-side revalidation;
- idempotency/duplicate-submission behavior for commands;
- a safe navigation reference for navigation only, not an arbitrary method/path command.

Rules:

1. Discovery may describe possible next steps; it never authorizes or executes them.
2. A UI may hide or disable an affordance based on context, but only the owning server authority authorizes the command.
3. Every command re-reads current source state, participation, scope, permission, revision, availability and policy at execution.
4. Unknown preconditions remain UNKNOWN; the client must not turn them into satisfied.
5. Local preparation is not submission; queued is not server-accepted; a response timeout is an unknown outcome until reconciled.
6. Never expose raw internal database IDs, private contact references, private evidence identifiers or unrestricted provider URLs in public results.
7. Do not let clients interpret arbitrary provider-supplied HTTP methods and paths as executable commands. If a navigation URI is provided, enforce same-origin/approved-route policy and reject protocol-relative paths, absolute external URLs, control characters and unsafe methods.
8. Keep external provider actions behind a named adapter contract and explicit participant delegation; a partner API key alone is not business authority.

### D.5 Compatibility and migration approach

Do not break existing consumers or create a new search API solely to improve typing.

1. Add a versioned normalized-result validator and provider contract tests alongside the current provider registry.
2. Map current provider outputs into the new typed envelope at the Discovery composition boundary.
3. Preserve existing `discoveryVersion: '1.0'` behavior during a documented compatibility period; expose the new result contract version separately.
4. Keep legacy `candidates` and `opportunities` only while known consumers migrate; no current UI consumer of action arrays was found in the inspected code search.
5. Do not invent source revisions or timestamps. Providers return UNKNOWN/null until the owning source exposes real revision/time evidence.
6. Do not add a persistent Discovery entity, database table, global action registry, generic workflow engine or new canonical authority as part of this task.

### D.6 Required regression matrix

- Provider output with missing/unknown/invalid kind is rejected or quarantined; it must not silently become a generic candidate.
- Every candidate kind matches its provider's declared entity types and schema version.
- Source authority/provider/entity reference/revision remain distinguishable.
- Missing source revision or observedAt yields UNKNOWN freshness.
- Stale, expired, future-dated, conflicting and unknown evidence cannot satisfy hard availability constraints.
- Match score, trust, evidence quality, declared capacity and operational availability remain separate.
- Public, network, tenant, private and confidential visibility is enforced both at provider projection and response serialization.
- Internal database IDs and private evidence/contact identifiers do not leak through result, evidence, match explanation or affordance fields.
- Navigation affordances cannot become external/protocol-relative redirects.
- Command affordances cannot be executed from a discovery response alone; server-side authority, scope, current revision, policy, idempotency and preconditions are revalidated.
- Product checkout affordance maps to a valid typed command input and current checkout contract before it is exposed as an actionable command.
- Organization view affordance targets a real seller detail resource or is removed until one exists.
- Public supplier results expose no command affordance unless a separately authorized external contact/response contract is approved.
- Contract version compatibility is tested across public Marketplace, Seller Center, Business Workspace and partner API clients.
- Failure, timeout, stale response, provider outage and partial federation preserve per-provider status without converting missing data into a negative business fact.

### D.7 Revised task readiness

| Task | Status after source inspection |
|---|---|
| MKT-DISC-02 typed result/action contract | **Architecture gap confirmed; contract proposal now specified.** Requires a focused design/review before implementation. |
| MKT-DISC-01 stack integration | **Still not integrated.** All #465–#467 remain open/draft and their branch ancestry remains stacked. |
| MKT-DISC-03 local draft browser verification | **Not verified.** Existing source and recorded CI do not prove IndexedDB browser recovery or Android journey. |
| MKT-DISC-09 search read-model evaluation | **Defer.** Candidate cap and freshness limitations are known; no measured evidence yet justifies a persistent index. |
| MKT-DISC-10 end-to-end Android preview | **Not verified.** |

**Gate decision:** Gate A for typed result/action design is sufficiently evidenced to proceed to a bounded contract review. Gate B and Gate C are not passed. No implementation, schema, migration, route, permission, merge, rebase, deployment or production activation is authorized by this audit.

**Follow-on task:** MKT-DISC-02A — review and approve the typed result envelope, initial result discriminants, source/freshness semantics and affordance safety rules; reconcile compatibility with the existing Phase 19.2–19.10 subcontracts. Only after approval should a narrowly scoped implementation task be written.


---

## Appendix E — MKT-DISC-02A cross-capability leverage and contract review (2026-12-28)

**Purpose:** Connect the typed Discovery contract to existing Sellify capability investments and identify the smallest reusable leverage points. This is a design/review artifact, not implementation authorization.

### E.1 Strategic finding — Discovery is a network entry and coordination surface

The Discovery Fabric should not be optimized only for search relevance. Its higher-value role is to connect a participant's intent to the correct source authority and next governed journey.

A single result contract can support:
- Public Marketplace supply discovery.
- Buyer requirement preparation and sourcing.
- Seller Center visibility into published offers and buyer demand where policy permits.
- Business Workspace discovery of internal or network capabilities.
- Partner/API discovery through explicit scopes and contracts.
- Embedded commerce and future channels without making the channel a new source of commercial truth.

This is a leverage multiplier because each new experience/channel can reuse the same result semantics, while choosing its own navigation, presentation and interaction pattern. It does not require identical screens or a universal UI.

### E.2 Cross-capability leverage map

| Existing or proposed capability | Reuse through Discovery | Authority that must remain separate | Opportunity unlocked |
|---|---|---|---|
| Catalog and Marketplace Listings | Product/service candidate projections and safe source references | Catalog owns canonical product/service; Marketplace owns Listing publication | Public and embedded supply discovery |
| Offering Composition | Versioned proposition references when published and eligible | Offering owns composition/version; Marketplace owns publication eligibility | Bundles, mixed product/service offers and future proposition types |
| Supplier Network | Public-safe and tenant-scoped supplier projections | Supplier Network owns profile, qualification and capacity evidence | Supplier discovery without forcing Workspace adoption |
| Discovery matching/ranking | Hard eligibility, deterministic match and explainable factors | Does not own trust, availability or commercial authority | Reuse across buyer, supplier and partner journeys |
| Marketplace Requirement | Candidate suggestions linked to a buyer-owned revision | Marketplace owns Requirement, Invitation, Proposal and Clarification | Demand-side network liquidity when no Listing fits |
| Procurement | Explicit internal sourcing handoff only | Procurement owns internal Demand, RFQ, Award and Purchase Order | Avoids collapsing internal procurement into public sourcing |
| Pricing and Commerce Quote | Quote-preparation affordance with canonical references | Pricing evaluates; Commerce owns seller Quote and acceptance snapshot | Negotiated and complex offers without discovery inventing prices |
| Payment, Inventory, Booking, Fulfillment and Logistics | Read-only evidence/status references when approved | Each domain retains its own execution authority | End-to-end journey visibility without a monolithic transaction engine |
| External providers and partners | Provider identity, source authority, safe references and supported handoff | External source remains authoritative for its own records and execution | Replaceable integrations and interoperable network participation |
| Local-first UI | `PREPARE_LOCAL` affordance and explicit provisional state | Device storage is not server-accepted commercial truth | Low-friction mobile preparation under weak connectivity |

**Reuse rule:** share the envelope, evidence semantics, safe references, validation and compatibility policy. Do not force all result kinds into one payload, all participant journeys into one lifecycle, or all channels into one UI.

### E.3 A higher-leverage participant loop

The combined Marketplace and Requirement-first architecture creates a repeatable network loop:

1. Buyer discovers current supply.
2. Buyer compares source-backed evidence and fit.
3. If supply is insufficient, buyer prepares a local Requirement without creating an account or transmitting data prematurely.
4. After buyer authority and visibility are established, Marketplace accepts a durable Requirement revision.
5. Buyer explicitly selects eligible suppliers for Invitations.
6. Suppliers respond through an authorized channel; a response is not itself a Quote.
7. Buyer compares proposals and clarifications.
8. Selected proposal is handed to Commerce for canonical Quote preparation and acceptance.
9. Commerce Order and operational domains coordinate execution.
10. Verified outcomes and permitted evidence can improve future discovery, without turning derived scores into canonical trust facts.

The loop is intentionally human-controlled at invitations, supplier selection, proposal comparison and commercial acceptance. No AI/agent runtime is needed.

**Network effect:** more published supply improves discovery; more useful buyer Requirements create qualified demand signals; more supplier responses improve choice; successful governed handoffs create repeat participation. This is a plausible leverage path, not a measured network effect. Baselines for discovery-to-contact, Requirement completion, supplier response, Quote conversion and repeat participation must precede numerical claims.

### E.4 Contract design refinements

The Appendix D envelope is retained, with the following refinements before approval:

1. **Separate contract, provider and source versions.** `contractVersion` describes the normalized wire contract; `provider.version` describes adapter behavior; `source.revision` describes the canonical source record. None substitutes for another.
2. **Freshness belongs to evidence as well as the result.** A result can combine evidence with different observation times and validity windows. Provide an aggregate freshness summary only as a derived conservative summary; never erase per-evidence freshness. Missing evidence timestamps remain `UNKNOWN`.
3. **Visibility is a label, not an authorization grant.** The normalized result may describe `PUBLIC`, `NETWORK`, `TENANT`, `PRIVATE` or `CONFIDENTIAL`, plus intended audience scope. Provider filtering and server authorization remain mandatory. A client-supplied audience or channel must never widen access.
4. **Use safe opaque references.** A `resultId` is a presentation identity, not a canonical entity ID. Source references should be stable, authority-qualified, privacy-safe references. Do not leak sequential database IDs merely to make references stable.
5. **Affordances describe capability, not executable routes.** A semantic affordance can name the owning authority, target reference, participant context, eligible channels and preconditions. It must not hand a client arbitrary HTTP method/path pairs. The owning service exposes and validates the actual command contract.
6. **Precondition states are three-valued.** `SATISFIED`, `UNSATISFIED`, `UNKNOWN`; discovery-time evaluation is advisory and must be revalidated at execution.
7. **Partial federation is first-class.** Preserve provider-level `SUCCESS`, `PARTIAL`, `UNAVAILABLE`, `TIMED_OUT` or `NOT_REQUESTED` status and bounded diagnostics. A failed provider must not be interpreted as no supply, and one provider's failure must not silently erase successful results from others.
8. **No fabricated precision.** If source revision, publication time, evidence issuer, capacity validity or availability cannot be proven, expose `UNKNOWN`/unassessed or omit the field. Do not synthesize freshness from `evaluatedAt`.
9. **Typed payloads are additive.** Begin with the three implemented result kinds (product, seller organization, supplier profile). Capability, Offering and external offer kinds remain future extensions until their owning source contracts are proven.
10. **Contract evolution is explicit.** A single JSON Schema/OpenAPI 3.1 contract can define the discriminated result variants and validation boundary. OpenAPI 3.1 aligns Schema Objects with JSON Schema Draft 2020-12 and supports discriminator-based polymorphic payloads; the discriminator must not replace actual schema validation. [OpenAPI 3.1 specification](https://spec.openapis.org/oas/v3.1.0.html).

### E.5 Highest-leverage implementation opportunities

| Opportunity | Value | Dependency / gate | Disposition |
|---|---|---|---|
| One schema validated at provider boundary and federation boundary | Prevents drift across providers and clients | MKT-DISC-02A contract approval | **Do first** |
| Reuse safe references and evidence model across Marketplace and Requirement candidates | Avoids separate candidate identity/provenance models | Source owners expose references/revisions | **Design now; implement incrementally** |
| Map affordances to existing owner commands instead of inventing discovery commands | Avoids duplicate transaction APIs and bypass risk | Checkout/detail route contract correction | **Correct before exposing actions** |
| Use provider status to support resilient partial discovery | Better user feedback under external/provider outage | Existing provider result/error handling review | **Add to contract and tests** |
| Use the same contract in browser, PWA, partner API and future Seller Center | Reduces per-channel integration cost | Contract compatibility and audience enforcement | **Design now; validate in pilot** |
| Reuse Discovery candidates in buyer Requirement workflow | Connects supply and demand without persisting search results | Marketplace Requirement authority gates | **After buyer/seller authority gates** |
| Use aggregate journey metrics to identify the next investment | Directs work by commercial outcome, not feature count | Instrumentation/privacy design and baseline | **Measure before optimizing** |

### E.6 Recommended bounded work packages

**MKT-DISC-02A — Contract decision record**
- Outcome: approved semantics for envelope, initial kinds, source/version distinctions, visibility, evidence freshness, provider status and affordances.
- Inputs: Appendix D findings, this Appendix E, current Phase 19 discovery subcontracts, public Supplier Network branch defects and current checkout/detail handlers.
- Non-goals: runtime code, new routes, schema migrations, authentication changes, new provider, persistent index, action registry, workflow engine or AI runtime.
- Acceptance: every field has one meaning and owner; unknown values are represented honestly; current three result kinds map without fabricated fields; no affordance can be mistaken for authorization or a raw command.
- Stop conditions: unresolved authority owner, no safe source reference, incompatible legacy consumer, or proposed requirement to weaken public/tenant isolation.

**MKT-DISC-02B — Schema and compatibility test specification**
- Outcome: one machine-readable contract source with provider and response validation rules.
- Inputs: approved 02A decision record.
- Non-goals: generating a broad SDK ecosystem or replacing all existing contracts.
- Acceptance: positive and negative fixtures for all current kinds; unknown kind rejection; additive compatibility path for `discoveryVersion: 1.0`; provider status and per-evidence freshness fixtures; privacy-safe serialization tests.
- Stop conditions: schema cannot express actual owner boundaries or would require false source timestamps/revisions.

**MKT-DISC-02C — Affordance-to-owner mapping**
- Outcome: every currently advertised action is either mapped to a real owner journey/command or removed from actionable presentation until such journey exists.
- Inputs: actual checkout request contract, Marketplace detail route availability, tenant Procurement RFQ action, public supplier policy.
- Non-goals: new transaction authority, anonymous command execution, new seller detail subsystem.
- Acceptance: product checkout mapping matches the canonical command contract; seller organization has a real detail target or no `view` affordance; tenant RFQ remains tenant-authorized; public supplier results remain non-actionable unless an approved response/contact contract exists.
- Stop conditions: owner command requires unresolved identity/delegation policy or action would cross authority boundaries.

**MKT-DISC-02D — Evidence and freshness source mapping**
- Outcome: a per-kind map of which source can provide revision, observed time, validity, issuer and status.
- Inputs: Catalog, Organization, Supplier Network, Listing and future Offering source contracts.
- Non-goals: inventing a global freshness service or changing canonical evidence ownership.
- Acceptance: each field has a source owner and derivation rule; missing values remain UNKNOWN; capacity, trust, availability and match remain distinct.
- Stop conditions: source cannot substantiate claimed freshness or issuer.

**MKT-DISC-02E — Cross-experience compatibility and failure validation**
- Outcome: evidence that the same contract can be consumed safely by public Marketplace, local-first Requirement preparation, Seller Center, Workspace and partner API.
- Inputs: 02B schema, 02C affordance mapping, 02D source mapping.
- Non-goals: shipping all experiences or AI agents in this work package.
- Acceptance: browser/mobile and API contract tests; visibility and tenant isolation negatives; partial-provider outage, timeout, stale response and retry behavior; Android-accessible preview status honestly classified.
- Stop conditions: UI infers authority/freshness from presentation, or failure states misrepresent unknown data as absence.

### E.7 Priority and leverage decision

The most leveraged next action is **MKT-DISC-02A**, followed by a single shared schema/validator specification. Do not begin separate provider implementations or client SDKs first.

The 500-supplier candidate ceiling from Appendix C should remain an explicit scale/completeness limitation and be measured with realistic data. It does not currently justify a persistent search index. The existing read/federation architecture should remain the default until measured latency, completeness, freshness or filtering requirements demonstrate otherwise.

No AI/agent runtime, universal registry, universal workflow engine, orchestration platform, new database, persistent Discovery authority or microservice decomposition is justified by this audit.

### E.8 Verification and authorization status

- Source-derived facts: current-main and unmerged-branch inspection recorded in Appendices A–D.
- Strategic leverage: derived by connecting the uploaded architecture/capability principles to those source facts; not a claim that all target capabilities are implemented.
- External standards: OpenAPI 3.1 reference used only to validate the feasibility of a discriminated schema contract.
- No tests, browser preview or production checks were executed for this appendix.
- No runtime, schema, migration, permission, authentication, route, merge, rebase, deployment or production changes were made.
- This appendix does not authorize implementation.

**Gate:** MKT-DISC-02A is ready for a bounded architecture decision review. MKT-DISC-02B–02E remain dependent tasks, not implementation-ready until 02A is approved and the relevant owner contracts are inspected.


---

## Appendix F — MKT-DISC-03 requirement-to-public-supplier discovery integration review (2026-12-28)

**New evidence:** PR #468, `marketplace/requirement-public-supplier-matching`, head `e1c43d383581c345cf3c4d3c7cdfc72e0788be32`, base PR #467 head `d39600b8b014a167810be80e84fe62e8a5d2ea07`. PR #468 is open, draft and reported mergeable; it has not been integrated. Six changed files were returned by GitHub. Review is source/diff inspection; no local test or browser execution.

### F.1 New journey connection

PR #468 adds a `Find public suppliers` action to each locally saved Requirement draft. It:
- Reads the draft's `need` description.
- Calls existing `GET /api/discovery` with the explicit public provider allowlist `commerce.marketplace,commerce.organization,supplier-network.public`.
- Selects results whose legacy `entityType` is `supplier` and source is `supplier-network.public`.
- Displays public profile, public catalog/capability summaries and public service areas.
- Keeps results transient in browser state; does not persist them with the local Requirement.
- Uses request sequencing to ignore stale responses.
- Retains explicit statements that supplier profiles are public information, not Quotes, availability checks or supply commitments.

The PR's test description reports a focused Node 24 regression. The fetched PR payload includes the test source, but this audit did not execute it or independently verify the workflow run.

### F.2 Architectural value

This closes a meaningful journey gap between local buyer intent and public supply discovery without prematurely creating durable Marketplace Requirement authority.

It creates a reusable composition pattern:
- Local draft remains buyer/device-owned.
- Discovery query remains transient.
- Supplier result remains a read projection from Supplier Network.
- Public visibility remains enforced by the public provider.
- Invitation, supplier response, Quote, Order and operational execution remain unavailable until their respective authority gates are satisfied.

**Leverage:** the same pattern can later support local requirement refinement, alternative supplier discovery and buyer-side comparison preparation. It should not be copied into separate matchers for each UI surface; extract shared behavior only after the contract and real consumers stabilize.

### F.3 Contract coupling exposed by PR #468

The new client currently consumes legacy fields directly:
- `data.candidates`
- `candidate.entityType`
- `candidate.source`
- `candidate.profile`
- `candidate.organization`
- `candidate.catalog`
- `candidate.capabilities`
- `candidate.serviceAreas`

This is understandable for the current implementation, but it makes the MKT-DISC-02 compatibility decision concrete. The typed result contract must not silently break this consumer or require a premature all-at-once migration.

Required design:
1. Preserve the existing response during an explicit compatibility window.
2. Add a typed normalized result alongside the legacy candidate shape, or define a versioned response transition with a migration plan.
3. Map the public supplier kind explicitly to `SUPPLIER_PROFILE`; do not infer type from presentation fields.
4. Validate provider identity, source authority and visibility at the server boundary; client-side source filtering is defense-in-depth, not the privacy boundary.
5. Keep the local Requirement reference separate from the supplier's canonical identity; do not make a local draft ID a server authority or disclose it to providers.
6. Keep the supplier result transient unless the buyer explicitly saves a separate local comparison artifact. Do not persist public projections as canonical supplier facts.

### F.4 Scope and quality observations

- Matching uses only `draft.need`; quantity, location and needed-by remain display context, not verified predicates. The UI states this clearly. This is acceptable as an initial text-discovery feature, but it must not claim specification fit, geographic eligibility, capacity sufficiency or delivery feasibility.
- The client limits displayed supplier results to eight, while the API requests up to thirty. This is a presentation limit, not evidence of comprehensive matching.
- The test asserts legacy result fields and no-action semantics. Extend later contract tests to cover unknown result kinds, source/visibility mismatch, partial provider failure, stale result handling, and the future typed envelope.
- The local draft is not modified by a discovery error; the UI reports that the buyer can retry.
- Public supplier results remain informational and no invitation/contact action is introduced. This correctly respects the current identity/OIDC and supplier response authority pause.

### F.5 Updated integration dependency graph

`#465 local drafts → #466 public organization discovery → #467 public Supplier Network provider → #468 local Requirement-to-public-supplier matching`

All four are open draft work, and #466–#468 are stacked on predecessors. The exact branch bases must be rechecked immediately before any future integration. A mergeable flag is not evidence of independent merge safety.

Recommended sequence:
1. Validate #465 local persistence/recovery in a real browser, including Android.
2. Integrate #465 only after its own acceptance evidence.
3. Retarget and verify #466's incremental diff; validate anonymous public discovery and negative tenant-provider authorization.
4. Integrate #466.
5. Retarget #467; resolve the Appendix C filter, publication timestamp and public identifier issues; validate privacy and provider behavior.
6. Integrate #467.
7. Retarget #468; validate draft-to-discovery behavior, stale request cancellation, empty/error/partial-provider states, XSS-safe rendering, no writes and no action execution.
8. Integrate #468 only after the typed-contract compatibility path is decided or explicitly documented as a temporary legacy consumer.

If using squash/rebase, rebase each remaining successor so already-integrated predecessor changes are not reintroduced. If using merge commits, preserve the stack and retarget each successor after its predecessor is merged. No rebase, merge or runtime change is authorized by this audit.

### F.6 Revised work packages

| Task | Updated state |
|---|---|
| MKT-DISC-01 | #465–#467 reconciliation complete; #468 adds a fourth dependent layer. |
| MKT-DISC-02A | Contract decision must now explicitly cover the #468 legacy consumer and compatibility path. |
| MKT-DISC-03 | Local Requirement draft plus transient public supplier matching is proposed across #465/#468; browser/Android preview remains unverified. |
| MKT-DISC-06 | Initial read-only Requirement-to-Discovery connection is proposed in #468; durable Requirement-to-Invitation flow remains blocked by authority gates. |
| MKT-DISC-10 | End-to-end journey remains unverified; the local draft and supplier search are not durable sourcing execution. |

### F.7 Gate decision

PR #468 is a useful, correctly bounded incremental journey connection. Its strongest leverage is proving that buyer demand can reuse public Discovery without creating a second supplier directory or turning local preparation into server authority.

It is not ready to be described as an end-to-end sourcing journey. It does not validate buyer identity, durable Requirement submission, invitation, supplier-authored Proposal, comparison, Quote or Order.

**Next bounded task:** MKT-DISC-02A must decide the typed result compatibility contract with the concrete #468 consumer included. Then MKT-DISC-02B can define positive/negative fixtures and migration sequencing. No runtime, schema, permission, authentication, merge, rebase, deployment or production change is authorized by this appendix.


---

## Appendix G — MKT-DISC-03 adversarial validation and audit-PR status refresh (2026-12-28)

### G.1 PR #495 mergeability status corrected

A fresh GitHub read after the prior report shows PR #495 is currently `mergeable: true`, open, draft and unmerged. The previous `mergeable: false` observation was transient or stale; the refreshed state supersedes it. Branch comparison reports exactly five commits ahead of `main`, zero behind, with a single added documentation file. No source conflict is currently reported by GitHub.

The PR still has no CodeRabbit review: its bot comment explicitly says draft PRs are not automatically reviewed. Commit combined-status response contains no status contexts, so this must not be reported as CI success. The document was fetched back and its Appendix F content verified. No mergeability or CI claim beyond these observations is made.

### G.2 PR #468 detailed source review

Reviewed changed-file patches for:
- `app/src/marketplace/requirements.js`
- `app/src/marketplace/listings.js`
- `phase0/marketplace-requirement-public-supplier-matching-regression.mjs`

The UI implementation has several positive controls:
- Results are rendered through escaping for supplier name, description, catalog/capability summaries and service areas.
- Requests use a monotonically increasing request token so stale responses are ignored.
- Closing, resuming another draft or deleting the active draft invalidates the in-flight request.
- Results remain in in-memory UI state and are not written into local Requirement storage.
- Discovery errors leave the local draft unchanged.
- The supplier result clearly states that it is not a Quote, availability check or commitment.

These are source-level observations, not browser verification.

### G.3 Validation gaps and precise follow-up

The new regression directly exercises `discoverUnified()` with a seeded public supplier, then uses source-text assertions to verify frontend wiring and the presence of the HTTP handler. It does **not** start the HTTP server and make an actual anonymous `GET /api/discovery` request. It also does not execute the browser event delegation or render the result in a browser.

Therefore the following remain unverified:
1. Anonymous HTTP request behavior and server-side provider allowlist enforcement.
2. Tenant/private provider exclusion when a caller supplies or manipulates the `providers` query parameter.
3. Actual DOM event handling, including asynchronous event completion and component re-render behavior.
4. Android viewport, keyboard, focus, accessibility and weak-network behavior.
5. HTTP timeout, partial provider failure, retry and malformed response handling.

This is a test-coverage gap, not evidence that these behaviors are broken. The server must be inspected to establish the actual public provider policy; client-side allowlisting is not a security boundary.

### G.4 Additional design issue — requirement search semantics

PR #468 searches only the free-text `need` description. It does not use quantity, unit, location or needed-by as verified matching predicates. The UI discloses this, so the current behavior is acceptable as text discovery if described as such.

Do not label these results "qualified suppliers", "available suppliers", "feasible matches" or "best offers". A future structured matching capability can progressively incorporate:
- Product/service and Offering references.
- Quantity and unit normalization.
- Location and service-area constraints.
- Required-by date and lead-time evidence.
- Seller qualification status and evidence validity.
- Source freshness and explicit unknowns.

Each new matching factor must be grounded in an authoritative source and must explain whether it is a hard eligibility constraint, a soft ranking signal or merely display context. Do not introduce a scoring formula that implies feasibility or trust without evidence.

### G.5 Next validation package

Before integrating #468:
- Add an HTTP-level anonymous public discovery regression.
- Prove public provider allowlist enforcement and negative tenant/private-provider access.
- Exercise malformed, missing and partial provider responses.
- Add a browser-level test for save → reload → find suppliers → stale response → close/resume/delete → retry.
- Run responsive and accessibility checks, then record an Android preview as static, interactive, source-connected or end-to-end according to what was actually tested.
- Preserve the no-write/no-invitation/no-Quote/no-commitment boundary.

### G.6 Current disposition

- PR #495: open, draft, unmerged, currently reported mergeable; one documentation file; no status contexts returned; not independently reviewed by CodeRabbit.
- PR #468: open, draft, unmerged, currently reported mergeable; stacked on #467; source review positive for read-only UI boundary and escaping, but HTTP/server authorization and browser execution remain unverified.
- No runtime changes, tests, browser preview, Android validation, merge, rebase, deployment or production changes were performed in this audit step.

**Decision:** continue with a bounded source inspection of the actual `/api/discovery` server boundary and its provider allowlist, then specify the missing HTTP-level regression. Do not expand matching semantics or integrate #468 until this security boundary is proven.


---

## Appendix H — MKT-DISC-03 server-side public/tenant provider boundary inspection (2026-12-28)

### H.1 Current-main server behavior observed

Fetched `backend/server.js` from current `main` (blob SHA `3a9eb659639604d015e1e9456aa5c04ccaf7dce5`) and inspected `handleUnifiedDiscovery()`.

Observed behavior:
- The handler parses requested providers from the GET query or POST body.
- If the request includes the tenant-scoped provider ID `supplier-network`, it requires a `chatId`, resolves the tenant, requires a session and checks `supplier_network_discovery` / `supplier-network:discovery:discover`.
- If the request uses only `commerce.marketplace`, `commerce.organization` and `supplier-network.public`, the current handler does not require a tenant session.
- The tenant-scoped `handleDiscoverySuppliers()` separately requires a tenant, session and authorization.
- The unified handler removes caller-supplied `providers` and `actor` from the intent before calling `discoverUnified()`, then supplies the server-derived actor.

This supports the intended current distinction: the public Supplier Network provider is not the tenant-scoped Supplier Network provider. The #468 public-provider selection is not, by itself, an authorization bypass into `supplier-network`.

### H.2 Important architectural hardening opportunity

The server's tenant-authentication decision currently identifies the protected provider through a hardcoded comparison with the string `supplier-network`. That is adequate for the inspected current provider set, but it is not a complete long-term provider security model.

As providers expand, a future private, partner-scoped or tenant-scoped provider could be added without being included in this hardcoded condition. If so, a caller might reach it through the unified endpoint without the correct context unless another layer independently blocks it.

Recommended design:
- Provider registration declares its access class and required context/permission, e.g. PUBLIC, TENANT, PARTNER or INTERNAL.
- Unified Discovery resolves requested providers against that trusted server-side registration.
- The handler derives required authentication and authorization from provider metadata, never from client-supplied visibility or provider claims.
- Every provider is deny-by-default until its access class and authorization contract are declared.
- The server enforces that a public request cannot widen into a protected provider; unknown provider IDs fail closed.
- Provider-level data filtering remains mandatory even after endpoint authorization.
- Tests cover every provider's access class and negative combinations, including public + tenant, public + partner and unknown provider IDs.

Do not build a generic policy engine or provider marketplace for this. A small typed access declaration in the existing provider registry is the proportional solution if and when provider count or access variation justifies it.

### H.3 Verification boundary

This was source inspection of current `main`, not an HTTP runtime test. The #468 PR branch is stacked on #467 and contains provider changes not present on current main, so the exact final integration must test the combined branch stack. The current-main handler evidence cannot certify the new public provider route or its projection behavior in runtime.

### H.4 Updated decision

- Current public-vs-tenant distinction: **source-supported**.
- Actual anonymous HTTP behavior for the combined #465–#468 branch: **not runtime-verified**.
- Future provider access-class metadata: **recommended hardening opportunity**, not a present demonstrated vulnerability.
- #468 can proceed to integration review only after public HTTP, tenant exclusion, unknown-provider and provider failure tests are added to the combined stack.
- No change to authentication policy, identity provider, tenant roles or existing authorization was made or authorized.

**Next bounded task:** inspect the provider registry and public provider implementation across #467's stacked branch, then specify a provider access-class matrix and HTTP regression fixtures. Avoid changing server authorization in the absence of a complete provider inventory and exact branch validation.


---

## Appendix I — Public Supplier provider contract audit and PR #495 status reconciliation (2026-12-28)

### I.1 Corrected HTTP regression assessment

The previous Appendix G described an anonymous HTTP regression as still missing. That statement was too broad and is corrected here.

PR #467 already adds/extends `phase0/supplier-network-discovery-http-authorization-regression.mjs`. Its source starts a real backend process and exercises:
- Anonymous direct tenant Supplier Network discovery denial.
- Cross-tenant session denial.
- Viewer-without-permission denial.
- Client-supplied actor spoofing denial.
- Authorized buyer access to tenant-scoped direct and unified discovery.
- Anonymous GET to `/api/discovery` with explicit public provider IDs including `supplier-network.public`, asserting a public supplier candidate, `PUBLIC` visibility, `UNASSESSED` operational availability, no commitment and no actions.

This is meaningful HTTP-level source test coverage in the #465–#467 stack. It does not prove the test has been executed successfully in this audit. The #468-specific Requirement-to-supplier request is a GET using the same provider set, but the #468 regression itself checks source wiring rather than launching that exact browser journey. Add a focused assertion for the Requirement search term and query path if needed; do not describe the general anonymous HTTP boundary as wholly untested.

### I.2 Provider registry: current structure and limitation

Inspected `backend/lib/discovery/provider-registry.js` from PR #467. The registry validates and stores provider ID, version, entity types, capabilities, filters and the required search/normalize/evidence/actions functions. It does not declare an access class or authorization requirements.

The public/tenant split is currently enforced in `backend/server.js` by the explicit `supplier-network` provider check, while `supplier-network.public` is a distinct provider ID with a public-only store query. This is source-supported for the present pair.

Recommended, not yet approved: introduce a small trusted provider access declaration (PUBLIC, TENANT, PARTNER or INTERNAL plus required context/permission where applicable) when the provider inventory expands. The server must derive authorization from registered provider metadata, not caller-supplied claims. Unknown providers should fail closed. This is a bounded extension to the existing registry, not a reason to build a generic policy engine.

### I.3 Public projection and filter findings

Inspected the full PR #467 public provider and the corresponding `discoverSupplierNetworkWithVisibility()` store path.

**Positive controls confirmed in source:**
- Supplier must be ACTIVE and discoverable.
- Profile must be PUBLISHED and visibility exactly PUBLIC.
- Each supplier-owned catalog, capability, service-area, capacity, commercial-term and qualification record is separately visibility-filtered.
- Public projection omits Marketplace stock/price projection, supplier SKU, relationship state, trust evidence and actions.
- Expired qualifications are filtered out by the store query.
- Public discovery avoids tenant relationship lookup and audit writes in the public-only path.
- Capacity remains declared evidence; provider explicitly sets operational availability to UNASSESSED and commitment false.

**Concrete contract defects / gaps:**

1. **Advertised filters not applied.** Provider metadata and normalized context include `unit`, `availabilityFrom` and `availabilityTo`, but the inspected store matching path does not use these values as predicates. The dates and unit appear in the tenant discovery audit payload only; the public path does not write that audit. A caller can therefore request a unit/date-constrained search without those constraints being enforced. The provider must either implement them with correct unit/time semantics or stop advertising them as supported filters. Do not imply a match is quantity/date feasible while they are ignored.

2. **Quantity without unit can mislead.** `minimumQuantity` compares numeric capacity quantities, but `unit` is not checked. Comparing 500 kg with a 500-tonne request would be semantically invalid. Until canonical unit normalization/conversion is available and verified, require exact compatible units for quantity matching or return the result as unassessed rather than a verified match.

3. **Publication timestamp is dropped.** The SQL query selects `p.published_at`, but the profile object passed to the provider normalizer does not include `publishedAt`. The provider's evidence function reads `row.profile?.publishedAt`, so its `observedAt` becomes null. This prevents the published-profile evidence from carrying the available publication timestamp. Preserve the timestamp in the store projection and define whether it means publication time or evidence observation time; these are not interchangeable.

4. **Identifier classification is incomplete.** The public provider emits `organizationId`, `sourceEntityId`, `organization.id`, and capacity `subjectId`. For capacity records, `subjectId` can represent a product identifier or a capability record identifier. The audit has not established that every emitted identifier is a safe public reference rather than an internal database key. Define an explicit public reference contract and avoid exposing sequential/internal identifiers. Preserve the source authority and a resolvable, opaque reference where public navigation is intended.

5. **Evidence granularity is limited.** The provider returns a profile-level evidence item and qualification projections, but it does not provide a complete field-level provenance/validity model for every catalog, capability, capacity and commercial assertion. Consumers must not treat the profile's PUBLIC visibility as verification of every claim.

These are source-derived findings. No runtime test was executed here, and no exploit or data breach is asserted.

### I.4 Updated bounded work package

- **MKT-DISC-03A — Provider access inventory:** enumerate all registered providers, their authority, access class, required context/permission, data visibility and failure behavior.
- **MKT-DISC-03B — Filter correctness:** implement or remove advertised unit/date filters; specify exact quantity/unit semantics; add positive and negative fixtures for incompatible units and time windows.
- **MKT-DISC-03C — Public reference contract:** classify each outward identifier; define opaque public references and source-authority resolution without exposing internal keys.
- **MKT-DISC-03D — Evidence timestamps and provenance:** carry publication time accurately and separate publishedAt, observedAt, verifiedAt and validUntil.
- **MKT-DISC-03E — HTTP and Requirement journey regression:** retain #467's real HTTP authorization regression; add #468's exact Requirement query path, provider error/partial states, stale-response handling and browser rendering tests.
- **MKT-DISC-03F — Preview:** validate responsive Marketplace buyer flow on Android and record the actual preview level; do not claim this from source inspection.

Dependencies: #465–#468 remain a stacked draft sequence; test the combined target branch after ancestry is reconciled. No merge, rebase, runtime change or authorization-policy change is authorized by this audit.

### I.5 PR #495 mergeability status

A fresh read now reports PR #495 as open, draft, unmerged and `mergeable: true`. GitHub comparison reports seven commits ahead and zero behind current `main`; the PR changes one added documentation file. This supersedes the earlier transient `mergeable: false` observations. It does not mean the PR is approved or should be merged. Its commit status response was not established as passing by this check.

**Decision:** prioritize MKT-DISC-03B through 03D before adding more Discovery result kinds or ranking sophistication. The highest-value improvement is to make every declared filter, identifier and evidence timestamp truthful. A wider network with misleading matching semantics or ambiguous public references would reduce trust rather than increase interoperability.


---

## Appendix J — MKT-DISC-03B precise capacity matching semantics and regression design (2026-12-28)

### J.1 Source evidence

Reviewed the complete `discoverSupplierNetworkWithVisibility()` implementation in `backend/lib/store-sqlite.js` on branch `marketplace/public-supplier-discovery` (source range approximately lines 5332–5502 at this branch revision), the capacity input/row contract (approximately lines 4491–4585), and `phase0/marketplace-public-supplier-discovery-regression.mjs`.

The capacity record has meaningful fields: subject type/reference, numeric quantity, mandatory unit, period type/start/end, availability state, observation timestamp and optional validity deadline. Its allowed availability states include AVAILABLE, LIMITED, UNAVAILABLE and ON_REQUEST.

The current matching path:
- Selects active, visibility-permitted capacity rows.
- Narrows by product/capability subject only when those filters are supplied.
- For a requested minimum quantity, compares only `Number(r.quantity) >= minQty`.
- Does not compare capacity unit with a requested unit.
- Does not test requested availability dates against periodStart/periodEnd.
- Does not exclude UNAVAILABLE or ON_REQUEST capacity from a positive minimum-quantity match.
- Does not exclude expired `valid_until` capacity from that match.
- Does not use capacity availability state as a matching predicate.
- Does not apply `availabilityFrom` or `availabilityTo` to capacity selection.

The public provider advertises `unit`, `availabilityFrom` and `availabilityTo` in its filter metadata. The shared market-context normalizer accepts those fields. The store's non-public audit payload records them, but that is not filtering. The public provider has no such audit write.

The existing public supplier regression seeds a 500 kg capacity signal for a December 2026 period, but it does not assert behavior for requested unit, date range, unavailable state, expired validity or incompatible capacity periods. It validates visibility, read-only behavior and the conservative public projection. This is useful baseline coverage, but not a capacity-match correctness suite.

### J.2 Correct interpretation of the current result

A current result satisfying `minimumQuantity` means only that at least one visible active capacity record has a numeric quantity at or above the requested number, after optional product/capability subject narrowing. It does **not** establish:
- Unit compatibility or convertibility.
- That the capacity applies to the requested delivery/availability window.
- That the capacity is presently available.
- That its validity deadline has not passed.
- That the supplier has committed to provide the quantity.

This is a source-level interpretation, not a claim that every consumer currently labels the result as a confirmed match. UI and API language must preserve these unknowns.

### J.3 Required semantic decisions before implementation

1. **Unit semantics:** use a governed unit identifier and dimension. Exact string equality may be an interim safe rule only if unit codes are normalized and unambiguous. Conversion requires a governed conversion authority and explicit precision/rounding rules. Unknown or incompatible units must not satisfy a hard quantity constraint.
2. **Availability semantics:** define whether AVAILABLE, LIMITED, ON_REQUEST and UNAVAILABLE are hard filters, descriptive signals or request-specific outcomes. At minimum, UNAVAILABLE must never count as positive available capacity. ON_REQUEST must remain conditional, not equivalent to available.
3. **Period semantics:** define period type and interval inclusivity. For requested interval [from,to], a capacity interval should be considered only under an explicit coverage/overlap policy. Partial overlap must not be presented as full coverage. An ON_DEMAND record without dates must not silently satisfy a dated request.
4. **Evidence validity:** apply `validUntil` to matching or clearly mark expired evidence as stale/non-qualifying. Distinguish the evidence observation time from the capacity period.
5. **Quantity semantics:** distinguish capacity quantity from minimum order quantity. They are different facts and must not be compared as if interchangeable.
6. **No false commitments:** even a fully matching declared capacity remains supplier-declared evidence, not a reservation, Quote, accepted commitment or inventory allocation.

### J.4 Regression matrix required

| Fixture | Expected behavior |
|---|---|
| Requested 500 kg; declared 500 kg, AVAILABLE, matching period | Candidate may satisfy declared-capacity constraint; still no commitment |
| Requested 500 kg; declared 500 tonnes | Must not satisfy absent governed conversion |
| Requested 500 kg; declared 500 kg, UNAVAILABLE | Must not satisfy available-capacity constraint |
| Requested 500 kg; declared 500 kg, ON_REQUEST | Conditional/unknown, not AVAILABLE |
| Requested period wholly inside declared period | May satisfy period coverage rule |
| Requested period only partly overlaps declared period | Must not claim full coverage |
| Requested period outside declared period | Must not satisfy |
| Requested period but capacity period is ON_DEMAND/no dates | Must remain unknown unless explicit semantics establish applicability |
| `validUntil` in the past | Must not count as current evidence |
| Missing `validUntil` | Validity unknown or governed default; never silently claim fresh |
| Quantity request without product/capability subject | Must not imply a product-specific match |
| Missing/unknown unit code | Must not satisfy a hard quantity constraint |
| Multiple capacity rows with mixed statuses/periods | Explain which specific evidence supports the result; don't aggregate blindly |

Tests must exercise both store/provider behavior and anonymous HTTP discovery for the public provider, then the exact #468 Requirement request path. Add negative cases and verify returned evidence explains the constraint outcome.

### J.5 Proportional implementation options

Preferred sequence:
- First, correct the provider's declared filter contract: do not advertise a filter as supported until it is enforced.
- Decide whether to temporarily remove unit/date filter declarations or implement their semantics before enabling them in UI/API.
- For minimum quantity, require a relevant product/capability subject and compatible unit; otherwise return an explicit UNKNOWN/UNASSESSED match dimension rather than a positive capacity match.
- Filter expired and UNAVAILABLE records from positive availability claims; preserve ON_REQUEST and LIMITED as distinct conditional states.
- Keep declared capacity separate from Inventory availability and transactional reservation.
- Avoid introducing a universal unit-conversion engine or scheduling subsystem solely for this provider. Reuse a governed unit contract if one exists; otherwise use exact normalized units and report unknown conversion.

### J.6 Updated disposition

MKT-DISC-03B is now a correctness gate, not a cosmetic filter enhancement. The present source can produce positive numeric-capacity matching without unit, period, availability-state or validity proof. No runtime implementation or test execution was performed in this audit.

**Acceptance condition:** every advertised hard filter is enforced with positive and negative regression cases; every unsupported/unknown dimension is represented as unknown rather than silently treated as satisfied; no public Discovery result implies inventory, reservation or supplier commitment.

The next task after this specification is a source-wide search for an existing governed unit-of-measure contract and any existing availability/period semantics before proposing new abstractions.


---

## Appendix K — End-to-end matching authority reconciliation and correction (2026-12-28)

### K.1 Correction to Appendices I and J

Appendix I/J correctly identify that the Supplier Network store query itself does not apply unit, date-window, availability-state or validity predicates. However, those appendices did not fully trace the final unified Discovery response through the existing Phase 19.7 matching layer. Their broad wording could be read as claiming that all those defects necessarily reach the final `/api/discovery` result. That is not established and is corrected here.

Current `main` `backend/lib/discovery/unified-discovery.js` imports and invokes `matchDiscoveryCandidates()` after provider normalization. The public-provider branch adds `supplier-network.public` to the existing registry, and its normalizer projects capacity quantity, unit, subject, period, availability, status, observedAt and validUntil. Therefore the final unified path can apply the shared matching contract after the store's coarse prefilter.

The existing `backend/lib/discovery/matching-contract.js` is already the canonical hard-constraint-before-ranking layer. It is also reused by Logistics provider suitability through `backend/lib/discovery/logistics-provider-matching.js`. This is a significant reuse opportunity: do not create a second supplier-specific matcher.

### K.2 What the canonical matcher already enforces

When a complete temporal request is supplied (both `availabilityFrom` and `availabilityTo`):
- Requires a product or capability subject.
- Requires a valid server evaluation timestamp.
- Requires ACTIVE capacity status.
- Requires SELF_REPORTED quality; it does not trust provider self-assertion of independent OBSERVED/VERIFIED status.
- Requires parseable observation and validity timestamps.
- Rejects future observations and evidence that expires before the requested window ends.
- Requires a valid capacity period that overlaps the requested window.
- Accepts AVAILABLE or LIMITED; rejects UNAVAILABLE and ON_REQUEST.
- Applies exact normalized unit equality when a unit is requested.
- Applies the numeric minimum quantity when requested.
- Returns hard eligibility before ranking.

When a quantity is requested without a temporal window:
- Numeric quantity is checked.
- Unit equality is checked if a unit is supplied.
- The temporal-only checks for ACTIVE status, availability, observation freshness, validity and period do not run.

When only a unit is requested without quantity or temporal window:
- The current matcher returns before inspecting unit, so unit-only filtering is not enforced.

### K.3 Remaining precise gaps and design decisions

1. **Quantity-only semantics:** decide whether a minimum quantity request means declared capacity irrespective of availability, or capacity currently available. If the latter, require an evaluation time and explicit availability evidence; do not silently reuse the weaker legacy quantity-only path.
2. **Unit-only request:** either reject/ignore it explicitly as non-filtering metadata or update the shared matcher to define a useful unit-only behavior. Do not advertise it as an enforced hard constraint while it is ignored.
3. **Temporal overlap vs full coverage:** current matcher accepts any overlap between capacity period and requested interval. Decide whether a sourcing requirement needs full coverage (`periodStart <= requestedFrom` and `periodEnd >= requestedTo`) or whether partial overlap is useful and must be labelled as partial. Do not equate overlap with full fulfilment.
4. **Subject binding:** for temporal matching, the matcher binds capacity to the requested product or capability. For quantity-only matching, capability-only subject binding is not equivalently enforced; add a capability-bound negative/positive fixture and decide whether product/capability binding is mandatory for all capacity constraints.
5. **Store prefilter vs canonical matcher:** the store's numeric quantity prefilter may reduce candidates before canonical evaluation. Ensure its prefilter is a safe superset of the canonical eligible set; otherwise a valid candidate could be dropped before the canonical matcher can evaluate unit/time semantics. Prove this with fixtures, including compatible units and any supported conversion.
6. **Direct store API vs unified API:** direct `discoverPublicSupplierNetwork()` returns supplier rows and is not the final canonical matching/ranking contract. Public consumers should use the unified endpoint when they need typed matching semantics. Document or enforce that boundary.
7. **Filter metadata:** provider `filters` should describe effective end-to-end semantics, not merely accepted request fields. The registry contract should distinguish supported, advisory/display-only and unsupported filters.

### K.4 Existing regression leverage

`phase0/phase19.7-deterministic-matching-regression.mjs` already tests:
- Unit mismatch rejection for a temporal request.
- Active status and availability states.
- Observation/validity timestamps and stale evidence.
- Time-window overlap and missing period rejection.
- Quantity threshold and capability-subject matching in temporal cases.
- Fail-closed behavior for missing or malformed timestamps.
- No AI ranking, persistence or transaction execution.

The public Supplier Network regression does not yet run its provider result through this matching contract for a complete filter matrix. Add cross-layer tests that combine actual public provider output with `matchDiscoveryCandidates()`, plus an HTTP test against the combined public-provider branch.

Do not duplicate all Phase 19.7 fixtures. Reuse its tests and add only provider projection, prefilter parity, quantity-only capability binding, unit-only behavior and overlap-versus-coverage cases.

### K.5 Updated decision and priority

The correct next task is not to implement a new matching engine or simply add unit/date filtering to the Supplier Network store. It is to **prove and close the contract between the public Supplier Network source projection, its coarse prefilter and the existing canonical Discovery matcher**.

Recommended order:
1. Reconcile semantics for quantity-only availability, unit-only requests and temporal overlap/full coverage.
2. Add cross-layer fixtures proving provider output and store prefilter preserve canonical eligible candidates.
3. Align provider filter metadata with effective end-to-end behavior.
4. Preserve Logistics reuse and avoid a parallel matcher.
5. Only then consider any narrowly scoped implementation task.

No runtime changes or tests were executed during this audit step.


---

## Appendix L — Reconcile existing Phase 21 capacity evidence and unit semantics (2026-12-28)

### L.1 Existing source-of-truth decisions already documented

A source-wide search found the existing current-main document `docs/SELLIFY_SERVICE_CAPABILITY_COMPOSITION_MAP_AND_GAP_REGISTER_2026-11-19.md`. It already establishes several governing decisions relevant to MKT-DISC-03B:

- `periodStart/periodEnd` describe the declared supply window; `observedAt/validUntil` describe evidence observation and reliability. They are separate dimensions.
- Declared capacity is not verified supply, reservation, selection, procurement award or authorization.
- UNKNOWN is not success.
- No parallel capacity/inventory/procurement authority should be introduced.
- Unit normalization must not compare unlike units without an existing explicit conversion authority.
- Do not invent a default evidence TTL or equate supply period end with evidence expiry.
- Supplier Network remains the source authority for canonical capacity signals.
- Existing Phase 21.3 evidence projection is a projection only, not a second capacity store.

These decisions predate this Marketplace audit and should be reused rather than rewritten as new policy.

### L.2 Phase 21.3 reusable evidence projection

Inspected current-main:
- `app/src/phase21-capacity-availability-evidence.js` (blob `ecf38e7da902c3f82d636eeb585d61c3c9412b31`).
- `phase0/phase21.3-capacity-availability-regression.mjs` (blob `90aa9e8f202336835f94f1936e092f612fc2505c`).

The projection:
- References the existing Supplier Network capacity signal and preserves subject/supplier references, quantity and unit.
- Separates availabilityWindow observation/validity/evaluation timestamps from capacity period.
- Derives CURRENT/STALE/UNKNOWN only when observation, explicit validity and deterministic evaluation time are available.
- Maps DECLARED/Supplier Network source to SELF_REPORTED and refuses supplier self-asserted OBSERVED/VERIFIED quality.
- Preserves consistency as a separate dimension.
- Is immutable and non-persistent; does not mutate, reserve or execute.

This is a reusable contract, but the existing gap register explicitly says it is not integrated into the Supplier Network or Logistics candidate projection paths it inspected. Do not claim that the projection currently governs every Discovery path.

### L.3 Unit model finding

No dedicated governed unit-of-measure or conversion authority was located in the inspected current-main source and targeted repository searches. The existing contracts carry unit as a normalized free-text/string field (examples include `kg`, `bags`, and `parcel`); normalization is case/whitespace comparison in Discovery, not dimensional validation or conversion.

Therefore:
- Exact normalized equality is the only currently evidenced safe comparison.
- It is not a general unit-conversion system and does not prove dimensional equivalence.
- Unknown, missing or incompatible unit must not satisfy a hard quantity constraint.
- Do not create a unit registry/conversion engine solely to complete this Marketplace audit; first assess whether the wider Catalog, Offering, Logistics and procurement quantity contracts need a shared governed unit capability.

### L.4 Precise current matching behavior after reconciling main and branch evidence

For the current-main shared matcher and the public-provider branch projection, the end-to-end contract should be described as follows:

| Request shape | Shared matcher behavior | Remaining concern |
|---|---|---|
| No quantity or dates; unit only | Capacity constraint is not activated; unit is ignored | Unit-only filter is not a hard filter |
| Minimum quantity + unit, no dates | Numeric threshold and exact normalized unit are checked | Does not require ACTIVE status, availability state, freshness, validity or period |
| Minimum quantity, no unit, no dates | Numeric threshold only | Unit comparability is unproven |
| Complete date window + subject | Requires subject-bound ACTIVE, SELF_REPORTED, fresh/valid evidence, overlapping period and AVAILABLE/LIMITED state; checks quantity/unit when supplied | Period overlap is not full coverage |
| Incomplete/malformed date window | Fails closed | API/context normalization should preserve a clear validation error |
| Date window without product/capability subject | Fails closed | This is intentional protection against unbound capacity evidence |

The public Supplier Network store prefilter is not the final eligibility authority. The unified Discovery path subsequently invokes the shared matcher. Cross-layer tests must prove that the store prefilter is a safe superset and that the final result obeys the shared contract.

### L.5 Additional integration gap: consistency and evidence projection

The Phase 21.3 projection preserves `consistency` as CONSISTENT/CONFLICTING/UNKNOWN, but the shared Discovery matcher currently does not inspect a consistency field. The public supplier provider's capacity normalization also does not currently carry the Phase 21.3 projection as its canonical evidence object.

This does not mean every capacity row is inconsistent. It means the existing evidence contract has a dimension that is not yet connected to the matching decision. Before time-sensitive results are treated as reliable:
- Define whether CONFLICTING is a hard exclusion for a requested availability constraint.
- Define whether UNKNOWN consistency remains eligible but visibly qualified, or fails closed for a given constraint.
- Preserve the evidence object or equivalent fields through public Supplier Network and Logistics projections.
- Do not accept caller-supplied quality or consistency as proof of independent verification.

### L.6 Updated task sequence

1. Reuse the existing Phase 21.3 semantics and regression fixtures; do not invent another freshness vocabulary.
2. Decide consistency behavior for hard temporal eligibility.
3. Decide whether temporal matching requires full coverage or whether partial overlap can qualify with an explicit partial-coverage result.
4. Keep quantity-only declared-capacity semantics distinct from current availability; expose the distinction in result labels.
5. Keep exact normalized unit equality as the current safe bound; defer conversion pending a wider shared unit contract decision.
6. Correct unit-only filter metadata/behavior.
7. Prove public store prefilter parity with the shared matcher.
8. Add public provider + shared matcher + HTTP + browser regression coverage.

**Disposition:** MKT-DISC-03B should reuse Phase 21.3's existing evidence model and Discovery's existing matching engine. The remaining work is integration, consistency semantics and contract clarity—not new capacity authority, new evidence vocabulary or a duplicate matcher.

No runtime code changes or test executions were performed for this appendix.


### L.7 Current-source correction to the November 19 gap register

The November 19 composition/gap document is valuable prior evidence, but it is not current authority. Its statement that freshness fields are not carried into the inspected Supplier Network candidate path is now too broad for the current-main files reviewed here.

Current-main `backend/lib/discovery/supplier-network-provider.js` does carry `observedAt` and `validUntil` from the Supplier Network row into normalized capacity signals, derives `quality` as SELF_REPORTED when an observation timestamp exists (otherwise UNKNOWN), and supplies those signals to the shared matcher. For complete temporal requests, the matcher enforces those fields. The Logistics normalizer also preserves observation, validity and quality fields, and its regression exercises time-bound matching.

The precise remaining gap is therefore **not absence of all freshness enforcement**. It is that the Phase 21.3 projection is not the shared projection boundary, its richer consistency/provenance/freshness semantics are not uniformly composed, and the public Supplier Network provider branch requires its own cross-layer verification. The November document's integration status should be refreshed when that separate composition audit is next maintained.

This correction is based on source inspection only; no regression was executed during this audit.


---

## Appendix M — Public reference safety and evidence provenance audit (MKT-DISC-03C, 2026-12-28)

### M.1 Scope and source baseline

This appendix reviews the public Supplier Network provider proposed on the `marketplace/public-supplier-discovery` branch and compares its output with current-main evidence contracts. It is a source-level contract audit, not a penetration test or runtime verification.

Inspected source blobs:
- `backend/lib/discovery/public-supplier-network-provider.js` on `marketplace/public-supplier-discovery`, blob `f3065413876e0e41e6cd51599a553f0b944c31e3`.
- `backend/lib/store-sqlite.js` on `marketplace/public-supplier-discovery`, blob `b44df0aee55cb685c803656fe8f3b2fbb8ff5c12` (large file; this appendix does not claim a complete line-by-line schema trace from the fetched whole-file response).
- Current-main `backend/lib/discovery/matching-contract.js`, blob `84bfca8fb1ab66bb0aa637e2314272ce74d2e044`.
- Current-main `app/src/phase21-capacity-availability-evidence.js`, blob `ecf38e7da902c3f82d636eeb585d61c3c9412b31`.
- Current-main `PHASE18.7_IMPLEMENTATION_HANDOFF.md`, blob `162952837bf98e02a2c0fd109300f08fa164fe15`.
- Current-main `phase0/phase21.20-procurement-rfq-capacity-evidence-snapshot-regression.mjs`, blob `affafc38c967323327201aa429af87019b3e4364`.

The canonical supplier identity remains Organization. Supplier Network owns its profile, qualification and capacity evidence; Marketplace must not create a competing supplier identity authority.

### M.2 Public identifier findings and limits

The public provider's normalized result currently includes:
- `sourceEntityId: row.organizationId`;
- `organizationId: row.organizationId`;
- `organization.id: row.organizationId`;
- capacity `subjectId` copied from each signal.

The provider header says that it does not expose internal IDs for evidence, but these organization and subject identifiers are still present in the result. The capacity projection also omits a capacity-signal reference, while its subject identifier is retained.

The inspected Phase 18.7 handoff establishes Organization as canonical supplier identity and describes the Supplier Network profile as one row per Organization, with `organization_id` as the primary key. That establishes identity ownership, not a public-ID disclosure policy. The available source inspection does not conclusively classify every exposed identifier as sequential, opaque, globally stable, tenant-internal or already public. Do not label them safe or unsafe without tracing their schema generation, lifecycle and existing public-reference contract.

**Required decision:** public Discovery references must be opaque, authority-qualified, non-enumerable and stable for the intended reference lifetime. They must not reveal sequential database keys, tenant internals or private evidence identifiers. Where a canonical public Organization reference already exists, reuse it. Otherwise define a minimal mapping at the owning authority; do not expose raw storage keys merely because they are convenient.

### M.3 Evidence provenance and timestamp semantics

The public provider maps capacity fields including subject type/id, quantity, unit, period, availability, status, observedAt, validUntil and a derived quality label. It does not preserve the full Phase 21.3 evidence projection:
- capacity record reference;
- supplier and subject authority-qualified references;
- evaluation timestamp;
- derived freshness;
- consistency;
- structured provenance and metadata.

The Phase 21.3 projection is already the established vocabulary for these distinctions. It treats capacity period separately from evidence observation/validity, derives freshness only when observation, explicit validity and deterministic evaluation time exist, maps supplier declarations to SELF_REPORTED, preserves consistency, and remains a non-persistent projection. The public provider should reuse this contract or an equivalent pure shared projection, not create another freshness/provenance vocabulary.

The provider's profile evidence method reads `row.profile?.publishedAt` into an `observedAt` field. Profile publication time is not the observation time of a capacity signal, qualification, catalog listing or service-area assertion. In the normalized profile shape, `publishedAt` is not included. Until the provider invocation path and raw store projection are verified together, this value must be treated as unavailable/unknown—not as evidence observation time. Even if populated, it may only describe profile publication.

Required temporal distinctions:
- `publishedAt`: when a profile or public representation was published;
- `observedAt`: when a particular evidence assertion was observed/recorded;
- `validUntil`: evidence expiry/validity boundary;
- `periodStart/periodEnd`: the declared supply period;
- `evaluatedAt`: deterministic time at which matching evaluated the evidence.

Never substitute one for another or infer a default TTL.

### M.4 Field-level provenance and visibility

The public projection currently emits catalog entries, capabilities, service areas, capacity signals, commercial terms and qualifications as arrays of normalized values. Those values do not consistently carry their own source record reference, source revision, assertion actor/source, observation time, validity, evidence quality and visibility basis.

A single PUBLIC profile does not prove that every associated child record is public, verified or current. The store must enforce visibility separately for each child record before projection. Public visibility is a disclosure permission, not a verification result.

For each exposed evidence-bearing field or record, the target contract should identify, where applicable:
- owning authority and entity kind;
- opaque source reference and source revision/version;
- visibility decision/basis;
- assertedBy or source type (without leaking private actor identity);
- observedAt and validUntil;
- quality/provenance and consistency where the domain supports them;
- evaluatedAt for derived freshness;
- explicit UNKNOWN when a dimension is unavailable.

Do not expose private contact details, relationship state, internal trust evidence, verification documents, internal notes, raw evidence metadata or private actor identifiers. Qualification visibility must be checked per qualification; a public profile cannot override a PRIVATE or CONFIDENTIAL qualification.

### M.5 Existing regression leverage

The current-main Phase 21.20 Procurement RFQ capacity snapshot regression provides useful patterns:
- only buyer-visible capacity records are captured;
- PRIVATE evidence is excluded;
- client-supplied fake evidence is ignored;
- declared evidence is labelled SELF_REPORTED when observation evidence exists;
- legacy rows without observation time remain UNKNOWN;
- the captured evidence snapshot remains immutable after the supplier changes its declaration.

These are relevant reusable test patterns, not proof that the public Supplier Network provider currently passes the same cases. The regression exercises Procurement RFQ snapshot behavior, not the public provider's complete anonymous HTTP and browser path.

### M.6 Required regression matrix

Before treating the public provider as integration-ready, add or adapt tests for:

| Area | Required positive/negative cases |
|---|---|
| Identifier safety | Stable public ref resolves; raw sequential/internal key is absent; refs cannot enumerate another tenant's records |
| Organization authority | Organization remains canonical; no second supplier identity; organization linking is not inferred from display name/email |
| Capacity references | Public capacity reference is opaque and authority-qualified; subject reference is correctly typed and does not leak raw storage identifiers |
| Field visibility | PUBLIC child record included; NETWORK/RELATIONSHIP/PRIVATE/CONFIDENTIAL child record excluded even when parent profile is PUBLIC |
| Provenance | Each evidence-bearing child has source authority/reference and appropriate provenance; missing data remains UNKNOWN |
| Time semantics | Publication time never becomes capacity observedAt; observedAt, validUntil, period and evaluatedAt remain distinct |
| Freshness | Current, stale, future-observed, missing-observation and missing-validity cases fail or qualify according to Phase 21.3 semantics |
| Consistency | CONSISTENT, CONFLICTING and UNKNOWN are preserved; define and test the effect of CONFLICTING on hard temporal eligibility |
| Qualification | PUBLIC documented/verified claims remain distinct; expired, revoked, private and unverified qualifications are not presented as verified |
| Lifecycle | Unpublish, visibility downgrade, deletion and source revision change are reflected; cached projections cannot continue disclosing withdrawn data beyond the defined freshness policy |
| Isolation | Cross-tenant attempts cannot retrieve private records or correlate internal identifiers |
| End-to-end | Actual public provider output → unified matcher → anonymous HTTP response → #468 Requirement lookup → Android browser journey |

Tests must distinguish provider/store filtering from the final unified matching contract. Reuse Phase 19.7 matching fixtures and Phase 21.3 evidence fixtures; do not duplicate a second matching or evidence engine.

### M.7 Disposition and next bounded tasks

MKT-DISC-03C disposition:
1. **Do not expose raw storage identifiers by default.** Trace every identifier and adopt existing public references or define a narrow authority-owned opaque reference.
2. **Reuse Phase 21.3 evidence semantics.** Preserve capacity reference, subject/supplier authority, observation, validity, evaluation, quality, freshness, consistency and provenance.
3. **Separate profile publication from evidence observation.** A profile publication timestamp is not a capacity observation.
4. **Make provenance field/record-specific.** PUBLIC visibility is not proof of verification or freshness.
5. **Reuse existing visibility and snapshot regression patterns**, adding provider-specific public HTTP and browser coverage.
6. **Revalidate visibility and source lifecycle** at read/projection boundaries; define cache withdrawal/freshness behavior before introducing a persistent public read model.
7. **Do not add a new identity authority, evidence store, unit conversion engine or matching engine** to solve these projection gaps.

Recommended order:
- MKT-DISC-03C-1: trace ID generation and public-reference contracts across Organization, Supplier Network profile, capacity, catalog listing, capability, service-area and qualification records.
- MKT-DISC-03C-2: define the public evidence projection by reusing Phase 21.3 vocabulary and explicit UNKNOWN semantics.
- MKT-DISC-03C-3: align per-record visibility and lifecycle invalidation.
- MKT-DISC-03C-4: add provider-to-matcher and anonymous HTTP regression matrix.
- MKT-DISC-03C-5: verify the #468 Requirement lookup and mobile browser journey, including stale response and withdrawal cases.

No runtime code, schema, migration, authorization, permission, test, deployment or production changes were made. No tests or browser journeys were executed in this audit step. This appendix records source findings and bounded work only.


### M.8 MKT-DISC-03C-1 — Identifier generation and storage-key trace

This subsection resolves the identifier classification that was left open in M.2. It is based on schema and creation-path inspection on the public Supplier Network discovery branch, not a runtime database dump.

#### Organization identity

- Migration 6 defines `organizations.id TEXT PRIMARY KEY`.
- The tenant-to-Organization migration creates missing Organization IDs with `crypto.randomUUID()`, then stores the value in `tenants.organization_id`.
- Migration 30 defines `supplier_network_profiles.organization_id` as both the profile primary key and a foreign key to `organizations(id)`.
- The public supplier store query selects `sp.organization_id` and the provider emits it three times as `sourceEntityId`, `organizationId` and `organization.id`.

**Finding:** this is a UUID-backed internal primary key, not a sequential integer in the inspected creation path. It is nevertheless a storage/authority key, and no separate Marketplace-public Organization reference mapping or public-ID lifecycle contract was found in the targeted source search. Repetition in three output fields adds no distinct identity semantics.

#### Supplier Network child record identifiers

The inspected schema and write paths use text primary keys and generate new IDs with `crypto.randomUUID()` for:
- Catalog listing rows (`supplier_network_catalog_listings.id`);
- capability rows (`supplier_network_capabilities.id`);
- service-area rows (`supplier_network_service_areas.id`);
- capacity-signal rows (`supplier_network_capacity_signals.id`);
- commercial-term rows (`supplier_network_commercial_terms.id`);
- qualification rows (`supplier_network_qualifications.id`).

The public store projection internally selects several of these IDs. The public provider then omits the child row IDs for catalog listings, capabilities, service areas, capacity signals, commercial terms and qualifications. This is a positive minimization control. It does not remove the exposed organization key or the subject-reference issue below.

#### Catalog product identifiers

Migration 1 defines `catalog_products` with composite primary key `(chat_id, product_id)`. `product_id` is not generated by this table's schema; `saveCatalog()` accepts incoming product records and persists their supplied `id` as `product_id`.

The public provider emits catalog `productId`. Capacity signals can also carry `subjectId` for a PRODUCT subject, which resolves to this seller Catalog product key. Consequently, public output can disclose a seller-scoped Catalog identifier whose format and predictability are controlled by the caller/product integration, not by the UUID generation used for supplier child rows.

For CAPABILITY capacity subjects, `subjectId` refers to the capability row's UUID primary key. The provider emits capability `code` as a human/business-facing identifier but capacity `subjectId` remains the raw row key. This creates inconsistent reference semantics for the two supported subject types.

#### Per-type trace summary

| Identifier | Storage/generation evidence | Public provider output | Classification |
|---|---|---|---|
| Organization ID | Organization primary key; migration creates missing values with `crypto.randomUUID()` | `organizationId`, `organization.id`, `sourceEntityId` | Internal authority key exposed; UUID-backed, but no public-reference contract found |
| Catalog product ID | `catalog_products` composite key `(chat_id, product_id)`; supplied through Catalog input | Catalog `productId`; capacity PRODUCT `subjectId` | Seller-scoped caller-supplied key exposed |
| Supplier catalog-listing row ID | UUID primary key | Omitted by provider | Minimized in provider response |
| Capability row ID | UUID primary key | Omitted as a standalone field; may leak through capacity CAPABILITY `subjectId` | Indirect raw key exposure |
| Capability code | Supplier-defined normalized unique code per Organization | `code` | Business-facing code; uniqueness is organization-scoped, so it needs an organization-qualified reference |
| Service-area row ID | UUID primary key | Omitted | Minimized in provider response |
| Capacity-signal row ID | UUID primary key | Omitted | Minimized in provider response; no public evidence reference remains |
| Commercial-term row ID | UUID primary key | Omitted | Minimized in provider response |
| Qualification row ID | UUID primary key | Omitted | Minimized in provider response |

#### Revised conclusion

1. Do not describe the current output as leaking sequential numeric IDs; the inspected Organization and Supplier Network child IDs are UUID-backed.
2. Do classify Organization ID as an internal primary key being used as a public-facing reference without an explicit public contract.
3. Treat Catalog product IDs as potentially enumerable or caller-derived until their input conventions and public exposure requirements are explicitly governed.
4. Treat capacity `subjectId` as a polymorphic reference requiring type-aware resolution. It currently points to different key spaces for PRODUCT and CAPABILITY.
5. Preserve the positive control that child storage IDs are mostly omitted from the normalized public provider response, but add a stable public evidence reference before exposing capacity evidence as a durable object.
6. Do not invent a new identifier authority. First inspect whether the wider Commerce/Catalog/Organization contracts already provide suitable public references. If none exists, define an authority-owned opaque reference mapping with explicit stability, rotation, revocation, tenant isolation and lookup authorization semantics.

**Evidence sources:** `backend/lib/store-sqlite.js` on `marketplace/public-supplier-discovery`, blob `b44df0aee55cb685c803656fe8f3b2fbb8ff5c12`; `backend/lib/discovery/public-supplier-network-provider.js` on the same branch, blob `f3065413876e0e41e6cd51599a553f0b944c31e3`. Relevant definitions are migrations 1, 6, 30–36; `discoverSupplierNetworkWithVisibility()`; Organization migration creation; Supplier Network upsert paths; and the provider's `normalize()` projection.

This is a source-level trace. It does not establish that the current public HTTP endpoint is deployed or that every public response has been browser-verified.


---

## Appendix N — Existing Organization, Catalog and Commerce reference-contract reconciliation (MKT-DISC-03C-2, 2026-12-28)

### N.1 Scope and inspected source revisions

This appendix follows M.8 by checking whether current owner domains already expose a governed public reference that the public Supplier Network projection can reuse. It distinguishes persisted entity keys, API/provider identifiers, display codes, derived Discovery identifiers and provider-specific external references.

Inspected sources:

| Source | Revision | Relevant responsibility |
|---|---|---|
| `backend/lib/store-sqlite.js` on current `main` | blob `d605e67c52c571b1a574c13c9a633c35fde16dfa` | Organization migration/creation, Catalog key and save path, Marketplace search projection |
| `backend/lib/discovery/marketplace-product-provider.js` on current `main` | blob `0e8d29c633eb562ebc6eebd6eb5713b779222ae1` | Catalog-backed Marketplace result normalization and action affordances |
| `backend/lib/discovery/marketplace-organization-provider.js` on current `main` | blob `c53753f8fdca89a4daefd491036ec03b729d44a0` | Organization discovery projection |
| `backend/lib/discovery/supplier-network-provider.js` on current `main` | blob `a4f3be03aeb137d83c466a7d1deeecd8d3ac2a39` | Tenant-scoped Supplier Network projection |
| `backend/lib/discovery/provider-registry.js` on current `main` | blob `6dfe134e4340a33421cb30f3967af23babb01b36` | Provider registration and metadata |
| `backend/lib/discovery/unified-discovery.js` on current `main` | blob `436401c246aa2dae9b000bc9df49126b5585049d` | Provider federation, candidate normalization, matching/ranking |
| `backend/lib/discovery/public-supplier-network-provider.js` on `marketplace/public-supplier-discovery` | blob `f3065413876e0e41e6cd51599a553f0b944c31e3` | Proposed public supplier result and capacity projection |
| `backend/lib/store-sqlite.js` on `marketplace/public-supplier-discovery` | blob `b44df0aee55cb685c803656fe8f3b2fbb8ff5c12` | Proposed public supplier read path and per-record visibility filters |

The targeted code search did not find a general `publicId`, `public_id`, `publicReference` or `entityReference` contract. This is a bounded search result, not proof that no specialized public identifiers exist anywhere in the repository or external integrations.

### N.2 Reference taxonomy — what the inspected code actually has

| Domain/object | Existing identifier or reference | What it means | Public-reference disposition |
|---|---|---|---|
| Organization | `organizations.id`; created with `crypto.randomUUID()` for migrated tenants; canonical FK used by tenants and Supplier Network | Internal Organization authority/storage key | UUID format does not itself make it a governed public identifier. No separate public Organization reference was found in the inspected path. |
| Catalog Product/Service | Composite Catalog key `(chat_id, product_id)`; `saveCatalog()` persists caller-supplied `product.id` as `product_id` | Tenant-scoped canonical Catalog identity | Not globally unique by itself; caller-controlled format/predictability. Do not expose as a global public product ID. |
| Marketplace discovery item | `listing_id = ${chat_id}_${product_id}` in `searchMarketplaceListings()` | Derived composite identifier over tenant and Catalog key; no separate persisted Listing row is established by this path | Not a public Listing identity. It embeds the tenant key and Catalog key. |
| Marketplace provider product | `sourceEntityId = row.listing_id`; `productReference = { sellerId: row.seller_id, productId: row.item_id }` | Provider-specific source locator | Exposes the same derived tenant/Catalog identifiers in multiple shapes; not a governed cross-channel reference. |
| Marketplace organization | `sourceEntityId = row.id`, `organizationId = row.id`, `organization.id = row.id` | Organization primary key repeated in provider result | Repetition does not create a separate reference contract. |
| Supplier Network profile | `organization_id` is both profile primary key and FK to Organization | One Supplier Network profile per canonical Organization | Reuses Organization identity; no independent public profile ID. |
| Supplier Network child records | UUID primary keys for Catalog listing, capability, service area, capacity, commercial terms and qualification records | Owner-domain storage/CRUD identifiers | Existing CRUD IDs are not automatically safe or governed public references. Public projection should not expose them raw. |
| Supplier capability | Supplier-defined normalized `code`, unique within its Organization | Business-facing capability code | Useful display/semantic key only with its Organization context; not globally unique and not a substitute for row identity. |
| Capacity subject | `subjectType` + `subjectId`; PRODUCT points to seller Catalog `product_id`, CAPABILITY points to capability-row UUID | Polymorphic foreign reference | Type alone is insufficient for a public reference. It must be authority-qualified and resolved by its owner; raw `subjectId` must not be emitted publicly. |
| External payment reference | `external_reference` scoped by Organization and provider in Payment uniqueness rules | Provider transaction/deduplication reference | Domain- and provider-specific; not a generic public entity reference. |
| Discovery provider ID | e.g. `commerce.marketplace`, `commerce.organization`, `supplier-network.public` | Provider registration key/version | Identifies the provider, not an entity or source record. |
| Discovery candidate source locator | `sourceAuthority` + `sourceEntityId` | Informal provider result provenance/locator | Currently weakly typed; each provider chooses its own identifier semantics. |
| Derived Opportunity | Constructed from ranked candidates by the Opportunity model | Non-persistent derived match | Not a durable entity identity or transaction reference. |

### N.3 Important source-level implications

**Catalog and Marketplace.** The current Catalog table uses `(chat_id, product_id)` as its primary key. `saveCatalog()` accepts records with a supplied `id`; the Catalog store does not generate a globally unique Product ID. The Marketplace search projection synthesizes `listing_id` by concatenating `chat_id` and `product_id`, and returns `seller_id` and `item_id` separately. The product provider forwards these as `sourceEntityId`, `sellerId` and `productId`. This is a usable internal lookup tuple for the current implementation, not a safe public reference contract. It also reinforces the earlier conclusion that the current `marketplace_listed` flag-backed projection is not evidence of a Marketplace-owned persisted Listing lifecycle.

**Organization.** Organization is the canonical identity owner. Its UUID-backed primary key is referenced by tenant and Supplier Network records. The Marketplace organization provider currently places that internal key in `sourceEntityId`, `organizationId` and `organization.id`. No inspected contract establishes that this UUID is intended to be a public identifier, can be disclosed to anonymous clients, or has a public lifecycle/rotation policy.

**Supplier Network.** The public discovery store path explicitly selects only active, discoverable supplier participants with PUBLISHED profiles whose profile visibility is PUBLIC. It then independently filters Catalog listing, capability, service area, capacity, commercial term, qualification and trust records by their own visibility. This is an important disclosure control. It does not, however, turn the selected row IDs into public references. The public provider omits most child row IDs but emits Organization IDs and capacity `subjectId`. The latter is polymorphic and may identify either a Catalog product key or a capability-row UUID.

**Evidence timestamp correction.** The public supplier store query selects `p.published_at`, but constructs the returned `profile` object without a `publishedAt` property. The public provider's evidence method then reads `row.profile?.publishedAt`. On this inspected path that value is therefore absent, so the profile evidence `observedAt` resolves to null. Even if it were passed through, publication time would remain distinct from observation time for capacity, qualifications or other child evidence.

**Discovery envelope.** The registry validates provider functions and provider metadata but does not validate candidate identifier semantics. Unified Discovery combines provider-normalized candidate fields with `evidence` and `actions`, then matches/ranks them. It does not add a canonical authority-qualified entity reference, source revision or public-reference validation layer. Existing `sourceAuthority` + `sourceEntityId` is therefore provenance convention, not a complete interoperable reference contract.

### N.4 Decision — no universal ID platform and no premature public-ID migration

The evidence does **not** justify adding a universal identifier service, a new Marketplace identity authority, or a migration that replaces every existing domain key.

Adopt the following bounded rules:

1. **Keep canonical owner keys internal by default.** Organization, Catalog, Supplier Network and Commerce retain their current canonical keys and authority. A UUID, composite key or business code is not automatically public.
2. **Do not reuse the current Marketplace `listing_id` as a public Listing reference.** It is a derived `chat_id + product_id` composite, not a persisted Listing identity.
3. **Do not expose raw `organizationId`, `sellerId`, `productId`, capability row IDs or capacity `subjectId` from the public supplier projection.** Return public display data and a safe reference only where the consumer needs one.
4. **Do not mint durable references for every search result pre-emptively.** A result that is only displayed can remain a transient projection with provider/source provenance and no resolvable public entity reference.
5. **When a journey needs a durable cross-channel or partner reference, the owning authority defines it.** Prefer an existing owner-governed public reference if one is found. Otherwise create a narrow authority-owned opaque mapping for that entity kind, with explicit stability, collision resistance, rotation/revocation, tenant isolation, lookup authorization and lifecycle semantics.
6. **Resolve actions through the owner domain.** A reference is a locator, not authority. Every view, invitation, Proposal, Quote, checkout or other command must re-resolve the current entity and re-check visibility, participant authority, state and action preconditions server-side.
7. **Keep external references namespaced.** External partner identifiers must retain issuer/authority, tenant or represented-party scope, identifier type and source revision; never assume they are interchangeable with Sellify IDs.
8. **Keep evidence references separate from entity references.** An Organization/Product reference identifies the subject; an evidence reference identifies a particular assertion/snapshot. Do not use a subject key as evidence identity.
9. **Do not expose a raw capacity-signal row ID simply to make evidence traceable.** Until a durable evidence detail/verification journey requires stable resolution, expose a safe field-level provenance projection and explicit UNKNOWN values. If such a journey is required, Supplier Network should own the opaque evidence reference and its resolver.
10. **Do not treat provider result IDs, provider IDs, display names, vendor codes, capability codes or derived Opportunity IDs as interchangeable.**

### N.5 Minimal interoperable Discovery reference shape

For future typed Discovery contracts, use a small semantic envelope rather than a universal ID registry:

- `authority`: canonical owner domain, e.g. `organizations`, `catalog`, `supplier_network`, `commerce`, or a named external issuer.
- `entityKind`: owner-defined kind, e.g. Organization, Catalog Product, Offering Version, Supplier Capability, Capacity Evidence.
- `reference`: optional opaque owner-issued reference; absent when the result is display-only and no durable action needs it.
- `revision`: owner source revision/version when the source exposes one; otherwise UNKNOWN, not inferred from `updatedAt` or publication time.
- `provider` and `providerVersion`: adapter identity/version, separate from the owner authority and contract version.
- `visibility`: disclosure classification and audience basis, not proof of authorization or verification.
- `evidence[]`: independently authority-qualified assertion records with their own provenance and temporal semantics.
- `affordances[]`: semantic action kinds, owner authority, eligible channels and preconditions; execution always revalidates with the owner.

This is a proposed contract shape for later schema work, not an approved runtime API. It is compatible with the MKT-DISC-02 envelope proposal while clarifying that `source.entityReference` is optional and owner-issued rather than a forced universal identifier.

### N.6 Regression and validation implications

Add these cases to the existing MKT-DISC-02/03 regression plan; reuse Phase 19 matching and Phase 21 evidence fixtures rather than creating another identity or evidence engine:

- Marketplace Product reference never contains `chat_id` or a raw caller-supplied `product_id`.
- Marketplace listing discovery ID is not advertised as a durable/public Listing ID.
- Organization primary key is absent from anonymous public output unless/until an owner-governed public reference is explicitly approved.
- Supplier Network capability code is organization-qualified; capability row UUID is not public.
- Capacity `subjectType`/subject resolution is authority-qualified; raw `subjectId` is absent from public output.
- Evidence reference cannot be confused with subject reference; no evidence ID is fabricated when no resolvable owner reference exists.
- Public profile, child-record visibility, source status and lifecycle revocation are enforced on every public read/projection.
- `publishedAt` is never mapped to evidence `observedAt`; missing evidence observation/validity remains UNKNOWN.
- Discovery provider version, owner revision and contract version are distinct and tested independently.
- Any action submitted with an opaque reference re-resolves through the owner and rejects stale, revoked, hidden, cross-tenant or unauthorized targets.
- External partner references cannot be resolved outside their issuer/represented-party scope.

No source code, schema, migration, permissions, tests, runtime behavior, deployment or production changes are part of this appendix. No tests or browser journeys were executed.

### N.7 Updated next-step order

1. **MKT-DISC-03C-3:** finish public child-record visibility, unpublish/revocation and cache invalidation review; this is the next blocker because safe IDs do not compensate for a stale disclosure decision.
2. **MKT-DISC-02B:** settle the typed Discovery contract and compatibility strategy, preserving current #468 response compatibility until an explicit adapter/version transition is defined.
3. **MKT-DISC-02C:** map semantic affordances to owner-domain commands and correct the existing provider action mismatches; never execute raw provider-supplied paths as authority.
4. **MKT-DISC-03C-4:** add provider → matcher → anonymous HTTP identifier/provenance/visibility regressions.
5. **MKT-DISC-03C-5 / MKT-DISC-10:** verify the Requirement lookup and complete mobile browser journey, including withdrawal and stale-response cases.
6. **Only after a concrete consumer requires durable public references:** create a narrowly scoped reference contract at the owning authority. Do not start with a cross-platform identifier service.

**Disposition:** Reuse canonical Organization, Catalog, Supplier Network and Commerce authorities. Keep current internal keys and existing read paths. Adapt the Discovery envelope and public projections to distinguish owner references, provider locators, external identifiers and evidence provenance. Do not add a universal identity/reference subsystem.


---

## Appendix O — Public supplier visibility lifecycle, withdrawal and cache boundary (MKT-DISC-03C-3, 2026-12-28)

### O.1 Scope and source revisions

This is a source-level audit of the proposed public Supplier Network discovery path. It checks the full read eligibility chain, profile and child-record withdrawal controls, source revisions, HTTP cache behavior and provider registration. It does not claim a live anonymous endpoint or browser journey has been exercised.

| Source | Branch/blob |
|---|---|
| `backend/lib/store-sqlite.js` | `marketplace/public-supplier-discovery`, `b44df0aee55cb685c803656fe8f3b2fbb8ff5c12` |
| `backend/lib/discovery/public-supplier-network-provider.js` | `marketplace/public-supplier-discovery`, `f3065413876e0e41e6cd51599a553f0b944c31e3` |
| `backend/lib/discovery/index.js` | `marketplace/public-supplier-discovery`, `054c545129fcf8ba8252df8d88d27aebc95fed77` |
| `backend/server.js` | `marketplace/public-supplier-discovery`, `3a9eb659639604d015e1e9456aa5c04ccaf7dce5` |
| `backend/lib/http/response.js` | `marketplace/public-supplier-discovery`, `15bee45cfa55e9b110bceae871e7b6db2ce2dc27` |

### O.2 Positive controls — public read eligibility is layered

The public store path applies these checks before constructing a supplier candidate:

1. Supplier participant must be `ACTIVE` and `discoverable = 1`.
2. Supplier Network profile must be `PUBLISHED` and profile visibility exactly `PUBLIC`.
3. Each child collection is filtered independently for its own visibility exactly `PUBLIC` in public-only mode:
   - Supplier Network Catalog listings: `ACTIVE`;
   - capabilities: `ACTIVE`;
   - service areas: `ACTIVE`;
   - capacity signals: `ACTIVE`;
   - commercial terms: `ACTIVE`;
   - qualifications: `VERIFIED` or `DOCUMENTED`, plus not expired where `valid_until` is present.
4. Trust evidence is visibility-filtered in the store query, but the proposed public provider does not emit that trust evidence in its normalized public response.

This is a meaningful defense-in-depth pattern: a PUBLIC parent profile does not automatically make every child record public. The public-only predicate is exact equality, not a permissive fallback from NETWORK or RELATIONSHIP visibility.

The query executes against the current SQLite rows each time `discoverPublicSupplierNetwork()` is called. The inspected store path does not use a persisted Discovery index or an in-process result cache.

### O.3 Withdrawal and lifecycle behavior

The inspected write paths provide several immediate withdrawal mechanisms:

| Change | Source behavior | Expected effect on the next uncached read |
|---|---|---|
| Supplier participant becomes inactive | Public participant query requires `sp.status='ACTIVE'` | Supplier excluded |
| Supplier participant is no longer discoverable | Public participant query requires `sp.discoverable=1` | Supplier excluded |
| Profile moves to DRAFT or SUSPENDED | Public participant query requires `p.status='PUBLISHED'` | Supplier excluded |
| Profile visibility changes from PUBLIC | Public participant query requires `p.visibility='PUBLIC'` | Supplier excluded |
| Child visibility changes from PUBLIC | Each child list is filtered by exact PUBLIC visibility | That child record excluded |
| Child status becomes inactive | Each applicable child query requires ACTIVE status | That child record excluded |
| Qualification expires | Public qualification projection filters expired `valid_until` | Qualification excluded on subsequent evaluation |
| Qualification status ceases to be VERIFIED/DOCUMENTED | Qualification query constrains status | Qualification excluded |

Profile and child upsert paths update their version and `updated_at` fields; status transition helpers also increment version and write audit events. Profile publication and child status changes therefore have source-side lifecycle evidence.

**Important boundary:** this proves the source query's next-read filtering behavior, not immediate withdrawal from every HTTP cache, browser cache, CDN, partner copy or previously downloaded client data. No such end-to-end withdrawal guarantee was tested.

### O.4 Profile lifecycle inconsistency and publication timestamp semantics

The profile state machine permits DRAFT → PUBLISHED/SUSPENDED, PUBLISHED → DRAFT/SUSPENDED and SUSPENDED → DRAFT/PUBLISHED. Profile visibility can also be changed through the profile upsert path while the profile remains PUBLISHED; the public query then excludes it when visibility is no longer PUBLIC.

Two write paths handle `published_at` differently on republishing:

- `upsertSupplierNetworkProfile()` sets `published_at` to the current time when moving from a non-PUBLISHED state to PUBLISHED.
- `transitionSupplierNetworkProfile()` uses `COALESCE(published_at, now)`, which preserves an older publication timestamp when a previously published profile is republished after DRAFT or SUSPENDED.

This is a lifecycle consistency issue. It does not change the public query's current PUBLISHED filter, but it makes the meaning of `published_at` dependent on which command performed the transition. Resolve the semantics before treating it as a source revision, public cache validator or evidence timestamp.

The public store projection also constructs `profile` without `publishedAt`, even though the raw query selects `p.published_at`. The provider then reads `row.profile?.publishedAt`; therefore its profile evidence `observedAt` remains null on this path. Keep publication time, update time, evidence observation and evidence validity separate.

### O.5 Cache and stale-disclosure boundary

The inspected public Supplier Network path does not maintain a persisted search/read model or in-process candidate cache. This is positive: the next call to the store query re-evaluates participant, profile, child visibility/status and qualification expiry against current rows.

However, the shared HTTP `sendJSON()` helper in `backend/lib/http/response.js` sets content type, content length, request ID and CORS headers, but no `Cache-Control`, `Expires`, `ETag` or `Last-Modified` response header. The Discovery GET route uses this generic helper. Consequently, the source code does not define an explicit HTTP freshness or withdrawal policy for a public response. Actual browser/intermediary behavior depends on the client and caching infrastructure; do not claim that stale public responses are impossible.

The public provider also drops profile/child source versions and does not carry a stable source revision in the normalized public result. That prevents a future cache or client from reliably comparing an old projection with the current owner record.

**Recommended interim policy (not implemented):**
- Keep public supplier Discovery uncached at the application/read-model layer until scale and freshness evidence justify caching.
- Give anonymous public Discovery responses an explicit conservative HTTP cache policy; `Cache-Control: no-store` is the safest initial choice while withdrawal semantics are unverified.
- If a later measured need justifies caching, define maximum staleness, owner revision/ETag, invalidation triggers for every parent and child visibility/status transition, qualification expiry behavior, and a withdrawal propagation bound. Revalidate the current owner record before any action.
- Do not introduce a universal event bus or cache-invalidation platform solely for this path.

### O.6 Provider registration and anonymous-route boundary

The `marketplace/public-supplier-discovery` branch registers `supplier-network.public` in Discovery bootstrap as a separate provider. Its search method calls `discoverPublicSupplierNetwork()`, and its actions method returns an empty list.

The unified HTTP handler's authorization check is scoped to the exact tenant provider ID `supplier-network`. It does not treat `supplier-network.public` as tenant-scoped. That is consistent with the intended public provider boundary only because the public store path itself enforces exact PUBLIC profile and child visibility and the provider is read-only/no-actions. Do not merge the two provider IDs or infer that public provider results authorize any subsequent action.

The public provider is not in the default Discovery provider set; a caller must explicitly request it. This is a useful least-surprise control. The public branch's bootstrap includes the provider, while the earlier current-main bootstrap did not; integration must preserve the branch stack and ensure the endpoint and provider registration land together. This appendix does not assert that the branch is merged or deployed.

### O.7 Remaining gaps and regression requirements

| Priority | Gap | Required proof |
|---|---|---|
| P0 | Anonymous HTTP cache policy is unspecified | Assert explicit response cache headers for public Discovery; verify browser and intermediary behavior |
| P0 | Parent and child withdrawal propagation is not end-to-end verified | Change each visibility/status dimension, immediately repeat anonymous request, assert withdrawn fields disappear |
| P0 | Public result omits source revision/version | Verify source revisions can be propagated without exposing storage keys or private actor metadata |
| P1 | Profile republish timestamp differs by write path | Same lifecycle scenario through upsert and transition commands yields consistent publication semantics |
| P1 | Supplier participant deactivation/discoverability changes need public endpoint coverage | Verify next request excludes supplier |
| P1 | Qualification expiry uses wall-clock evaluation in store query | Boundary tests immediately before, at and after expiry; define timezone/invalid-date behavior |
| P1 | Trust evidence is queried but omitted by public provider | Preserve this privacy-minimizing behavior unless an explicit public trust-claim contract is approved |
| P1 | Public provider and anonymous route not runtime-verified | Exercise explicit provider allowlist, no tenant credentials, no actions and no leakage |
| P1 | Future caches could outlive source withdrawal | Define owner revision, invalidation and maximum staleness before cache/index implementation |

Test the whole path, not just store helpers: owner mutation → public provider → unified matching → anonymous HTTP response → #468 client result state → Android browser refresh. Include profile unpublish, profile visibility downgrade, child visibility downgrade, child deactivation, supplier participant suspension, qualification expiry, source update during an in-flight request and re-publication.

### O.8 Disposition and next bounded work

1. **Keep** the current layered server-side visibility/status filters; they are the right authority boundary and should not be duplicated in the browser as a security control.
2. **Adapt** publication timestamp semantics and carry safe source revision metadata separately from public entity references.
3. **Add** explicit conservative HTTP cache headers for public Discovery before exposing it as a dependable anonymous public channel.
4. **Verify** withdrawal behavior across the actual anonymous HTTP route and the #468 browser flow.
5. **Defer** persistent search caching/indexing until measured scale, latency or freshness needs justify it.
6. **Do not** introduce a new supplier identity, public visibility service, universal event bus or cache platform for this bounded problem.

**Disposition:** The source-side read filters are promising and independently applied, but the end-to-end public withdrawal contract is not yet proven. No runtime, schema, migration, auth, permission, test, deployment or production changes were made. No tests or browser journeys were executed in this audit step.


---

## Appendix P — Discovery contract reconciliation, action semantics and cross-experience leverage (MKT-DISC-02B / 02C, 2026-12-28)

### P.1 Scope and exact source revisions

This step reconciles the current-main Discovery Fabric envelope, provider contracts, Opportunity projection and real Marketplace route signatures against the proposed public-supplier Requirement consumer in PR #468. It identifies reusable contract seams and avoids creating a parallel search engine or action executor.

| Source | Revision | Evidence |
|---|---|---|
| `backend/lib/discovery/unified-discovery.js` | current main blob `436401c246aa2dae9b000bc9df49126b5585049d` | `UNIFIED_DISCOVERY_VERSION='1.0'`; sequential provider search; normalized candidates; match/rank/Opportunity composition |
| `backend/lib/discovery/provider-registry.js` | current main blob `6dfe134e4340a33421cb30f3967af23babb01b36` | Provider metadata/function validation, no candidate schema validation |
| `backend/lib/discovery/marketplace-product-provider.js` | current main blob `0e8d29c633eb562ebc6eebd6eb5713b779222ae1` | Catalog-backed product result and view/checkout actions |
| `backend/lib/discovery/marketplace-organization-provider.js` | current main blob `c53753f8fdca89a4daefd491036ec03b729d44a0` | Organization projection and generic view action |
| `backend/lib/discovery/supplier-network-provider.js` | current main blob `a4f3be03aeb137d83c466a7d1deeecd8d3ac2a39` | Tenant-scoped Supplier Network result and Procurement RFQ action |
| `backend/lib/discovery/opportunity-model.js` | current main blob `fcbb318c65f88073a67baa10d4993b45a9a49b23` | Derived Opportunity, stable hash and permissive action normalization |
| `backend/server.js` | current main blob `3a9eb659639604d015e1e9456aa5c04ccaf7dce5` | Unified Discovery authorization and actual Marketplace checkout request contract |
| PR #468 | head `e1c43d383581c345cf3c4d3c7cdfc72e0788be32` | Buyer Requirement local-draft consumer and explicit public-provider allowlist |

Main's Discovery source set is read-only composition. PR #468 is still a draft consumer of the proposed public provider stack, not a deployed/merged API consumer.

### P.2 Existing contract layers — useful foundations, incomplete composition

The implementation already has several distinct version/ownership seams:

- Provider registry metadata: `providerId`, provider `version`, `entityTypes`, `capabilities`, `filters`.
- Unified Discovery response: `discoveryVersion`, deterministic/AI/persistence flags, evaluation context, provider counts, candidates, Opportunities and execution boundary.
- Candidate: provider-specific `source`, `sourceAuthority`, `sourceEntityId`, `entityType`, domain-specific data, evidence, actions and match explanation.
- Opportunity: `opportunityVersion`, derived candidate summary, match explanation, evidence and actions.

These are useful beginnings, not four competing engines. Keep their roles separate, but add one explicit **Discovery contract version** that governs the interoperable envelope and discriminated candidate/action/evidence schemas. Provider version continues to mean adapter implementation/source behavior; owner revision means the underlying canonical record revision; Opportunity version governs the derived Opportunity representation. They are not interchangeable.

The registry currently validates provider declarations and required functions, but it does not validate provider output shape, entity-specific fields, evidence provenance, identifier semantics or action semantics. `unified-discovery.js` calls provider normalization and evidence/actions methods and composes their outputs without a schema boundary. A provider can therefore return structurally inconsistent candidates while still satisfying registry validation.

### P.3 Concrete action-contract mismatch — preserve owner commands, remove path-shaped authority

The current product provider emits:
- `view` → `GET /api/marketplace/search`, with a source entity ID;
- `checkout` → `POST /api/marketplace/checkout`, with `requires: { sellerId, productId }`.

The actual Marketplace checkout handler accepts a body with `items: [{ seller_id, item_id, qty }]` (plus optional buyer/customer, service delivery and idempotency context). It does not accept the provider's `requires` object as a checkout command. The current view route returns the Marketplace search collection; it is not a canonical product-detail route. Thus these are descriptive path hints, not complete, directly executable actions. No consumer/exploit was demonstrated; the risk is that a future consumer may mistake them for a complete owner command.

The Organization provider's `view` action also points to the generic Marketplace search route rather than an organization-specific detail contract. The tenant Supplier Network provider emits a Procurement RFQ path, but an RFQ requires Procurement-owned demand/authority/context and cannot be derived solely from a supplier candidate. The public supplier provider correctly emits no actions.

**Decision:** do not patch these by inventing new generic action endpoints. Replace path-shaped action metadata with semantic affordances. An affordance describes an action that may become available; it does not carry an arbitrary HTTP method/path and does not execute.

Proposed minimal affordance fields:
- `actionKind`: stable semantic intent, e.g. `VIEW_PRODUCT`, `START_CHECKOUT`, `VIEW_ORGANIZATION`, `INVITE_SUPPLIER`, `CREATE_PROCUREMENT_RFQ`, `REQUEST_COMMERCE_QUOTE`.
- `ownerAuthority`: canonical domain that owns the command/read.
- `target`: typed owner entity reference, optional when only display is supported.
- `eligibleExperiences` / `eligibleChannels`: advisory compatibility, never permission.
- `preconditions[]`: explicit `SATISFIED`, `UNSATISFIED` or `UNKNOWN`, with evidence references and reason codes.
- `requiredContext[]`: context that must be collected from the participant or owning workflow; do not fabricate it from candidate data.
- `revalidation`: owner must re-resolve current target, state, visibility and authority on action initiation.
- `executionMode`: `NAVIGATE`, `PREPARE` or `REQUEST_OWNER_COMMAND`; no Discovery execution mode.

A consumer maps a semantic affordance to a known, locally registered owner-domain application contract. It must not execute a provider-supplied path, method, body or URL. This also avoids the existing normalizer's weak path check (`startsWith('/')` permits protocol-relative `//host/path` strings); no active path execution was found in the inspected Opportunity builder, so this is contract hardening, not a demonstrated vulnerability.

### P.4 Partial federation and freshness — reuse provider boundaries, do not let one outage erase all discovery

Current `discoverUnified()` iterates selected providers sequentially and awaits each search. If one provider throws, the whole request fails; no per-provider `SUCCESS`, `PARTIAL`, `UNAVAILABLE`, `TIMED_OUT` or `NOT_REQUESTED` result is returned. Provider counts are only emitted for providers that completed. This is a cross-network availability weakness as the number of independent providers grows.

A future bounded improvement should preserve the provider registry and add:
- per-provider execution status and elapsed time;
- bounded timeout and cancellation behavior;
- explicit partial-result policy;
- provider error classification without leaking internal exception details;
- candidate provenance linking each result to the provider execution status;
- deterministic ordering/ranking for the successful candidate set;
- a clear distinction between zero matches and provider unavailable.

Do not introduce a universal event bus, workflow engine or distributed orchestration platform. The existing synchronous request composition can evolve incrementally. Do not parallelize provider calls until timeout, resource and deterministic result-order semantics are specified and tested.

Freshness remains distinct from provider success. Current Marketplace Product and Organization evidence use `observedAt: null`; provider `version` is not record revision. Missing source timestamps must remain UNKNOWN. Do not infer freshness from provider version, publication time or current request evaluation time.

### P.5 Buyer Requirement compatibility and progressive contract adoption

PR #468 currently consumes the legacy candidate fields `entityType`, `source`, `profile`, `organization`, `catalog`, `capabilities`, `serviceAreas` and `availability`. It sends a GET request with explicit providers `commerce.marketplace,commerce.organization,supplier-network.public`, searches only the Requirement's `need` text, and keeps results transient in UI state.

Preserve this behavior while introducing a typed contract through a compatibility boundary:

1. Add schema validation around provider outputs and the unified response without immediately removing legacy fields.
2. Introduce an explicit `contractVersion` and typed `kind` discriminator; preserve existing provider `version` values.
3. Define per-kind data schemas for `marketplace_product`, `seller_organization` and `supplier`; do not flatten them into one universal entity.
4. Define evidence and affordance schemas once and reuse them across all kinds.
5. Provide a legacy response adapter for #468 until the client has an explicit versioned migration.
6. Reject unknown contract versions and malformed owner/action references safely; do not silently coerce UNKNOWN into success.
7. Add compatibility tests proving the old consumer remains valid during the transition, then separately validate the typed consumer before deprecating any legacy fields.

Use the existing provider registry, Discovery Fabric, shared matching/ranking and Opportunity model. Do not create a second public search API, a Marketplace-only supplier matcher or a separate partner Discovery engine.

### P.6 Cross-experience and network leverage map

| Shared contract/capability | Public Marketplace | Seller Center / independent seller | Business Workspace | Partner / external channel |
|---|---|---|---|---|
| Typed Discovery envelope | Find products, sellers and public suppliers | Discover buyer Requirements/invitations and permitted market opportunities | Find organizations, suppliers, capabilities and operational options | Consume versioned provider results without internal DB knowledge |
| Owner-qualified references | Open a specific public product/seller when supported | Resolve seller-owned offer and participation context | Navigate to canonical Organization/Catalog/Offering records | Stable external contract references with issuer/tenant scope |
| Evidence and freshness | Distinguish public claims, self-reported capacity, availability and trust | Correct/update seller-authored evidence and publication status | Compare evidence and source validity without treating projections as authority | Preserve issuer, revision, observation and applicability |
| Semantic affordances | Prepare checkout or Requirement; request owner action only when eligible | Respond, clarify or update only under seller authority | Start procurement/quote workflows with correct domain context | Map to explicit partner contract/authorization, not guessed paths |
| Partial provider status | Keep Marketplace usable when one source is down | Explain which discovery feeds are unavailable | Preserve usable candidates and show degraded source status | Isolate provider outages and retry per integration |
| Local-first preparation | Save buyer Requirement before identity/durable submission | Prepare seller responses without forced Workspace adoption | Prepare sourcing and comparison work with honest sync status | Queue only when partner contract supports idempotent replay |
| Shared matching/evidence vocabulary | Compare offers and sourcing candidates | Publish structured capability/capacity evidence | Reuse matching in Procurement/Logistics where semantics align | Exchange typed constraints and evidence, not proprietary UI payloads |

This is **one Discovery capability with different consumer experiences**, not one shared screen. It leverages existing Catalog, Organization, Supplier Network, Procurement, Pricing, Commerce Quote, Payment and Logistics authorities while preserving their lifecycles.

### P.7 Additional leverage opportunities and guardrails

1. **Contract once, validate at every boundary.** Reuse JSON Schema/OpenAPI or an equivalent runtime validator at provider registration/output, federation response, client adapter and partner boundary. Choose the schema technology after checking existing repository dependencies; do not add a second schema framework by default.
2. **Use semantic affordances as a bridge to owner commands.** This gives web, PWA, mobile, POS and partners the same meaning while each experience selects its own interaction. It also prevents path-shaped provider metadata from becoming a shadow command API.
3. **Reuse evidence vocabulary, not evidence authority.** Phase 21.3 freshness/consistency and Phase 19 matching semantics can be shared; Supplier Network still owns its declarations, Logistics its provider suitability, Commerce its price/Quote and Payment its financial evidence.
4. **Treat provider health as part of the buyer/seller experience.** Distinguish no results from partial or unavailable sources. A missing supplier feed must not be rendered as proof that no supplier exists.
5. **Use local-first state only for preparation.** #465/#468 drafts can remain device-local. Durable Requirements, Invitations, Proposals and Quote handoff still require their own owner identity, authorization, lifecycle and replay contracts.
6. **Measure before adding a search index or real-time transport.** Capture query latency, provider latency/error rate, candidate yield, no-result recovery, Requirement-to-Quote conversion and source freshness. Add persistent search/read models or streaming only when measured requirements justify them.
7. **Make one regression matrix portable across experiences.** Contract, provenance, authorization, privacy, partial failure, stale data, offline/replay and owner-command tests should be reusable with different channel adapters. Browser journeys remain experience-specific.
8. **Keep AI optional.** Typed evidence and semantic actions create future compatibility for assistive/generative experiences, but the current deterministic Discovery path and human approval remain the operating model.

### P.8 Updated bounded task sequence

| Order | Task | Output / completion evidence | Gate |
|---|---|---|---|
| 1 | MKT-DISC-02B-1 | Versioned Discovery envelope and per-kind/evidence/affordance schemas; exact legacy compatibility map for #468 | Contract decision |
| 2 | MKT-DISC-02B-2 | Runtime validation and negative fixtures at provider/federation boundary; no new schema dependency without justification | Contract tests |
| 3 | MKT-DISC-02C-1 | Semantic affordance catalogue mapped to existing owner commands; mark unsupported routes as display-only/no action | Owner contract review |
| 4 | MKT-DISC-02D-1 | Evidence/source revision mapping for Organization, Catalog, Supplier Network and Phase 21.3; UNKNOWN preserved | Provenance review |
| 5 | MKT-DISC-02E-1 | Partial provider status/timeout/failure contract and deterministic composition policy | Reliability review |
| 6 | MKT-DISC-03C-4 | Public HTTP regressions for identifier, evidence, visibility, withdrawal and cache headers | Public privacy gate |
| 7 | MKT-DISC-03C-5 / MKT-DISC-10 | Android-accessible Marketplace buyer journey: browse → local Requirement → public supplier discovery → truthful unavailable/stale/withdrawn states | Experience gate |
| 8 | MKT-DISC-04 | Reconcile Requirement/Invitation/Proposal/Clarification contract with #488 and identity pause | Lifecycle/policy gate |
| 9 | MKT-DISC-08 | Explicit Proposal → Commerce Quote owner handoff with preflight and preserved commercial snapshot | Commerce gate |
| 10 | MKT-DISC-09 | Measure discovery quality/latency/freshness before considering index, cache or streaming | Scale gate |

**No task above authorizes implementation.** Each implementation package still requires exact base SHA, branch ancestry, files/contracts, non-goals, threat cases, tests, acceptance criteria and a separately authorized start.

### P.9 Disposition

- **Keep:** one federated Discovery Fabric, current provider registry, canonical owner domains, deterministic shared matcher/ranker, derived non-persistent Opportunity model, and explicit provider allowlists.
- **Reuse:** evidence vocabulary, provider metadata, local-first draft storage, Phase 21.3 evidence semantics, shared UI/design tokens and owner-domain commands.
- **Adapt:** versioned schema validation, typed result kinds, owner-qualified optional references, semantic affordances, per-provider health/freshness, compatibility adapter for #468.
- **Correct before exposing actions:** checkout action contract, generic Organization view route and tenant Supplier Network RFQ preconditions.
- **Defer:** universal identifier registry, duplicate search engine, microservices, persistent search index, universal streaming/event bus, unrestricted SDUI and AI/agent execution.
- **No change:** #468 remains a read-only public discovery consumer; no durable Requirement or seller action is implied by its local draft matching.

This appendix is documentation-only. No runtime code, schemas, migrations, permissions, tests, deployment or production changes were made. No tests or browser journeys were executed.


---

## Appendix Q — MKT-DISC-02B-1: Versioned Discovery envelope and typed compatibility contract

**Audit date:** 2026-12-28  
**Disposition:** Contract decision proposal; documentation-only.  
**Scope:** Existing live Discovery result kinds and the exact legacy consumer used by PR #468. This appendix does not authorize runtime implementation, dependency changes, schema files, tests, migrations, permissions, deployment or merging.

### Q.1 Evidence baseline and source revisions

This decision is grounded in the following exact source revisions:

| Source | Revision | Finding used |
|---|---|---|
| `backend/lib/discovery/unified-discovery.js` on `main` | `436401c246aa2dae9b000bc9df49126b5585049d` | Response currently exposes `discoveryVersion: "1.0"`, context, provider summaries, candidates, opportunities and non-execution flags. Providers are awaited sequentially; a provider exception aborts composition. |
| `backend/lib/discovery/provider-registry.js` on `main` | `6dfe134e4340a33421cb30f3967af23babb01b36` | Registration validates provider metadata and required functions, not normalized candidate/evidence/action payloads. |
| `backend/lib/discovery/marketplace-product-provider.js` on `main` | `0e8d29c633eb562ebc6eebd6eb5713b779222ae1` | Product candidate contains seller/product/listing identifiers, nullable availability and raw path-shaped `view`/`checkout` actions. |
| `backend/lib/discovery/marketplace-organization-provider.js` on `main` | `c53753f8fdca89a4daefd491036ec03b729d44a0` | Organization candidate exposes raw organization ID and generic Marketplace search path as its `view` action; observation time is null. |
| `backend/lib/discovery/supplier-network-provider.js` on `main` | `a4f3be03aeb137d83c466a7d1deeecd8d3ac2a39` | Tenant-scoped supplier candidate carries capacity, qualification and trust projections plus raw route/method actions. Capacity evidence is normalized as declared/self-reported or unknown. |
| `backend/lib/discovery/public-supplier-network-provider.js` on `marketplace/public-supplier-discovery` | `f3065413876e0e41e6cd51599a553f0b944c31e3` | Public provider emits an explicit public field projection and no actions; it still exposes raw source/organization identifiers and capacity subject IDs in candidate data. |
| PR #468 buyer consumer branch | `e1c43d383581c345cf3c4d3c7cdfc72e0788be32` | Consumer filters legacy `entityType === "supplier"` and `source === "supplier-network.public"`, then reads `profile`, `organization`, `catalog`, `capabilities`, and `serviceAreas`. Results remain transient in browser state. |
| Root `package.json` on `main` | `7369e30b194a7c34e8b48c743ce689145187b19b` | No runtime dependencies declared; Playwright is a development dependency. |
| `backend/package.json` on `main` | `4c0f3ebd37eb7d2dd4ee1fd86704fc078b984fce` | Backend explicitly declares zero external dependencies. |

PR #495 current branch head at this inspection: `404c8c0f762e7c7aab4ee7962440ece80dcd69f0`; base `main`: `56ce6332571670af1a42bc9bf952aa28dac81014`. PR #495 is open, draft and currently reported mergeable. No rebase or merge was performed.

### Q.2 Contract decision

Adopt a **versioned Discovery envelope with typed candidate kinds, field-level evidence and semantic affordances** as the target contract. Keep the current `discoveryVersion` field during compatibility; add a separate `contractVersion`. These versions have different meanings:

- `contractVersion`: shape and semantics of the consumer-facing envelope.
- `discoveryVersion`: existing Discovery engine behavior/version; retain for legacy consumers.
- `providerVersion`: provider implementation contract version.
- `sourceRevision`: revision supplied by the authoritative owner, when that owner can provide one. It is not interchangeable with provider version or observation time.
- `evaluatedAt`: time this Discovery evaluation ran. It does not prove source freshness.

Initial contract version: `1.0`. A breaking field meaning, required-field change or incompatible candidate shape requires a new major contract version. Additive optional fields may remain within the same major version only when consumers are required to ignore unknown optional fields. Unknown major versions must be rejected or handled by an explicit compatibility adapter; never guess.

The envelope is a read-only projection. It does not create identity, authority, listing publication, supplier qualification, availability, reservations, commercial commitments, Quotes, Orders, Payments or operational state.

### Q.3 Envelope shape

The following is the normative conceptual shape; it is not a claim that current runtime already emits it:

```json
{
  "contractVersion": "1.0",
  "discoveryVersion": "1.0",
  "evaluatedAt": "2026-12-28T00:00:00.000Z",
  "context": {},
  "providers": [
    {
      "providerId": "supplier-network.public",
      "providerVersion": "1.0",
      "candidateCount": 1
    }
  ],
  "candidates": [
    {
      "kind": "PUBLIC_SUPPLIER",
      "authority": "supplier_network",
      "provider": "supplier-network.public",
      "visibility": "PUBLIC",
      "entityReference": null,
      "sourceRevision": null,
      "data": {},
      "evidence": [],
      "match": {},
      "affordances": []
    }
  ],
  "opportunities": [],
  "execution": {
    "actionsExecuted": false,
    "ownerRevalidationRequired": true
  }
}
```

Rules:
- `entityReference` is optional and null until the owning authority issues a stable, audience-safe reference. Do not synthesize one from a database key, tenant ID, Catalog product ID, listing ID, capability row ID or capacity subject ID.
- `sourceRevision` is optional and null/unknown where the owner does not expose a trustworthy revision. Do not substitute `publishedAt`, `observedAt`, provider version or evaluation time.
- `visibility` is a projection classification (`PUBLIC`, `TENANT`, or `RESTRICTED`); it is not authorization. Every request and every owner action still performs server-side authorization.
- `data` is selected by `kind`; no untyped arbitrary payload is accepted.
- `match` is an explanation/projection only. It is not a feasibility, availability or award decision.
- The current `opportunities` output remains a derived non-persistent projection. It is not an independent lifecycle or authority.
- Provider summaries retain current fields. Per-provider status/timeout semantics are a later MKT-DISC-02E decision, not silently invented here.

### Q.4 Initial typed candidate kinds

Only kinds already evidenced by current provider implementations are in scope:

| Kind | Provider | Visibility | Typed data projection | Explicit exclusions |
|---|---|---|---|---|
| `MARKETPLACE_PRODUCT` | `commerce.marketplace` | Public only when the underlying Listing/publication contract says so | Display title, seller display name, commercial price/currency, availability state (`AVAILABLE`, `UNAVAILABLE`, `UNKNOWN`) and assessed flag | No raw seller ID, product ID, synthesized listing ID, checkout authority or assumed availability |
| `SELLER_ORGANIZATION` | `commerce.organization` | Public discovery projection | Display name, country/currency/timezone when public, marketplace presence count | No raw Organization UUID, representative tenant ID or assumption that a public profile proves seller qualification |
| `TENANT_SUPPLIER` | `supplier-network` | Tenant-scoped; requires existing tenant authorization | Existing supplier profile/catalog/capability summaries and declared capacity/qualification projections appropriate to that tenant | No cross-tenant exposure; no self-asserted verification; no automatic RFQ/Quote authority |
| `PUBLIC_SUPPLIER` | `supplier-network.public` | Public only after all existing participant/profile/child visibility and lifecycle filters pass | Public profile, public Catalog summaries, capabilities, service areas, declared capacity and public qualification summary | No private contact/relationship/trust evidence, raw storage identifiers, action execution, operational availability or commitment |

Candidate-specific `data` fields must be explicitly allowlisted. A provider cannot widen its public projection by adding arbitrary fields to a row. Unknown `kind` values are rejected by a version-1.0 consumer; a later kind is introduced through an explicit contract revision and compatibility test.

For the public supplier projection, retain the truth labels already established in the provider: declared capacity is not operational availability; operational availability remains `UNASSESSED` unless an authoritative assessment exists; commitment remains false unless a separate owner-controlled commitment exists. Qualification status and evidence quality remain distinct.

### Q.5 Evidence contract

Evidence is a separate record from the candidate/entity reference. Each evidence record describes a bounded claim and its provenance:

| Field | Requirement |
|---|---|
| `claimType` | Required controlled vocabulary, e.g. `PUBLIC_PROFILE`, `MARKETPLACE_PRESENCE`, `DECLARED_CAPACITY`, `QUALIFICATION`, `AVAILABILITY_ASSESSMENT`. |
| `authority` | Required owner authority that issued or maintains the claim. |
| `subjectReference` | Optional owner-issued safe reference to the subject; never a raw database key. |
| `evidenceReference` | Optional owner-issued safe reference to the evidence record; distinct from subject reference. |
| `value` | Narrow claim value or safe summary, not an unrestricted source row. |
| `quality` | One of `VERIFIED`, `DOCUMENTED`, `SELF_REPORTED`, `OBSERVED`, `UNKNOWN`; only the issuing authority may assign its meaning. |
| `visibility` | Required evidence-level visibility; a public candidate does not make every evidence record public. |
| `observedAt` | ISO timestamp or null/unknown. Never infer from publication time. |
| `validUntil` | ISO timestamp or null/unknown. Do not invent TTLs. |
| `sourceRevision` | Owner revision or null/unknown. |
| `provenance` | Required source/issuer and method/context where available; no client-supplied proof accepted as authority. |

Evidence quality, freshness, validity, consistency and commercial authority are independent dimensions. Missing data maps to `UNKNOWN`, not success. A supplier declaration cannot be upgraded to verified by Discovery. Conflicting evidence must remain visible as conflict or be excluded according to the owner-approved rule; it must not be silently averaged or overwritten. The Phase 21.3 projection vocabulary is reusable, but its semantics and owner authority remain intact.

### Q.6 Semantic affordance contract

Replace raw provider-supplied `method`, `path`, arbitrary URL, request body and `requires` objects with semantic affordances:

```json
{
  "kind": "VIEW_ENTITY",
  "ownerAuthority": "commerce",
  "target": null,
  "eligibleExperiences": ["PUBLIC_MARKETPLACE"],
  "precondition": "UNKNOWN",
  "requiredContext": [],
  "executionMode": "NAVIGATE",
  "ownerRevalidation": true
}
```

Allowed precondition values: `SATISFIED`, `UNSATISFIED`, `UNKNOWN`. Allowed execution modes: `NAVIGATE`, `PREPARE_LOCAL`, `REQUEST_OWNER_COMMAND`. The Discovery layer never executes an affordance. A trusted consumer maps a known semantic kind to a known owner contract; the owner re-resolves target, participant, scope, current state and authorization at execution time.

Initial affordance dispositions from current source:

| Existing provider action | Contract disposition |
|---|---|
| Product `view` → generic `/api/marketplace/search` | Display-only until a canonical item detail/read contract is identified. |
| Product `checkout` → `/api/marketplace/checkout` with seller/product `requires` | Do not expose as executable. The provider's required fields do not match the complete checkout command context; map only after exact owner-command contract and preconditions are established. |
| Organization `view` → generic Marketplace search | Display-only until a specific organization detail contract exists. |
| Tenant supplier `view-supplier-network` | Do not expose as a public action; requires tenant-scoped consumer and owner authorization mapping. |
| Tenant supplier `request-quote` → Procurement RFQ route | Not a generic Marketplace affordance. Requires Procurement-owned Demand/RFQ context and authorized actor; preserve Procurement lifecycle. |
| Public supplier actions | Empty. Preserve this property. |

This is not an instruction to add new owner commands or route handlers. Unknown affordance kinds are non-executable and must not fall back to arbitrary URLs.

### Q.7 Exact PR #468 legacy compatibility map

PR #468 consumes the following legacy fields:

| Legacy field read by #468 | Typed contract mapping | Compatibility rule |
|---|---|---|
| `entityType === "supplier"` | `kind === "PUBLIC_SUPPLIER"` | Adapter emits legacy discriminator only for this kind. |
| `source === "supplier-network.public"` | `provider === "supplier-network.public"` | Preserve exact provider identity in adapter; do not match tenant supplier results. |
| `profile.displayName`, `profile.description` | `data.profile` | Preserve public-safe strings and escaping. |
| `organization.name` | `data.displayName` / `data.organizationDisplayName` | Display only; no raw Organization ID. |
| `catalog[].productName` | `data.catalog[].displayName` | Public-safe product display summary only. |
| `capabilities[].name` | `data.capabilities[].displayName` | Public-safe capability summary; code/reference exposure needs separate decision. |
| `serviceAreas[]` | `data.serviceAreas[]` | Preserve public display labels/areas only. |
| `availability` | typed declared-capacity and operational-availability fields | Preserve `UNASSESSED` and non-commitment semantics; never coerce unknown to available. |

Compatibility implementation must be an explicit adapter, not permanent duplication of two competing contracts. Until the adapter is implemented and the consumer regression passes, #468 remains on its current legacy fields. Do not change #468 in this documentation task. Do not persist its transient results or attach them to local drafts.

### Q.8 Validation and compatibility policy

The contract must be validated at these boundaries:

1. **Provider output:** validate each normalized candidate, evidence record and affordance before federation. Reject malformed types, unknown kind, oversized arrays/strings, unsafe identifiers and disallowed fields. Do not trust provider metadata validation as payload validation.
2. **Federated envelope:** validate the final envelope, contract version, provider summaries, counts and candidate-kind consistency before HTTP serialization.
3. **Consumer adapter:** validate the declared version and candidate kind before mapping. Unknown major version or malformed candidate becomes a controlled unavailable/unsupported result, not a guessed shape.
4. **Partner/API boundary:** publish the same versioned contract only after authentication, participant authority, visibility and rate/size controls are defined. A public schema is not permission to query private data.

Repository dependency decision: **do not add a schema package as part of this audit.** The inspected backend package explicitly has zero external dependencies, and root package declares no runtime dependencies. First specify a small, explicit, dependency-free validator contract and negative fixtures; if external partner tooling later requires JSON Schema/OpenAPI, evaluate one canonical generated/published schema rather than introducing competing runtime frameworks. This is a decision against an unsubstantiated dependency, not a claim that current runtime validation already exists.

Validation must reject:
- raw internal IDs or unapproved references in public projections;
- evidence whose visibility exceeds the candidate/request audience;
- missing or malformed timestamps represented as fresh/verified;
- `UNKNOWN` coerced to true/available/eligible;
- unsupported or unknown major contract versions;
- provider-supplied paths, methods, arbitrary URLs or executable payloads;
- candidate kind/provider mismatches;
- oversized nested arrays/strings and unexpected sensitive fields;
- a public supplier result carrying actions;
- malformed evidence quality or provenance;
- an affordance whose target/owner authority does not match its declared kind.

### Q.9 Reusable regression matrix

The later implementation task must add fixtures for:

- one valid fixture per four current kinds;
- each required field missing, wrong primitive type, invalid enum and malformed nested object;
- kind/provider mismatch and unknown provider/kind;
- old legacy response adapted to version 1.0 and round-trip assertions for every #468 field;
- unknown major version rejection and additive unknown optional field behavior;
- null/unknown source revision, observation and validity timestamps;
- publication timestamp never substituted for evidence observation time;
- public vs tenant/restricted evidence visibility;
- no raw Organization UUID, seller/tenant ID, Catalog product ID, synthesized listing ID, capability row ID or capacity subject ID in public output;
- no action on public supplier;
- raw route/method injection and protocol-relative URL rejection;
- unsupported checkout/view/RFQ affordances remain display-only;
- declared capacity never becomes operational availability or commitment;
- HTML-sensitive supplier text remains safely escaped by the UI adapter;
- local Requirement remains unchanged when validation or discovery fails.

Reuse existing Phase 21.3 and Discovery matcher fixtures where they cover the same evidence/matching semantics; add only boundary-specific cases. This matrix is a specification, not test evidence: no tests were run for this appendix.

### Q.10 Cross-experience and channel leverage

One contract can serve multiple purpose-built experiences without forcing a shared screen or a shared lifecycle:

- **Public Marketplace:** public typed candidates, truthful availability/freshness and local Requirement preparation.
- **Seller Center:** own seller's listing/profile/capability evidence and publication status, with seller-authorized actions resolved by Marketplace/Supplier Network owners.
- **Business Workspace:** tenant-scoped suppliers, Catalog/Offering/Procurement evidence and authorized internal workflows.
- **Partner interfaces/API:** versioned envelope, safe references, provenance and explicit partner authority; never API-key-only business authority.
- **PWA/offline:** cache only permitted read projections under an explicit freshness policy; local drafts remain preparation, not durable commitments.
- **POS/embedded/other channels:** consumer-specific presentation maps semantic affordances to channel capabilities; no channel may bypass owner revalidation.

The leverage is a shared contract and regression suite, not one universal UI. Stable components, reactive/local-first preparation, validated server projections and workflow-controlled owner commands remain composed according to task, participant, risk and connectivity. No unrestricted SDUI, universal event bus, persistent search index or agent runtime is introduced.

### Q.11 Bounded follow-on tasks

| Order | Task | Completion evidence | Stop condition |
|---|---|---|---|
| 1 | MKT-DISC-02B-2 | Dependency-free provider/envelope validators and negative fixtures on exact current main; explicit size and privacy limits | Stop if validation requires changing authority ownership or public visibility policy |
| 2 | MKT-DISC-02B-3 | Legacy-to-typed adapter with exact #468 field parity and old/new contract fixtures | Do not alter #468 until adapter and consumer regression are independently validated |
| 3 | MKT-DISC-02C-1 | Semantic affordance catalogue and owner-command mapping | No action exposed without exact owner contract and authority review |
| 4 | MKT-DISC-02D-1 | Owner source-revision and evidence mapping | Keep null/UNKNOWN where owner source cannot prove it |
| 5 | MKT-DISC-02E-1 | Provider partial-failure, timeout and deterministic aggregation policy | Do not change sequential composition until failure semantics and cancellation are tested |
| 6 | MKT-DISC-03C-4 | Public HTTP identifier, evidence, visibility, withdrawal and cache regressions | No public release without withdrawal bound and privacy proof |

Each is a separate implementation-ready package only after exact base/branch, files, tests, threat cases, acceptance criteria and authorization are supplied. This appendix itself makes no implementation authorization.

### Q.12 Decision summary

- **Keep:** one federated Discovery Fabric, existing provider owners, deterministic matching/ranking, transient local Requirement preparation, explicit public supplier provider and no-action public results.
- **Reuse:** current provider registry, Phase 21.3 evidence vocabulary, existing matcher, #468 UI adapter and its safe rendering/local state.
- **Adapt:** add a distinct contract version, typed current candidate kinds, evidence/provenance boundaries, safe optional owner references, semantic affordances and a compatibility adapter.
- **Do not add:** a universal ID registry, duplicate supplier/search engine, schema dependency without need, generic Discovery command executor, arbitrary route actions, durable Requirement persistence or AI runtime.
- **Not proven:** actual provider-output validation, typed consumer integration, public HTTP withdrawal/cache behavior, browser journey success, and partner compatibility. These remain future test requirements.

**Appendix Q is documentation-only.** No runtime files, schemas, migrations, permissions, tests, branches, deployments or production data were changed. No tests or browser journeys were executed.


---

## Appendix R — MKT-DISC-02B-2: Runtime validation gap analysis and bounded validation design

**Audit date:** 2026-12-28  
**Disposition:** Source-grounded validation design and implementation task specification; documentation-only.  
**Boundary:** This appendix does not implement validators, alter provider behavior, add dependencies, change routes or authorization, register public providers on main, execute tests, or authorize a runtime PR.

### R.1 Exact source baseline

| Source | Ref / blob | Relevant observation |
|---|---|---|
| `backend/lib/discovery/unified-discovery.js` | main `436401c246aa2dae9b000bc9df49126b5585049d` | Calls provider search, maps rows through provider normalize/evidence/actions, then matches/ranks/builds opportunities. No candidate/evidence/action schema validation at these boundaries. |
| `backend/lib/discovery/provider-registry.js` | main `6dfe134e4340a33421cb30f3967af23babb01b36` | Validates provider ID/version/entityTypes and function presence; does not validate returned data. |
| `backend/lib/discovery/market-context.js` | main `5d9d15606f7c5aa18b89de80e7d3413903856620` | Existing request normalizer bounds several strings, validates positive numeric values, non-negative integer limit, country/currency shape and commercial-mode enum. It is useful and should be reused, not duplicated. |
| `backend/lib/discovery/opportunity-model.js` | main `fcbb318c65f88073a67baa10d4993b45a9a49b23` | Action normalizer only requires a path beginning with `/`; copies method, path, source IDs and arbitrary requires object. Evidence objects are shallow-copied. |
| `backend/lib/discovery/marketplace-product-provider.js` | main `0e8d29c633eb562ebc6eebd6eb5713b779222ae1` | Normalizes raw seller ID, product ID, listing ID and organization ID into candidates; returns path-shaped actions. |
| `backend/lib/discovery/marketplace-organization-provider.js` | main `c53753f8fdca89a4daefd491036ec03b729d44a0` | Exposes Organization UUID in sourceEntityId, organizationId and organization.id; its search uses internal ID as a search field. |
| `backend/lib/discovery/supplier-network-provider.js` | main `a4f3be03aeb137d83c466a7d1deeecd8d3ac2a39` | Tenant-scoped normalization includes raw IDs, nested profile/catalog/capability/capacity/qualification/trust evidence and path-shaped actions. |
| `backend/lib/discovery/index.js` | main `62d855869679c790541c88d9e0922527d67328f9` | Main bootstrap registers three providers; it does not register public Supplier Network provider. |
| `backend/lib/discovery/public-supplier-network-provider.js` | PR #468 branch `marketplace/requirement-public-supplier-matching`, blob `f3065413876e0e41e6cd51599a553f0b944c31e3` | Public provider uses a narrower projection and emits no actions, but still includes Organization IDs and capacity subject IDs in its normalized output. |
| `backend/lib/discovery/index.js` | PR #468 branch, blob `054c545129fcf8ba8252df8d88d27aebc95fed77` | PR #468 branch adds public provider registration. This bootstrap difference is a branch integration dependency, not current-main capability. |
| `backend/server.js` | main `3a9eb659639604d015e1e9456aa5c04ccaf7dce5` | Unified endpoint retains tenant authorization when `supplier-network` is selected; public Marketplace/Organization discovery can be requested without tenant context. |
| `phase0/phase19.10-unified-discovery-api-regression.mjs` | main `f3800addcbab5ee384eb4bed0e166133c596326a` | Tests read-only/deterministic contract flags, array/count shape and unknown provider rejection; does not inject malformed provider rows or assert candidate/evidence/action privacy. |
| `phase0/phase19.12-full-ecosystem-discovery-exit-regression.mjs` | main `6ba0baf5d8fdc09a7b8285ff6405ef193e57612d` | Structural/source-text checks for composition and authority boundaries; not runtime payload validation. |
| `backend/package.json` | main `4c0f3ebd37eb7d2dd4ee1fd86704fc078b984fce` | Backend declares zero external runtime dependencies. |

### R.2 What is already validated—and what is not

| Boundary | Existing behavior | Assessment |
|---|---|---|
| Provider registration | Checks ID, version, entityTypes and required functions | Keep; this is provider declaration validation only. |
| Market context | Bounds and normalizes selected request fields; validates selected numbers and enums | Reuse; assess missing semantic/date/boolean edge cases separately. |
| Provider search result | Assumes `rows.map` exists and each row is acceptable | Gap: no array, row-count, row-shape or per-row validation before normalization. |
| Provider normalization | Calls provider functions and trusts their returned objects | Gap: no normalized candidate/evidence/action validation. |
| Matcher/ranker | Operates on the supplied candidate shape and selected fields | Not a substitute for input validation; malformed optional nested fields can be coerced, ignored or produce runtime errors. |
| Opportunity | Checks action path starts with slash; shallow-copies evidence | Gap: no semantic action allowlist, URL/path safety, evidence shape, size or privacy validation. |
| Final envelope | Returns a frozen object with counts and arrays | Gap: immutability is not validation and does not establish schema correctness. |
| HTTP serialization | Sends result through existing JSON response helper | Serialization is not a privacy or contract validator. |
| Regression suite | Verifies structural flags and selected positive cases | Gap: no adversarial provider output, payload size, unknown field, version, privacy or action-injection suite. |

### R.3 Confirmed risks and precise limits

**R-01 — Provider result shape is trusted.** `discoverUnified()` calls `rows.map` directly. A provider returning null, an object, a malformed array or excessive row count can fail composition or consume disproportionate resources. The final response `limit` is applied after all provider results have been searched, normalized, matched and ranked; it is not a provider-output resource limit.

**R-02 — Normalized candidates can carry internal identifiers.** Main providers currently project raw Organization UUIDs, seller/tenant IDs, Catalog product IDs, synthesized listing IDs, Supplier Network child IDs and capacity subject IDs into several candidate/evidence fields. Some IDs are UUID-backed, others caller-derived or synthesized. None becomes a public reference merely because it is inside a Discovery response. Validation needs audience- and kind-specific allowlists; a generic rule that merely rejects numeric IDs would be incorrect.

**R-03 — Public provider registration is branch-specific.** Main bootstrap currently registers three providers. PR #468's branch adds `supplier-network.public` to the bootstrap, but the provider is not yet part of current main. A consumer's explicit provider allowlist is not proof that the requested provider is registered or available. Do not silently port bootstrap changes as part of this documentation audit; reconcile the PR stack first.

**R-04 — Provider-level action data is not safe as a command contract.** Opportunity normalization accepts any path starting with `/`, including protocol-relative `//host/path`, and carries method and arbitrary `requires`. No Discovery action executor was found in this bounded inspection, so this is a contract-hardening defect, not evidence of an exploitable execution path. Keep all such actions non-executable until semantic affordance mapping is implemented.

**R-05 — Evidence is not validated as evidence.** Provider evidence may have null timestamps or source IDs, and public supplier evidence currently uses profile publication time as `observedAt`. Publication time is not evidence observation time. Evidence quality, visibility, provenance, subject and validity must be separately represented and validated. Missing values remain UNKNOWN.

**R-06 — Main endpoint and public supplier integration are not yet one proven runtime path.** The main HTTP handler can parse explicit provider IDs and preserves tenant authorization for the tenant supplier provider. The public provider bootstrap exists on PR #468's branch, not main. The audit has not run an HTTP server or browser journey to prove public supplier requests, error behavior or privacy end to end.

**R-07 — No current test proves fail-closed behavior for malformed provider payloads.** Phase 19.10 and Phase 19.12 passing records are evidence for their specific current checks only. They do not establish schema validation, resource bounds, public identifier safety or typed action safety.

### R.4 Minimal validation architecture

Keep validation as a small pure boundary around the existing providers and unified composition. Do not create a new service, database, event bus, identity service or search index.

1. **Provider result envelope:** verify that provider search returns an array; enforce a documented maximum number of rows per provider; reject or classify malformed provider output without exposing raw row contents in public errors.
2. **Normalized candidate:** after `normalize`, validate required common fields, exact kind/provider pairing, field types, allowed nested keys and size bounds.
3. **Evidence:** validate each evidence item independently, including claim type, authority, visibility, quality, timestamp semantics, provenance and safe references. Never infer observation time from publication time.
4. **Affordances:** validate against the semantic affordance catalogue. Until a provider is mapped, expose no executable affordance; do not accept arbitrary path/method/body/URL.
5. **Federated envelope:** validate version, counts, provider summaries, candidate list and execution invariants before returning it.
6. **HTTP boundary:** retain existing route authentication/authorization and validate request context before provider selection. Validation must never weaken or replace tenant authority checks.
7. **Consumer boundary:** the legacy #468 adapter validates declared contract version and `PUBLIC_SUPPLIER` kind before mapping exact legacy fields. Unknown or malformed data becomes a controlled unsupported/unavailable state, not a best-effort coercion.

Validation failures must not leak source rows, database IDs, private evidence, stack traces, tenant existence details or credentials in public error messages. Internal diagnostics may record bounded error codes and provider identity, but must not log sensitive payloads.

### R.5 Fail-closed and recovery semantics

Use explicit outcomes rather than silently dropping uncertainty:

- **Invalid provider payload:** exclude that provider's invalid result; record a bounded internal validation error. Do not publish partially validated candidate fields.
- **Invalid candidate:** exclude the entire candidate, not just the invalid field, unless a separately documented safe projection rule explicitly permits a field to be omitted.
- **Invalid evidence:** do not represent the evidence claim as verified/fresh. Preserve UNKNOWN or omit the claim according to the kind schema.
- **Invalid affordance:** remove the affordance; never invent a fallback route.
- **Unknown major contract version:** reject or return an explicit unsupported-version state.
- **Provider throws or times out:** partial-provider semantics belong to MKT-DISC-02E; until then, preserve the current all-or-error behavior rather than inventing a silent partial success.
- **Oversized provider output:** fail closed for that provider with a bounded diagnostic; do not silently truncate before matching in a way that changes deterministic results without an explicit documented policy.
- **Public visibility mismatch:** exclude the whole public candidate/evidence projection and record a bounded validation failure.

The user-facing response must distinguish zero valid matches from unavailable/invalid provider output once the later provider-health contract is defined.

### R.6 Resource and shape limits to decide before implementation

The current request normalizer caps many string lengths but does not itself establish safe limits for provider-returned nested objects. The implementation package must specify and test:

- maximum provider rows before normalization;
- maximum candidates after federation;
- maximum nested items per candidate (catalog, capabilities, service areas, capacity signals, qualifications and evidence);
- maximum string length per field and maximum serialized response bytes;
- maximum affordances per candidate (initially zero executable affordances until semantic mapping);
- maximum provider execution duration and cancellation behavior (coordinate with MKT-DISC-02E);
- maximum intent payload size at HTTP boundary, consistent with existing body reader limits;
- deterministic behavior when a bound is exceeded.

Choose limits from measured current data and endpoint constraints, not arbitrary low caps. A returned-candidate limit alone is insufficient because expensive provider work currently occurs before final slicing.

### R.7 Required negative and boundary test matrix

| Area | Required cases | Expected outcome |
|---|---|---|
| Provider output | null, object, string, sparse array, malformed row, thrown normalizer/evidence/action function | Controlled provider validation failure; no malformed candidate escapes |
| Resource bounds | provider row count, nested arrays, strings, total serialized bytes at and above limit | Deterministic bounded rejection; no silent semantic truncation |
| Common candidate | missing source/provider/kind, wrong primitive type, provider-kind mismatch, unknown major version | Candidate/envelope rejected |
| Privacy | Organization UUID, seller/tenant ID, raw Catalog product ID, synthesized listing ID, child row ID, capacity subject ID in public result | Public candidate rejected or safe owner-issued reference used |
| Evidence | missing authority, unsupported quality, bad timestamp, publication time used as observation, expired validity, evidence visibility exceeds audience | Claim remains UNKNOWN or is excluded; never upgraded |
| Actions | `//host/path`, absolute URL, unsupported method, arbitrary `requires`, unknown action kind, mismatched owner/target | No executable action; invalid affordance removed/rejected |
| Public provider | public provider unregistered, wrong provider allowlist, hidden/withdrawn profile, non-public child evidence, public candidate with actions | Controlled unavailable/invalid result; no private data |
| Tenant authority | tenant supplier requested without chatId/session/permission, cross-tenant actor, public provider selected alongside tenant provider | Existing authorization behavior preserved; no authority inferred from provider selection |
| Compatibility | valid legacy v1 response, valid typed v1 response, unknown additive optional field, unknown major version, missing legacy field | Exact #468 mapping or controlled unsupported state; no guessed defaults |
| Determinism | same validated inputs and provider outputs; provider output order; rejected malformed candidate | Stable result order/counts under the documented policy |
| Error privacy | provider throws with secret/raw row in message | Public response contains bounded safe error only |

Reuse existing Phase 19.7 matcher, Phase 19.9 opportunity and Phase 19.10 composition fixtures where they test the same invariant. Add boundary fixtures rather than duplicating matcher semantics.

### R.8 Implementation sequence and acceptance gates

| Task | Deliverable | Acceptance evidence | Gate |
|---|---|---|---|
| MKT-DISC-02B-2A | Pure dependency-free validators for provider output, typed candidate, evidence, affordance and final envelope | Unit fixtures for valid and invalid shapes; no runtime dependency added | Contract |
| MKT-DISC-02B-2B | Provider output and resource bounds | Boundary tests at limit, over limit, malformed row and provider throw | Reliability |
| MKT-DISC-02B-2C | Privacy allowlists per current kind and visibility | Negative tests for every raw identifier class and evidence visibility | Privacy |
| MKT-DISC-02B-2D | Validator integration at provider/federation/consumer adapter boundaries | Exact-head tests, no malformed payload reaches matcher/ranker/HTTP response | Integration |
| MKT-DISC-02B-2E | PR #468 legacy adapter validation and public provider bootstrap reconciliation | Existing consumer fixtures, explicit provider registration, full branch ancestry/CI validation | Stack integration |
| MKT-DISC-02E-1 | Provider health, timeout and partial-failure semantics | Separate decision and tests; do not combine implicitly with validator rollout | Reliability |

**Stop conditions:** stop if a proposed validator needs to assign business authority, create public IDs, change seller qualification/visibility policy, activate Marketplace publication, alter authentication, or mutate owner-domain data. Those require separate decisions and authorization.

### R.9 Leverage and architecture implications

- The same pure validators and fixtures can protect Marketplace, Seller Center, Business Workspace and future partner/API consumers. Consumer-specific adapters remain separate.
- Provider output limits protect mobile clients and backend resources before ranking; final display limits alone do not.
- Privacy allowlists become reusable for public web, PWA, embedded commerce and partner APIs without exposing internal owner keys.
- Typed evidence validation preserves the Phase 21.3 freshness/consistency model and avoids creating a duplicate trust engine.
- Semantic affordance validation keeps Discovery as a read-only fabric while commands remain with Commerce, Procurement, Supplier Network and other owners.
- A single validated boundary allows later local-first/offline and streaming experiences to consume trustworthy projections without making cached data authoritative.
- Future assistive/generative clients can reuse validated evidence and actions, but no AI/agent runtime is required or authorized.

### R.10 Decision and status

**Keep:** provider registry, existing market-context normalizer, deterministic matcher/ranker, derived Opportunity model, current owner-domain boundaries and tenant authorization.

**Reuse:** current request normalization, Phase 19.7/19.9/19.10 fixtures, Phase 21.3 evidence vocabulary, #468 consumer field contract and explicit public field allowlists.

**Adapt:** validate provider rows before normalization, validate candidates/evidence/affordances before matching and opportunity composition, validate the final envelope, enforce resource limits, and validate legacy consumer mapping.

**Do not add:** external schema dependency by default, duplicate matcher, universal ID registry, Discovery action executor, new authority service, persistent index, event bus, or AI runtime.

**Current implementation status:** validation design only. No runtime validators exist as a result of this appendix. No tests were executed. Public provider registration remains on PR #468 branch, not current main. No PR #468 changes, rebase, merge or branch integration were performed.

**Appendix R is documentation-only.** No runtime files, schemas, migrations, permissions, tests, deployment or production data were changed.


---

## Appendix S — MKT-DISC-02B-2A validator contract and implementation boundary

**Audit date:** 2026-12-28  
**Status:** design specification only; no validator implementation or test execution  
**Parent:** Appendix R, MKT-DISC-02B-2A  
**Scope:** define the smallest reusable, dependency-free validation contract that can be implemented and tested without changing business authority, discovery semantics, seller eligibility or persistence.

### S.1 Reconfirmed source baseline

The PR #495 branch contains Appendix R at blob b6ec7c4abdd481d2c897f0d80a5fd1bae83a8352. PR #495 is open and draft. Its base remains main at 56ce6332571670af1a42bc9bf952aa28dac81014; current head at this refresh is 189066175a5b8a9d5f91a319a04d4ea455a6c4ca. Current main is b2c7b8e32cc30646d1451511a73c84f46d9698cc; comparison shows six intervening documentation/instruction-only commits and no application/runtime source changes. GitHub currently reports the PR as mergeable, but this does not remove the need to refresh its base/source references before merge. This appendix is designed for that existing branch; it does not rebase, merge or alter other branches.

Exact source revisions inspected:

| Source | Revision | Relevant contract |
|---|---|---|
| backend/lib/discovery/market-context.js | 5d9d15606f7c5aa18b89de80e7d3413903856620 | Existing canonical request normalization and country/currency/quantity validation |
| backend/lib/discovery/provider-registry.js | 6dfe134e4340a33421cb30f3967af23babb01b36 | Provider registration metadata/function checks only |
| backend/lib/discovery/unified-discovery.js | 436401c246aa2dae9b000bc9df49126b5585049d | Direct provider rows.map, projection calls, matching/ranking, final slicing |
| backend/lib/discovery/opportunity-model.js | fcbb318c65f88073a67baa10d4993b45a9a49b23 | Derived Opportunity projection, shallow evidence copy and permissive action path normalization |
| backend/lib/discovery/marketplace-product-provider.js | 0e8d29c633eb562ebc6eebd6eb5713b779222ae1 | Product candidate and legacy checkout/view action projection |
| backend/lib/discovery/marketplace-organization-provider.js | c53753f8fdca89a4daefd491036ec03b729d44a0 | Seller organization candidate and view action projection |
| backend/lib/discovery/supplier-network-provider.js | a4f3be03aeb137d83c466a7d1deeecd8d3ac2a39 | Tenant-scoped supplier candidate; requires chatId and actor context |
| backend/lib/discovery/public-supplier-network-provider.js on #468 | f3065413876e0e41e6cd51599a553f0b944c31e3 | Public supplier projection; PUBLIC visibility, UNASSESSED availability, no actions |
| backend/lib/discovery/index.js on #468 | 054c545129fcf8ba8252df8d88d27aebc95fed77 | Public provider registration exists on #468 branch, not current main |
| backend/lib/discovery/matching-contract.js | 84bfca8fb1ab66bb0aa637e2314272ce74d2e044 | Matcher consumes provider-specific candidate fields and evidence semantics |
| backend/lib/discovery/explainable-ranking.js | b5333933638b0c18fdeef791ca46646d2ddce25f | Ranking derives labels and keys from candidate fields |
| phase0/phase19.10-unified-discovery-api-regression.mjs | f3800addcbab5ee384eb4bed0e166133c596326a | Existing API regression covers flags, basic arrays/counts and unknown-provider rejection |

These hashes are evidence references, not permission to assume the same source revisions remain current when implementation begins. Re-fetch and compare exact source files at the selected implementation base.

### S.2 Validation must be layered, not one final response check

The current composition order is material: each provider searches, its rows are mapped through normalize/evidence/actions, all candidates enter matching and ranking, Opportunities are built, and only then is the returned list sliced. The minimum safe sequence is:

1. Validate the provider raw-result container and row envelopes immediately after search resolves and before rows.map.
2. Invoke provider projection functions under a bounded error boundary; a thrown projection must not leak raw data or a stack trace to the public response.
3. Validate the normalized candidate against the provider's declared result kind and field/visibility contract.
4. Validate evidence as separate claims with provenance, temporal semantics and audience visibility.
5. Validate semantic affordances separately; do not treat arbitrary path/method objects as executable actions.
6. Only validated candidates enter matcher and ranker.
7. Validate the final Discovery response envelope and count consistency before returning it to the HTTP consumer.
8. Validate the #468 legacy adapter mapping independently; a valid internal candidate does not imply every legacy field is safe to expose.

A validator added only inside the Opportunity builder or at the HTTP response boundary would be too late to protect provider iteration, normalization, matching and ranking.

### S.3 Minimal module/API proposal

**Preferred placement:** a small pure module under backend/lib/discovery/, provisionally named validation-contract.js or payload-validation.js. Choose one after checking naming conventions at implementation time. Do not add a dependency or a general-purpose validation framework.

Proposed pure functions (design labels, not existing exports):

- validateProviderRows(providerDescriptor, rows)
- validateDiscoveryCandidate(providerDescriptor, candidate)
- validateDiscoveryEvidence(candidateKind, evidenceItem, audience)
- validateDiscoveryAffordance(candidateKind, affordance)
- validateUnifiedDiscoveryEnvelope(envelope)

Each function returns a structured result and does not throw for ordinary invalid input:

~~~js
{ ok: true, value: validatedValue, issues: [] }
{ ok: false, value: null, issues: [{ code, path, severity }] }
~~~

Requirements:

- code is a stable, bounded machine-readable code; do not include rejected values, SQL, secrets, provider exception messages or arbitrary user text.
- path is a bounded field path, not a serialized payload.
- severity is limited to a small documented set such as ERROR and WARNING.
- The validator returns a newly projected safe value; it must not mutate provider-owned objects.
- Do not recursively clone arbitrary objects. Explicitly project supported fields and bounded arrays.
- No generic coercion of IDs, booleans, dates, quantities or evidence quality. Accept only exact primitive types and enumerations defined for the kind.
- Catch provider function exceptions outside the pure validator, classify them into a safe provider failure code and retain details only in bounded internal diagnostics under existing logging policy.
- Do not expose validator issue paths or internal diagnostics through public endpoints.

This result shape is a contract proposal; exact TypeScript/JSDoc style must follow existing repository conventions. No schema library is required.

### S.4 Provider-to-kind mapping and compatibility

The validator must not assume every provider emits a new kind property today. Derive the expected kind from a trusted, explicit provider registration mapping, then create a typed projection at the adapter boundary.

| Provider ID | Proposed typed kind | Current legacy source shape | Boundary rule |
|---|---|---|---|
| commerce.marketplace | MARKETPLACE_PRODUCT | entityType marketplace_product, productReference, seller, commercialSignals, availability | Keep Catalog/Commerce owner references distinct; validate nullable availability without upgrading UNKNOWN |
| commerce.organization | SELLER_ORGANIZATION | entityType seller_organization, organization and marketplacePresence | Public projection must not expose a private tenant/organization key unless the owner contract explicitly authorizes it |
| supplier-network | TENANT_SUPPLIER | entityType supplier, organization, profile, catalog, capabilities, capacitySignals, qualificationEvidence, trustEvidence | Preserve tenant authorization and chatId context; never make this provider public by relabeling |
| supplier-network.public | PUBLIC_SUPPLIER | entityType supplier, public profile/catalog/capabilities/serviceAreas/capacitySignals/commercialTerms/qualifications | Explicit public allowlist only; no relationship/private evidence/contact/action fields |

TENANT_SUPPLIER and PUBLIC_SUPPLIER are distinct because legacy entityType supplier alone is ambiguous. Provider identity and audience are part of the trusted discriminator; caller-supplied kind must not override them.

Compatibility sequence:

1. Preserve current v1 provider function signatures while validating outputs.
2. Introduce the typed internal projection in one adapter boundary, without requiring all providers or #468 consumers to change at once.
3. Map typed kinds back to the exact legacy fields required by #468 only through an explicit compatibility adapter.
4. Additive unknown fields may be ignored only when the kind contract explicitly allows them; unknown major contract versions must fail closed.
5. Do not infer missing identity, authority, publication, availability, freshness, qualification or action preconditions from defaults.

### S.5 Candidate, evidence and affordance rules

**Common candidate envelope**

Require a known provider-to-kind mapping, source authority, source reference, entity kind, display-safe label, and kind-specific projection. Validate primitive types and array shapes. A candidate that fails a required field or visibility invariant is rejected as a whole; do not silently strip arbitrary invalid fields and continue.

**Kind-specific field allowlists**

- MARKETPLACE_PRODUCT: product display fields, seller display projection, commercial signals appropriate to public audience, nullable availability state, and owner-qualified references. No raw database row or arbitrary joined columns.
- SELLER_ORGANIZATION: display name and explicitly public marketplace-presence evidence only. The existing provider normalizes row.id into organization IDs and searches by that identifier; before public exposure, verify whether this is an owner-approved public reference. Do not assume a UUID is safe merely because it is non-sequential.
- TENANT_SUPPLIER: preserve the existing authorized tenant view and its richer internal evidence. Do not copy this allowlist into the public provider.
- PUBLIC_SUPPLIER: allow only fields explicitly projected by the public provider and confirmed public by the Supplier Network owner. Exclude relationship state, private evidence, contact references, internal IDs, private notes and executable actions. The 2026-12-28 PR #467 follow-up removes `sourceEntityId`, `organizationId`, `organization.id`, `catalog[].productId` and `capacitySignals[].subjectId` from anonymous candidate serialization. A server-side-only `discoveryIdentity` supports deterministic opportunity derivation and is stripped before the response is returned; the public opportunity contains no internal source/organization IDs. No replacement ID registry or public identity mapping is introduced. This is implemented on the PR branch. Exact-head public Supplier Network regression run `52359183390` passed on Node.js 24; the anonymous HTTP authorization/privacy regression run `52359183395` also passed. Full Sellify CI run `52359183324` completed successfully; all five jobs passed. This confirms CI for this exact PR #467 head, not release or business validation.

**Evidence**

Each evidence item must identify source authority and source reference, claim type, audience visibility, quality/status and relevant time fields. Observation time, publication time, verification time and validity end are different semantics and must never be substituted for one another.

Specific current public-provider finding: it sets profile evidence observedAt from row.profile?.publishedAt, but the inspected projection does not establish that this field is populated by the store. A publication timestamp is not proof that commercial facts were observed at that time. Until the source contract provides a real observation event, use UNKNOWN/absent observation time; if publication time is needed, give it a separate publishedAt field. Capacity declarations remain self-reported/unknown, and operational availability remains UNASSESSED; validation must preserve those states.

The public provider's outward candidate also repeats internal source identifiers through `sourceEntityId`, `organizationId` and `organization.id`, and includes `catalog[].productId` and `capacitySignals[].subjectId`. The full identifier lineage and disposition are recorded in Appendix T.3. These fields must not be treated as approved public references solely because the enclosing profile/candidate is public. Keep any IDs needed for internal matching behind the server boundary unless the owning domain explicitly approves a stable, non-authorizing public reference and resolver.

**Affordances**

Current providers emit raw action/method/path/sourceEntityId/requires objects. The validator should not bless these as executable. The typed contract should instead carry a semantic affordance only when its owner, target reference, eligible channel and preconditions are explicit and server-revalidated. Until each mapping is proven, expose no affordance. In particular:

- Product checkout currently supplies sellerId/productId in requires, while the inspected checkout consumer expects a different, richer request shape; do not expose it as a ready action.
- Organization view currently routes to general Marketplace search rather than a specific organization detail; do not imply specific navigation.
- Tenant supplier RFQ requires Procurement-owned demand and authority context; a supplier candidate alone cannot authorize or construct it.
- Public Supplier Network provider returns no actions; preserve that.

As immediate defensive hardening, a path beginning with / is not a sufficient same-origin path check because //host/path also passes. However, the preferred contract is to remove raw paths from Discovery affordances, not to create a Discovery action executor.

### S.6 Resource limits: measurement before constants

Do not select arbitrary caps in this contract. Before implementation, collect bounded measurements from representative current datasets and test fixtures for:

- maximum and percentile provider row counts per provider;
- nested catalog, capability, service-area, capacity, qualification and evidence array lengths;
- maximum and percentile field lengths;
- serialized candidate and total response byte sizes;
- provider search duration and concurrent execution behavior;
- current HTTP request body limit and final result limit;
- Android/mobile response and rendering constraints.

Then document chosen limits, rationale, safety margin, and deterministic overflow behavior per provider and request. A returned-result limit is not a provider-work limit. Prefer a provider-side bounded query/limit where the owning provider can preserve matching semantics; do not silently truncate before matching unless ordering/coverage consequences are specified and tested. If a provider cannot enforce a safe bound without changing owner query semantics, stop and raise that as a separate design decision.

### S.7 Implementation and test acceptance criteria

MKT-DISC-02B-2A is ready for implementation only when all of the following are accepted:

1. Pure validator API and stable issue codes are documented.
2. Provider ID to typed-kind mapping is explicit and cannot be overridden by caller input.
3. Each kind has positive and negative fixtures for missing, wrong-type and unknown required fields.
4. Evidence fixtures distinguish observed, published, verified and valid-until timestamps; no timestamp substitution.
5. Public-vs-tenant supplier fixtures prove audience separation and preserve UNASSESSED, self-reported and no-commitment semantics.
6. Affordance fixtures reject raw arbitrary paths/methods and mismatched owner/target/preconditions.
7. Provider throw and malformed-result fixtures prove no raw exception/payload reaches public output.
8. The same malformed candidate cannot reach matcher, ranker, Opportunity builder or HTTP response.
9. Existing valid v1 fixtures and #468 legacy consumer fixtures remain compatible through an explicit adapter.
10. No dependency, migration, persistence, new authority, auth change or owner-domain mutation is introduced.
11. Exact-head tests run on the implementation branch and evidence records the tested SHA.

Required negative cases include null/non-array provider results; sparse arrays; null/primitive rows; provider/kind mismatch; missing authority/source reference; unknown enum; nested object where scalar required; malformed time; private evidence in public candidate; raw tenant/org/catalog/capacity identifiers without an approved public-reference contract; //host/path; absolute URL; unknown action owner; malformed counts; duplicate or inconsistent result IDs; and provider exceptions containing sensitive text.

### S.8 UI, channel and commercial leverage

This is one backend validation contract reused across independent experiences—not one universal UI:

- Public Marketplace receives only public-safe, evidence-qualified projections.
- Seller Center and Business Workspace may receive richer owner-authorized projections through their own adapters.
- PWA/offline clients cache validated read projections but cannot turn stale evidence into current availability or authority.
- Embedded storefronts and partner APIs use the same kind/evidence/privacy contract with channel-specific affordance eligibility.
- Messaging channels may render a subset of the same safe projection; they do not receive a weaker authority rule.
- Analytics/operations can observe bounded validation failure codes and provider health without exposing raw records.

Commercial leverage: trustworthy cross-provider matching, lower integration duplication, seller portability across portal/API/Workspace, and fewer buyer dead ends caused by misleading availability or invalid actions. This improves the discovery-to-Requirement-to-Proposal-to-Quote handoff without collapsing those lifecycles or replacing Commerce/Procurement authorities.

### S.9 Bounded implementation work package

| Task | Outcome | Explicit non-goals |
|---|---|---|
| 02B-2A.1 | Implement pure common result/issue helpers and provider-kind mapping | No new schema package, universal type framework or ID registry |
| 02B-2A.2 | Implement common candidate/evidence/affordance validators and per-kind projections | No new business rules for qualification, availability or trust |
| 02B-2A.3 | Add positive/negative unit fixtures for all four provider kinds | No changes to matcher weights or ranking |
| 02B-2A.4 | Validate final envelope and explicit legacy adapter mapping | No new public API version unless separately justified |
| 02B-2A.5 | Integrate validation before matching and run exact-head regression | No provider partial-failure semantics; those remain 02E-1 |

**Stop conditions:** stop if public-safe references cannot be established from the owning domain, if current matching requires fields that cannot be safely exposed, if a resource bound changes discovery semantics, or if a proposed affordance needs identity, authorization or owner-domain policy not already available. Record the unresolved owner decision; do not fabricate a substitute.

**Decision:** proceed with the validator contract as the next bounded engineering package after exact-base source revalidation. Keep it dependency-free, pure, typed by trusted provider identity, allowlist-based and pre-matcher. Do not implement it under this strategic audit authorization.

**Appendix S is documentation-only.** No runtime source, tests, schemas, migrations, permissions, authentication, deployment or production behavior were changed.


---

## Appendix T — Public identifier lineage, provider query bounds and Discovery coverage

**Audit date:** 2026-12-28  
**Status:** source-trace findings; design and risk classification only  
**Parent:** Appendices R and S  
**Scope:** trace identifiers from canonical owner records to public Discovery projections; distinguish explicit visibility controls from safe public-reference design; identify where current result limits do not bound provider work.

### T.1 Exact source baseline

The following revisions were inspected:

| Source | Revision | Evidence |
|---|---|---|
| `backend/server.js` on main | `3a9eb659639604d015e1e9456aa5c04ccaf7dce5` | Unified Discovery route; request body readers |
| `backend/lib/store-sqlite.js` on main | `d605e67c52c571b1a574c13c9a633c35fde16dfa` | Tenant Supplier Network query, Marketplace listing query |
| `backend/lib/discovery/marketplace-product-provider.js` on main | `0e8d29c633eb562ebc6eebd6eb5713b779222ae1` | Public Marketplace product projection |
| `backend/lib/discovery/marketplace-organization-provider.js` on main | `c53753f8fdca89a4daefd491036ec03b729d44a0` | Public seller organization projection |
| `backend/lib/discovery/unified-discovery.js` on main | `436401c246aa2dae9b000bc9df49126b5585049d` | Provider orchestration and final result slicing |
| `backend/lib/store-sqlite.js` on PR #468 branch | `b44df0aee55cb685c803656fe8f3b2fbb8ff5c12` | Public-only Supplier Network query path |
| `backend/lib/discovery/public-supplier-network-provider.js` on PR #468 branch | `f3065413876e0e41e6cd51599a553f0b944c31e3` | Public Supplier Network projection |
| PR #468 | head `e1c43d383581c345cf3c4d3c7cdfc72e0788be32` | Draft provider integration; based on PR #467 branch, not main |

PR #468 is still a draft/unmerged branch in the inspected state. Its behavior is not current-main behavior or production evidence. Re-fetch all files at the exact implementation base before any work.

### T.2 Public visibility controls: real and useful, but not the whole privacy contract

The PR #468 public Supplier Network query does enforce meaningful source-level controls:

- Supplier participation must be ACTIVE and discoverable.
- Supplier profile must be PUBLISHED and have visibility exactly PUBLIC.
- Each catalog listing, capability, service area, capacity signal, commercial term, qualification and trust-evidence row is filtered to visibility exactly PUBLIC.
- Public qualifications are restricted to VERIFIED or DOCUMENTED and expired qualifications are excluded.
- Relationship lookup is not performed for public mode; relationship state is false.
- Public mode omits the procurement Marketplace integration projection.
- Public mode does not write the tenant-scoped discovery audit event.
- The public provider emits no actions.

This is stronger than merely hiding fields in the UI. It is a useful foundation to retain.

However, visibility authorization and identifier publication are different questions. A record being PUBLIC does not automatically make every database key inside it an approved public reference. A separate explicit reference policy is still needed.

### T.3 Identifier lineage and exposure findings

**A. Existing Marketplace product discovery on main**

The main Store query `searchMarketplaceListings()` constructs:

- `seller_id` directly from `tenants.chat_id`;
- `listing_id` by concatenating `chat_id` and `product_id`;
- `item_id` from the Catalog product identifier.

The main Marketplace product provider then projects these into:

- `productReference.sellerId`;
- `seller.sellerId`;
- `sourceEntityId` via the composite listing ID;
- the checkout action's `requires.sellerId`.

This means the current Discovery projection carries the legacy tenant/chat identifier into the public-facing candidate and evidence/action lineage. The inspected route permits Marketplace/organization Discovery without a tenant session when tenant Supplier Network federation is not requested. This is a concrete privacy and portability concern, not merely a theoretical concern about UUIDs.

The current checkout action is already not ready for execution because its required payload does not match the inspected checkout consumer contract (Appendix D/R). Replacing the exposed chat ID with a guessed value is not an acceptable fix. The owner must define an approved seller/listing reference that resolves server-side to the correct tenant and Catalog item, without revealing the channel identity.

**B. Seller organization discovery on main**

The organization provider exposes `organizations.id` as `sourceEntityId`, `organizationId` and `organization.id`. The source query also selects a representative tenant internally, although the normalized public candidate does not return that representative tenant field.

An organization UUID may be technically opaque, but no inspected owner contract establishes it as a stable, public, non-authorizing reference. Do not treat unpredictability as publication approval. Establish whether the existing organization ID is intended to be public and stable; otherwise use an owner-approved public reference mapping.

**C. Public Supplier Network on PR #468 branch**

The public-only store path returns `organizationId` as the canonical organization primary key. It also returns:

- supplier catalog `productId`, which references canonical Catalog product identity;
- capacity `subjectId`, which is the canonical product ID or the Supplier Network capability ID according to `subjectType`;
- commercial-term `subjectId`, likewise owner-domain subject identity;
- public qualification status and selected qualification details.

The PR #468 public provider forwards `organizationId` as `sourceEntityId`, `organizationId` and `organization.id`. It forwards capacity `subjectId` into the public candidate. It strips some row IDs, but it does not yet replace all canonical references with a declared public-reference contract.

The owner decision is not that all canonical IDs must be hidden. The decision is that each identifier must be classified as one of:
1. intentionally public and stable;
2. internal-only;
3. partner-scoped or audience-scoped;
4. temporary implementation identity;
5. unresolved.

Only category 1 may be emitted directly to an anonymous/public consumer. Other categories need a deliberate owner-approved reference and server-side resolution contract. A public identifier must not itself grant authority.

**D. Evidence timestamp mismatch in PR #468 branch**

The public store projection constructs `profile` without a `publishedAt` property, although the query selects `p.published_at` on the supplier row. The public provider evidence function reads `row.profile?.publishedAt`. On the inspected path this therefore remains null.

This is not evidence that the profile was never published; the profile must be PUBLISHED to qualify. It is evidence that the provider is reading the timestamp from the wrong projection path. Do not fill `observedAt` with publication time: publication time and observation time are distinct. Either expose a separately named `publishedAt` from the selected row or leave observation time UNKNOWN until an actual observation event exists.

### T.4 Resource-bound findings

**A. Main Marketplace product provider**

- `searchMarketplaceListings()` selects every row with `marketplace_listed = 1`; no SQL limit or cursor is applied in the inspected function.
- It maps every row, and the provider then performs a `getTenant()` lookup for each listing via `Promise.all`.
- Search/category/currency/seller/country filtering occurs in memory after those reads.
- The unified Discovery final limit is applied only after provider search, normalization, matching, ranking and Opportunity construction.

Thus the current returned-result limit does not bound Marketplace product query volume, tenant lookups, normalization or matching work.

**B. Main organization provider**

- The provider groups all organizations with at least one Marketplace-listed product.
- It calls `.all()` without a database limit and applies search/country/currency filters in memory.
- Its result count is therefore not bounded by the final unified response limit.

**C. Public Supplier Network on PR #468 branch**

- Public participant query is capped at 500 suppliers before matching and is ordered alphabetically by organization name and ID.
- The cap is deterministic but can exclude later suppliers before matching. A highly relevant supplier after the first 500 is not considered. This is a coverage/recall limitation, not a random-order defect.
- For each selected supplier, the store loads catalog listings, capabilities, service areas, capacity, commercial terms, qualifications and trust evidence. The child queries have no SQL row limits in the inspected function; visibility filtering occurs after each `.all()`.
- The store then filters search and match conditions in JavaScript and only slices nested result arrays to 20 while constructing each final supplier result.
- The overall supplier result limit is applied after all selected suppliers have been evaluated and sorted.
- The public query has no pagination or cursor contract in the inspected path.

Consequently, the 500 supplier cap and 20-item output slices do not bound all database work, and the 500 cap can reduce discovery coverage. These are measurable performance and network-liquidity risks; actual impact remains unquantified because representative dataset sizes and query timings have not been supplied.

**D. Request body limit**

Main `backend/server.js` applies a 2 MiB limit in its raw and JSON body readers. This protects inbound request bytes. It does not bound database reads, provider fan-out, candidate count, response bytes, ranking CPU or browser rendering. It must not be reused as a Discovery response-size target.

### T.5 Risk classification and disposition

| Finding | Classification | Disposition |
|---|---|---|
| Main Marketplace candidate exposes tenant/chat ID in seller and listing references | Confirmed public-projection privacy/portability concern | Correct public reference contract before expanding external exposure |
| Main product query loads all listed products and performs per-row tenant lookup | Confirmed unbounded provider-work pattern | Measure; then add bounded query/pagination or a justified read projection without changing authority |
| Main organization query loads all matching organizations before in-memory filtering | Confirmed unbounded provider-work pattern | Push safe filters/limits into owner query; preserve deterministic matching semantics |
| #468 public supplier filters all child record visibility to PUBLIC | Positive existing control | Preserve and regression-test |
| #468 public supplier exposes canonical org/product/capability references without explicit public-reference classification | Confirmed unresolved publication contract | Owner decision and reference-resolution contract before public release |
| #468 public supplier uses 500 alphabetically selected participants before matching | Confirmed bounded coverage/recall limitation | Measure population and design cursor/matching strategy; do not silently raise cap |
| #468 public supplier child queries are unbounded before 20-item projection slices | Confirmed query-work bound gap | Add source-level limits or batched bounded reads after measurement |
| #468 profile evidence reads `row.profile.publishedAt` though store profile omits it | Confirmed projection-path mismatch | Correct field mapping; preserve timestamp semantics |
| Main 2 MiB request-body limit | Confirmed inbound protection only | Retain; do not mistake for provider/response bound |

No evidence in this appendix proves an attacker has exploited these issues. The public tenant/chat identifier is a data-minimization and interface-contract defect; assess its actual exposure and remediation urgency with the repository's security process. Do not overstate it as a demonstrated account compromise.

### T.6 Bounded follow-up work packages

**02B-2C — Public reference and privacy contract**
1. Inventory every identifier emitted by public Marketplace and public Supplier Network candidates, evidence and affordances.
2. Record owner, underlying entity, intended audience, stability, mutability, authorization significance, correlation risk and resolution path.
3. Obtain owner confirmation for any existing identifier proposed for public use.
4. Define a non-authorizing public seller/listing/subject reference contract, reusing existing identifiers only where the owner confirms their public semantics.
5. Ensure partner scopes and seller delegation remain separate from public references.
6. Add negative tests proving Telegram/chat IDs, private tenant keys, private evidence and unauthorized cross-domain identifiers never appear in public responses.
7. Verify public reference resolution re-checks current listing visibility, seller participation and domain authority; stale or revoked references must fail closed.

**02B-2B — Measured provider work and pagination contract**
1. Capture representative counts, percentiles, query plans, timings and serialized response sizes for products, organizations and Supplier Network nested records.
2. Record current database indexes and determine whether filters can be pushed into SQL without changing the meaning of search, ranking or eligibility.
3. Define provider-specific bounded work, pagination/cursor and deterministic overflow behavior.
4. Avoid N+1 tenant lookup in product discovery if an equivalent owner-authorized join/projection can provide the same data.
5. Ensure ranking semantics are explicit across pages; do not rank only the first arbitrary page and call it global best match.
6. Test datasets beyond each proposed boundary, including a relevant supplier/product after the old cap.
7. Keep all canonical data in owning domains; any read projection remains rebuildable and non-authoritative.

**02B-2D — Validation integration** remains as specified in Appendix S, but public identifier classification must be resolved before its public allowlists are finalized.

### T.7 UI, channel and commercial leverage

- Public Marketplace needs stable seller and offer links that do not reveal Telegram routing identifiers or require a Sellify tenant account.
- Seller Center and Workspace need richer owner-authorized references, not a copy of the anonymous public projection.
- Partner APIs need partner-scoped references and delegation; a public ID or API key alone must not confer authority.
- Mobile/PWA and embedded storefronts need paginated, cacheable results with explicit freshness and stable cursors. Offline cache state cannot imply current publication or availability.
- A shared owner-approved reference contract lets web, mobile, embedded and partner channels navigate the same seller/offer without leaking channel-specific identity.
- Correct bounded discovery improves buyer search recall, supplier liquidity and response performance while retaining one canonical Supplier Network and Commerce authority.

**Decision:** treat the current Marketplace tenant/chat identifier projection as the first public-reference correction priority. In parallel, measure provider work before choosing limits. Preserve PR #468's exact-PUBLIC filtering, but do not treat that alone as sufficient public API certification.

**Appendix T is documentation-only.** No runtime source, tests, schemas, migrations, permissions, authentication, deployment or production behavior were changed.


---

## Appendix U — Public seller/listing reference lineage, checkout compatibility and Marketplace-owned resolution

**Audit date:** 2026-12-28  
**Baseline:** `main` at `56ce6332571670af1a42bc9bf952aa28dac81014`  
**Audit branch:** `docs/marketplace-discovery-requirement-first-audit-20261228`  
**Audit status:** Source-path trace complete for the inspected public Marketplace and Discovery routes; no runtime journey was executed.  
**Related appendices:** T (public identifier lineage and provider bounds), S (Discovery validator boundary), Q (typed Discovery candidate contract).  
**Related design:** Issue #446 (Marketplace Listing foundation), MKT-AUD-11D / PR #494 (Listing target and Offering publication).

### U.1 Executive finding

The public identifier concern in Appendix T is not confined to the Discovery candidate serializer. The current-main public product path carries the tenant's `chat_id` from the Catalog/tenant join through multiple outward-facing surfaces and into the checkout request contract:

1. The legacy Marketplace search endpoint returns `searchMarketplaceListings()` output directly.
2. The Marketplace product Discovery provider copies that value into `sellerId`, `productReference.sellerId`, and a composite `sourceEntityId`.
3. The provider's checkout affordance embeds the same value in its `requires.sellerId`.
4. The current public storefront checkout client submits it as `items[].seller_id`.
5. The canonical checkout store resolves the Catalog row using `catalog_products.chat_id + product_id`, then resolves the seller tenant using `tenants.chat_id`.

This proves a **channel-identity coupling across public discovery and the current checkout contract**. It does not prove account compromise or that every UI currently exposes every route. It does mean a superficial response-field rename would break or misroute checkout unless the server-side resolver and legacy channel adapter are designed together.

**Primary decision:** public seller/listing references must be Marketplace-owned, non-authorizing references. The owning Commerce/Catalog resolver must translate a valid Listing reference into the canonical seller and item references internally, then revalidate publication, participation and commercial eligibility. The public reference must never be accepted as proof of seller authority.

### U.2 Exact current-main outward paths

Inspected source SHAs:

| Source | Main SHA | Relevant responsibility |
|---|---|---|
| `backend/server.js` | `3a9eb659639604d015e1e9456aa5c04ccaf7dce5` | Public route handlers and checkout request boundary |
| `backend/lib/store-sqlite.js` | `d605e67c52c571b1a574c13c9a633c35fde16dfa` | Listing projection and canonical Catalog/tenant lookup |
| `backend/lib/discovery/marketplace-product-provider.js` | `0e8d29c633eb562ebc6eebd6eb5713b779222ae1` | Public product candidate normalization and affordances |
| `backend/lib/discovery/unified-discovery.js` | `436401c246aa2dae9b000bc9df49126b5585049d` | Provider composition and derived result envelope |
| `app/store.js` | `2398f2d62125a03a53b671e703e2fda3663ba7a1` | Existing storefront checkout client |

**A. Legacy Marketplace search — `GET /api/marketplace/search`**

The route calls `searchMarketplaceListings()` and returns `{ results }` without an authentication or projection step in the inspected handler.

The store projection currently emits:

- `seller_id = row.chat_id`
- `listing_id = row.chat_id + "_" + row.product_id`
- `item_id = row.product_id`
- seller display name and vendor code
- availability as `UNASSESSED`, with `is_available: null`

The query joins `catalog_products` to `tenants` on `chat_id`, filters `marketplace_listed = 1`, and maps the raw tenant/channel key into the returned seller and listing references.

**B. Direct product Discovery — `GET /api/discovery/products`**

The inspected handler calls the `commerce.marketplace` provider, normalizes each row, attaches evidence and actions, and returns the candidates. No tenant-session authorization is present in this handler.

The provider copies the legacy references into the candidate:

- `sourceEntityId = row.listing_id`
- `productReference.sellerId = row.seller_id`
- `seller.sellerId = row.seller_id`
- `productReference.productId = row.item_id`
- checkout affordance `requires.sellerId = row.seller_id`

Thus the composite listing reference and raw seller/channel identifier are present in the normalized public candidate, not only in the legacy endpoint.

**C. Unified Discovery — `GET/POST /api/discovery`**

The handler allows Marketplace and Organization discovery without tenant context when the caller explicitly selects public providers. The default provider set also includes tenant-scoped `supplier-network`; that default path requires tenant context, session and authorization. The public caller must therefore use an explicit provider allowlist.

When `commerce.marketplace` is selected, the unified Discovery path uses the same provider normalization described above. It does not independently replace the provider's seller/listing references.

**D. Storefront checkout — `POST /api/marketplace/checkout`**

The current `app/store.js` client submits each line as:

- `seller_id: chatId`
- `item_id: product.id`

The backend handler accepts an optional bearer session and separately verifies Telegram buyer context when Telegram fields are supplied. In either case, the canonical store contract still receives seller/item pairs.

The store's `createMarketplaceOrder()` reads each Catalog product by `catalog_products.chat_id = seller_id AND product_id = item_id`, and later reads the seller tenant by `tenants.chat_id = seller_id`. This makes the current `seller_id` a canonical tenant lookup key, not a channel-neutral public seller reference.

**E. Vendor code is not a safe substitute**

The current `defaultVendorCode(chatId)` derives a display code from the last six alphanumeric characters of the tenant chat ID. The code is not an owner-approved public identity contract, can change if the underlying channel identifier changes, and can collide. It must not be promoted into a canonical seller reference or used as an authorization input.

### U.3 Identifier classification

| Identifier | Current meaning in inspected path | Public-reference disposition |
|---|---|---|
| `tenants.chat_id` / `seller_id` | Tenant/channel lookup key; used to resolve seller and Catalog rows | INTERNAL ONLY for new public contracts; do not emit as public seller identity |
| `listing_id` | Composite of `chat_id` and Catalog `product_id` | INTERNAL/LEGACY composite; replace in new public projections |
| `product_id` / `item_id` | Catalog product key, resolved together with tenant chat ID | Owner-scoped reference; do not assume globally unique or public-stable |
| `organization_id` | Canonical organization reference enriched by the Discovery provider | PUBLIC STATUS UNRESOLVED; owner must explicitly classify its audience, stability and correlation risk |
| `vendor_code` | Display value derived from chat ID | DISPLAY ONLY; not unique/stable enough to serve as the public key |
| `seller_name` | Human-readable display label | DISPLAY ONLY; not an identifier |
| Future Marketplace Seller Participation reference | Marketplace-owned seller relationship/participation identity | Candidate public seller reference after owner-approved lifecycle and visibility contract |
| Future Marketplace Listing reference | Marketplace-owned publication identity | Candidate public offer/listing reference after owner-approved lifecycle and visibility contract |

The same string must not be assumed to have the same meaning across tenant, organization, Catalog, Marketplace and external provider domains. A public reference identifies a discoverable resource; it does not authorize reading private data, submitting a Proposal, issuing a Quote or acting for a seller.

### U.4 Compatibility and regression implications

The current storefront client and regression fixtures encode `seller_id = seller.chatId`. Examples found in current-main test sources include:

- `phase0/phase11.4-marketplace-integrity-regression.mjs`
- `phase0/service-resource-migration-80-81-compatibility-regression.mjs`
- `phase0/sc-03.5-buyer-appointment-order-regression.mjs`
- `phase0/service-booking-persistence-regression.mjs`
- `phase0/first-experience-service-catalog-contract-regression.mjs`

These references show that the existing store contract is depended upon by test fixtures and service/product checkout paths. They do not establish that all of these tests exercise the public HTTP route or that a replacement has been validated.

Therefore:

1. Do not globally rename `seller_id` or change its meaning in place without a compatibility plan.
2. Do not break existing Telegram storefront checkout while introducing browser/PWA, partner or external-seller channels.
3. Preserve a channel-specific compatibility adapter that verifies its channel context and maps legacy seller identifiers to canonical internal references.
4. New channel-neutral clients should submit a Marketplace Listing reference (and quantity/selection intent), not a tenant chat ID or an arbitrary Catalog key.
5. The server must resolve the Listing reference to the correct canonical seller and Catalog/Offering source, and re-check current publication, seller participation, item/Offering version, pricing and any required availability/fulfillment conditions.
6. A stale, unpublished, revoked or mismatched reference must fail closed. A client must not be able to substitute a different seller or tenant by editing a public reference.

### U.5 Target resolution contract and connected opportunities

**Recommended direction — Marketplace-owned public references, owner-domain resolution**

- Marketplace Seller Participation owns the public seller relationship/reference for both connected organizations and independent external sellers. A connected tenant is a linked authority, not the public identity itself.
- Marketplace Listing owns the public offer/listing reference and publication lifecycle. A Listing points to a governed target such as a Catalog item, immutable Offering version or external-offer snapshot; it does not copy the target's authority.
- The public Listing reference resolves through the Marketplace Listing authority. The resolver then delegates to the correct owning domain for Catalog, Offering, external offer, Pricing and Commerce validation.
- The resolver returns only the minimum current public projection needed by the requesting experience. Private seller contact details, tenant keys, internal notes and evidence remain behind their owner policies.
- A public reference is opaque, non-authorizing and revocable through its owning lifecycle. It is not a session, API key, seller delegation or permission token.
- Partner APIs receive partner-scoped references and must separately prove the represented party, purpose, scope and delegation. Public IDs and API keys alone do not confer seller authority.
- External sellers retain their own source authority. Do not fabricate a tenant or Catalog row to make their offer fit the connected-seller checkout path. Route their selected offer through the explicitly supported external Quote/Commerce adapter.
- Do not create a universal identifier registry merely to solve this Marketplace problem. Keep reference ownership with Marketplace Seller Participation and Listing, and use explicit owner adapters for the underlying target.

**Commercial and product leverage**

1. **Channel independence:** a buyer can move from public web to PWA, embedded storefront or partner application without a Telegram identifier embedded in the resource identity.
2. **Seller portability:** a seller can change its connected channel or integration without changing the public seller relationship or losing listing history.
3. **Independent seller onboarding:** external sellers can receive a Marketplace identity and publish eligible external offers without fake tenant/Catalog ownership.
4. **One canonical offer journey:** the same Listing reference can support search, detail, sharing, saved items, invitations and a later Quote handoff.
5. **Safer caching and SEO:** public pages can use stable, non-authorizing links while server resolution re-checks current visibility and freshness.
6. **Lower integration coupling:** adapters translate channel-specific identifiers at the edge instead of spreading Telegram assumptions through Marketplace, Discovery and Commerce.
7. **Trust and governance:** revocation, seller participation suspension and Listing unpublication can invalidate public resolution without relying on identifier secrecy.

### U.6 Bounded implementation task — MKT-REF-01

**Outcome:** introduce a channel-neutral, owner-governed public seller and Listing reference contract while preserving existing checkout behavior during migration.

**Prerequisites:**
- Confirm the Seller Participation and Listing persistence/lifecycle contract from Issue #446 and the accepted Listing design.
- Obtain explicit owner decisions for Organization and Catalog reference visibility.
- Reconcile the current migration ledger and branch ancestry before proposing any migration number.
- Keep the identity/OIDC implementation pause intact; this task does not authorize identity-provider or session work.

**Work sequence:**
1. Produce a complete identifier inventory for public search, product Discovery, unified Discovery, seller detail, Listing detail, checkout affordances, external offers and public Supplier Network.
2. Define Marketplace-owned public Seller Participation and Listing references, including uniqueness, lifecycle, visibility, revocation, resolution and privacy rules.
3. Define a server-side Listing resolver contract that returns canonical owner references only to authorized internal callers and revalidates publication and source eligibility on every consequential operation.
4. Define a legacy adapter for existing Telegram/storefront clients. Keep legacy `seller_id` interpretation explicit and isolated; do not let new clients depend on it.
5. Define the new public checkout/Quote preparation input around a Listing reference and buyer intent. The owning Commerce path remains responsible for canonical Quote/Order creation and pricing.
6. Add regression coverage for connected sellers, independent sellers, Telegram legacy checkout, browser/PWA checkout, partner delegation, stale references, cross-seller substitution, unpublished Listing, suspended participation and external-offer handoff.
7. Verify public response allowlists across legacy Marketplace search, direct product Discovery, unified Discovery and public Supplier Network.
8. Only after the contract is accepted, implement in a separately authorized bounded change and validate Android/mobile journeys plus existing checkout regressions.

**Acceptance criteria:**
- New public responses contain no tenant chat IDs, private tenant keys or composite identifiers that embed them.
- New public seller and Listing references are non-authorizing and resolve only through their owning domain.
- The same public Listing reference is usable across supported channels without a tenant account or Telegram context.
- Existing Telegram storefront checkout continues through an explicit compatibility adapter.
- A public reference cannot bypass seller authority, participation status, Listing publication, Catalog/Offering ownership, pricing or Commerce checks.
- External seller offers do not require fabricated connected-tenant identities.
- All legacy and new paths have negative tests for stale, revoked, cross-seller and unpublished references.
- No universal ID registry, duplicate Catalog, parallel checkout engine or new authentication provider is introduced.

**Stop conditions:**
- Stop if the Listing/Seller Participation owner contract is not accepted.
- Stop if a proposed public reference is actually an authorization credential or exposes an internal tenant key.
- Stop if the migration plan conflicts with the current main migration ledger.
- Stop if preserving Telegram checkout requires weakening buyer verification or seller scoping.
- Stop if external-offer checkout is not supported by a real owner adapter; use an explicit Quote handoff instead.
- Do not activate identity/OIDC work, reviewer roles, new platform authority or automated seller approval under this task.

### U.7 Evidence and validation boundary

This appendix is based on source inspection of the exact SHAs listed in U.2 and targeted searches of current-main test sources. The handler and store paths were traced statically. No HTTP requests, browser sessions, checkout transactions, database mutations, automated tests or Android previews were run for this appendix.

The finding is therefore **source-confirmed, runtime-unverified**. It establishes current identifier flow and compatibility dependencies, not a demonstrated exploit or production incident.

**Decision:** elevate MKT-REF-01 to the first bounded Marketplace integration task after the Listing/Seller Participation contracts are accepted. It should precede broad public Discovery validation because public result validation cannot finalize safe identifier allowlists while the current seller/listing key semantics remain unresolved.

**Appendix U is documentation-only.** No runtime source, tests, schemas, migrations, permissions, authentication, deployment or production behavior were changed.


---

## Appendix V — Cross-artifact contract reconciliation: public references belong to Marketplace entities

**Purpose:** connect MKT-REF-01 to the existing Seller Participation and Listing design rather than creating a parallel identity capability.

### V.1 Reconciliation result

The current Issue #446 contract explicitly requires:
- Marketplace-owned Seller Participation, separate from tenant membership, Supplier Network identity, Telegram configuration and Catalog.
- Marketplace-owned Listing identity and publication lifecycle.
- Typed Listing targets for connected Catalog items, immutable Offering versions and external seller offer snapshots.
- Explicit verified connected-organization mappings and independent seller participation.
- Anonymous public browsing, with seller commands protected by server-side participation authority.
- Privacy, moderation, migration, rollback and recovery design.

The reviewed Issue #446 body does **not** define a channel-neutral public Seller Participation reference or public Listing reference, their resolution behavior, revocation semantics, audience classification or compatibility with the existing `chat_id`-based checkout contract.

The reviewed MKT-AUD-11D / PR #494 audit establishes Listing identity, typed target binding and public-safe projection, but does **not** define a distinct public-reference contract for Seller Participation and Listing. It also does not map the current public `seller_id`/composite `listing_id` fields to future Marketplace-owned references.

This is a focused contract gap between:
1. The target Marketplace-owned identity/publication model in Issue #446.
2. The typed target and publication analysis in MKT-AUD-11D.
3. The actual current public response and checkout identifier flow in Appendices T and U.

This is not a reason to create another Seller Identity service or universal ID registry. It is a missing part of the Marketplace entity contract.

### V.2 Recommended placement

| Public resource | Owning entity | Reference placement | Must not be derived from |
|---|---|---|---|
| Seller's public Marketplace presence | Marketplace Seller Participation | Stable opaque public reference on/owned by the participation record | `tenants.chat_id`, user ID, email, phone, API key, Organization PK or Telegram ID |
| Published public offer | Marketplace Listing | Stable opaque public reference on/owned by the Listing record | Composite tenant/Catalog IDs, Catalog PK alone, Offering draft ID, source URL or provider API key |
| Listing target | Typed Listing target binding | Internal owner-qualified target reference, not automatically public | Public seller/listing reference or caller-supplied arbitrary target string |
| External source record | External provider authority | Provider-scoped source reference retained as provenance; disclose only if explicitly permitted | Fabricated Sellify tenant or Catalog identity |

A public reference and a database primary key may be implemented using the same stored value only if the owner explicitly accepts the security, privacy, stability and audience implications. The safer default is to treat the public reference as a distinct contract field, even if it is stored on the same Marketplace-owned row. The design must not assume that an internal row ID is public simply because it is UUID-shaped.

### V.3 Minimum reference semantics to add to Issue #446

The Seller Participation and Listing contract should explicitly define:

- **Owner:** Marketplace owns creation, lifecycle and revocation of the public reference.
- **Uniqueness:** unique within the intended Sellify public namespace; collision handling is deterministic and fail-closed.
- **Opacity:** no embedded tenant, user, channel, provider or sequential database identifier.
- **Stability:** survives seller channel changes, supported integration changes and Listing presentation changes; a new Listing revision does not silently create a new resource identity unless the owner intentionally models it as a new Listing.
- **Non-authority:** possession never grants seller, buyer, partner, reviewer or operator permissions.
- **Visibility:** reference resolution returns a public projection only while the participation/listing is eligible for that audience.
- **Revocation:** suspended participation, withdrawn/unpublished Listing, deleted/expired external snapshot or revoked source eligibility causes resolution to fail closed or return a deliberately minimal non-sensitive tombstone.
- **Resolution:** every consequential command re-resolves current Marketplace state and then delegates to the correct owner domain. Cached public results are not authority.
- **Audience:** public browser, authenticated seller, Workspace, operator and partner references may share a canonical resource identity, but each response has a separate projection and authorization policy.
- **Provenance:** Listing target and source revision remain separate from the public reference, so source changes do not erase publication history.
- **Compatibility:** legacy Telegram `chat_id` is accepted only by an explicit legacy adapter; it is never re-emitted as the new public resource identifier.

Do not prescribe a UUID, ULID, hash or other token format before the threat model and storage contract are reviewed. The invariant is the semantics above, not a fashionable identifier encoding.

### V.4 Required API and UI contract consequences

**Public Marketplace**
- Search results expose `sellerRef` and `listingRef` (or the accepted equivalent) rather than tenant/chat IDs or composite database identifiers.
- Seller and Listing detail routes resolve those references through Marketplace-owned read projections.
- Shareable URLs contain only public references and non-sensitive presentation context.
- Anonymous browsing does not require a Workspace account or Telegram session.

**Seller Center / Business Workspace**
- Seller actions operate on the authenticated seller participation and owner-authorized Listing resource. A public reference is a locator, not proof that the current user controls it.
- Connected Organization linking is verified separately. The public seller reference remains stable if the seller changes channel or supported connection method.
- Independent sellers can use the Marketplace Seller Center without a fabricated tenant identity.

**Partner and embedded channels**
- Partner APIs may use the same public resource references for discovery, but write operations require a separately validated represented party, purpose, scope and delegation.
- Embedded storefronts can share a Listing reference while retaining their own channel context and checkout adapter.
- Offline caches may retain public references and stale projections, but must display freshness and cannot authorize a transaction.

**Commerce handoff**
- New buyer commands identify the selected Listing, quantity/selection intent and buyer context. They do not submit a tenant chat ID as the seller's identity.
- The server resolves the Listing's typed target and calls the appropriate Commerce path. Catalog item, Offering version and external snapshot paths may have different supported handoffs.
- Existing Telegram checkout is preserved through a compatibility adapter until the new path is verified. The adapter maps legacy channel identifiers internally and enforces the existing seller scope; it must not make the legacy identifier the new canonical API contract.

### V.5 Exact design decision to connect into existing work

Add the following explicit decision to Issue #446 and the accepted Listing/Seller Participation contract before schema implementation:

> Marketplace Seller Participation owns a stable, opaque, non-authorizing public seller reference. Marketplace Listing owns a stable, opaque, non-authorizing public Listing reference. These references are distinct from tenant/channel identifiers, Organization and Catalog internal keys, typed Listing target references, provider identifiers and authorization credentials. Public resolution is audience-aware and revalidates current participation, publication and source eligibility. Existing Telegram checkout remains behind an explicit compatibility adapter; new channel-neutral buyer journeys use the Marketplace Listing reference and owner-domain resolution.

**Sequencing leverage:** this one contract decision can be reused by the public Marketplace, Seller Center, Business Workspace, partner APIs, embedded storefronts, public Supplier Network references where applicable, saved items, sharing, buyer Requirements/Invitations and future channels. It avoids each experience inventing its own seller/listing identifier scheme.

### V.6 Updated dependency order

1. Accept the public-reference semantics above as part of Issue #446's Seller Participation and Listing contract.
2. Reconcile the Listing target binding and publication snapshot from MKT-AUD-11D with the public Listing reference; keep them distinct.
3. Define the legacy Telegram checkout adapter and new channel-neutral Listing resolution contract side by side.
4. Finalize Discovery candidate/evidence/affordance allowlists using the accepted public references.
5. Implement Seller Participation and Listing persistence/lifecycle only after exact main/migration/branch reconciliation and explicit implementation authorization.
6. Integrate public Marketplace discovery and the new buyer action journey.
7. Verify cross-channel portability, privacy, revocation, external seller behavior and Android/mobile experience.
8. Measure provider query bounds and pagination without making public reference resolution depend on an unbounded search query.

**Appendix V conclusion:** MKT-REF-01 is not an additional identity subsystem. It is a missing public contract for the Marketplace-owned entities that Issue #446 already intends to create. Add the decision to that contract before implementation so all future experiences reuse one governed reference model.

**Appendix V is documentation-only.** No issue, PR, runtime source, tests, schemas, migrations, permissions, authentication, deployment or production behavior was changed.


---

## Appendix W — Commercial outcome lineage, component execution and evidence-backed completion

**Audit date:** 2026-12-28  
**Main baseline:** `56ce6332571670af1a42bc9bf952aa28dac81014`  
**Purpose:** connect requirement-first sourcing and Marketplace Listing work to the wider Sellify commercial journey: proposal, quote, accepted order, domain-owned commitments, execution, evidence, settlement and outcome.  
**Related strategic sources:** Part 2 Stages 9B–9G (especially multi-party commerce, outcome-based commerce, lifecycle architecture, canonical events and critical journeys); Commercial Architecture Refinement v1.1 (component traceability, partial outcomes and domain-owned operational commitments).  
**Status:** Source/document reconciliation and architecture gap analysis; no runtime journey or tests executed in this appendix.

### W.1 The strategic opportunity is a verified commercial outcome, not merely a successful checkout

Part 2 explicitly expands Sellify beyond listing and checkout into a connected network journey:

`Discover → Express intent → Match and compose → Commit → Coordinate execution → Assure and settle → Expand and improve`

The journey is deliberately non-linear. Different commercial models can enter, repeat or skip stages. The governing outcome is one coherent customer proposition while preserving independent authority for every seller, supplier, logistics provider, service provider, verifier and payment participant.

The current Marketplace audit work is already addressing the front half:
- public and supplier discovery;
- buyer-local and durable Requirement boundaries;
- Invitations, supplier Proposals and Clarifications;
- explicit handoff to the canonical Commerce Quote;
- Listing and Seller Participation;
- public seller/listing references and safe cross-channel discovery.

The next leverage point is to ensure that the accepted commercial proposition can be followed through the real commitments and evidence that make the outcome true. Without this connection, Sellify risks making discovery and negotiation increasingly capable while leaving the buyer's final result fragmented across unrelated order, booking, fulfillment, logistics, payment and evidence screens.

**Target principle:** one coherent outcome view, many domain-owned commitments, and a traceable evidence chain. Do not create one universal order state machine or one new outcome authority that takes ownership away from existing domains.

### W.2 Important source reconciliation — the Quote-to-Order bridge is no longer missing

A material documentation drift was found.

The current-main Offering Composition contract (`docs/SELLIFY_OFFERING_COMPOSITION_CONTRACT_v1.0.md`, blob `10bcbd75c6d7376a0a40484d7c7ad30fd42caddb`) still describes the accepted Quote → canonical Commerce Order bridge as missing and lists it as future implementation work.

The current-main commercial-core audit (`docs/architecture/SELLIFY_COMMERCIAL_CORE_CURRENT_MAIN_WAVE0_EVIDENCE_AUDIT.md`, blob `8ab2c8996882f033eee4f1f1192ba8714ca62791`) reports that accepted Quote → Commerce Order conversion is implemented and CI-tested. It also classifies Offering component operational traceability as partial and complete accepted-Order operational orchestration as flow-specific/domain-owned rather than universal.

The current-main B4 contract (`docs/commerce/B4-accepted-quote-to-commerce-order-contract.md`, blob `61514c060c94d786c09fb39277d3bbc50a4f3c04`) and regression (`phase0/b4-accepted-quote-to-commerce-order-regression.mjs`, blob `714d7438d419830fa22393160561b16789603dd2`) substantiate the newer state:
- Migration 92 records one conversion per organization/Quote and protects idempotency-key use.
- `createOrderFromAcceptedQuote` uses a transactional conversion, preserves Quote line snapshots, records conversion lineage and writes its audit event in the same transaction.
- The route is authenticated and tenant/organization scoped.
- The regression covers replay/conflict, concurrent retry convergence, snapshot preservation, authorization denial, tenant isolation, audit-failure rollback and canonical Orders projection.
- Hybrid Offering components appear on converted Order lines with Offering/version/component references.
- Conversion creates an UNPAID payment linkage shell, not captured funds or a ledger posting.
- Conversion does not create a Service Booking, reserve/move Inventory or post a financial ledger entry.

**Correct current classification:** Quote → Commerce Order conversion exists and is regression-covered on the audited main baseline. Do not reopen or rebuild it. The remaining gap is the next traceability/handoff stage.

The Offering contract should be corrected in a separate documentation-only maintenance change after the current owner approves its exact status language. At minimum, distinguish:
1. Offering management foundation — implemented.
2. Offering-aware Quote snapshots — implemented within current B2B Quote contract.
3. Accepted Quote → canonical Commerce Order — implemented and CI-tested.
4. Component → domain request/commitment → execution/evidence traceability — partial/incomplete.
5. Public Marketplace Offering selection — not established in the current checkout path.
6. Complete cross-domain outcome view — not established as a universal capability.

The older Batch B progress and other historical handoffs must also be labeled as point-in-time snapshots, not current status. Do not silently rewrite historical audit conclusions; add a dated superseding status or current-main addendum.

### W.3 Existing authority and handoff map

| Journey fact | Current canonical owner | Current evidence and boundary |
|---|---|---|
| Requirement, Invitation, supplier Proposal and Clarification | Marketplace sourcing capability (target design; durable implementation status must be rechecked) | Distinct from internal Procurement Demand/RFQ and from Discovery Opportunity. |
| Seller commercial Quote | Commerce / B2B Quote | Server-evaluated Catalog and Offering snapshots; Quote lifecycle and acceptance. |
| Accepted sell-side Order | Commerce | B4 conversion preserves accepted Quote facts and conversion lineage. Not the buyer's Procurement Purchase Order. |
| Payment transaction, evidence, refund and settlement | Payment Core | B4 creates only an UNPAID linkage shell; Payment Core owns subsequent financial lifecycle. |
| Physical stock and movements | Inventory | Separate movement/reservation authority; Quote conversion does not reserve or move stock. |
| Service appointment/resource commitment | Service Booking and its resource/scheduling authority | Separate lifecycle; not created merely by Quote conversion. |
| Delivery and fulfillment | Core Fulfillment / Logistics | Existing domain authorities and regressions; handoff is flow-specific, not automatic for every Order. |
| Supplier purchase/receiving | Procurement and Inventory | Buyer-side Purchase Order and receiving remain distinct from seller Commerce Order. |
| Evidence review and trust decision | Trust/Verification and the relevant governance authority | Evidence submission is not the same as verification or eligibility decision. |
| Dispute, appeal and remedy | Governance/Cases plus the affected commercial/operational owner | A case must not rewrite accepted commercial facts or fabricate completion. |
| Overall buyer-facing outcome | Derived experience/read model over owner facts | May coordinate and summarize; must not become a competing canonical commitment authority. |

### W.4 Traceability is the missing connective tissue

The target lineage for a composed or multi-party outcome is:

```text
Marketplace Requirement
  → Invitation(s)
  → Supplier Proposal(s) and Clarification(s)
  → Commerce Quote
  → accepted Quote snapshot
  → Commerce Order
  → Order line / Offering component
  → domain-owned request
  → accepted/rejected domain commitment
  → scheduling / allocation / assignment
  → execution
  → evidence submission
  → evidence review / outcome assessment
  → component completion or exception
  → overall outcome projection
  → Payment / settlement and any dispute or remedy
```

This is a **reference and evidence graph**, not a proposal for a graph database or universal workflow engine. Each edge must be typed, scoped, provenance-bearing and owned by the domain that creates it.

Current evidence establishes the Quote → Order conversion and some Offering metadata on converted Order lines. It does not establish complete durable links from each component/Order line to every relevant operational request, accepted commitment, execution record and evidence record. The commercial-core audit explicitly classifies this area as partial/incomplete.

For Marketplace sourcing, the Requirement/Proposal-to-Quote relationship must also remain explicit. A proposal is not itself a canonical seller Quote; the explicit Commerce handoff remains necessary. The buyer's Requirement and supplier's Proposal must not be rewritten into an accepted Order.

### W.5 Minimum cross-domain lineage contract

Before implementing a shared buyer outcome projection, define the smallest common reference envelope for cross-domain relationships. It should include:

- `relationshipId`: stable identifier for the specific lineage edge or handoff, not a new universal business entity.
- `relationshipType`: explicit semantic edge, such as `QUOTE_LINE_FROM_PROPOSAL`, `ORDER_LINE_FROM_OFFERING_COMPONENT`, `ORDER_LINE_TO_SERVICE_REQUEST`, `ORDER_LINE_TO_FULFILLMENT`, `ORDER_TO_PAYMENT`.
- `source`: owner-qualified source entity and revision.
- `target`: owner-qualified target entity and revision, once created.
- `commercialContext`: Quote/Order and relevant line/component reference, where applicable.
- `participantContext`: represented party, acting participant and explicit authority context where the operation requires it.
- `scope`: tenant/organization/location or external relationship scope as applicable.
- `state`: handoff state owned by the initiating/receiving contract; never copy a domain's state into a new authority without provenance.
- `timestamps`: requested, accepted/rejected, last observed and completed times as separate facts.
- `provenance`: originating command/event/reference and source revision.
- `idempotency/concurrency`: safe retry and stale-write behavior for the handoff.
- `visibility`: audience-specific projection policy; internal provider IDs and private evidence are not public by default.

Do not require every edge to contain every field when irrelevant. Do require owner-qualified references, stable relationship semantics, provenance and safe retry behavior. Prefer existing canonical IDs and audit/outbox contracts where they satisfy these semantics.

### W.6 State model: never flatten a multi-party outcome into one misleading status

The overall experience should derive an understandable summary from component facts while preserving each component's own lifecycle. At minimum distinguish:

- Not requested.
- Request pending delivery.
- Received / awaiting assessment.
- Accepted or rejected by the owning domain.
- Scheduled / awaiting allocation.
- Allocated / assigned.
- In execution.
- Evidence pending.
- Evidence submitted / under review.
- Completed and verified (only where the responsible authority has made that decision).
- Partially completed.
- Blocked / exception.
- Cancelled / withdrawn.
- Unknown / stale / reconciliation required.

These are conceptual cross-domain presentation states, not a universal state enum to impose on Inventory, Booking, Logistics, Fulfillment, Payment or Trust.

Rules:
- A sent command is not an accepted commitment.
- A notification is not proof that a domain accepted a request.
- Order accepted is not Inventory reserved, Booking confirmed, delivery assigned or work completed.
- Evidence uploaded is not evidence verified.
- Payment authorized, captured, settled and reconciled remain distinct Payment Core facts.
- A timeout or missing response is UNKNOWN until the owner domain is reconciled.
- One failed component must not erase already completed components.
- Partial completion, substitution, cancellation, refund and compensation must preserve accepted terms and the affected participant's authority.
- The parent outcome may be `PARTIALLY_COMPLETE`, `BLOCKED` or `RECONCILIATION_REQUIRED` even when some component commitments are complete.

### W.7 Cross-experience and hybrid UI leverage

One lineage contract enables several purpose-built experiences without duplicating commercial state:

| Experience | High-value presentation |
|---|---|
| Public Marketplace / buyer My Activity | One coherent request/Quote/Order/outcome timeline; distinguish pending, accepted, unknown, partial and verified facts. |
| Seller Center | Only the seller's own Quote, Order lines, commitments, required actions, evidence and exceptions. |
| Business Workspace | Cross-channel commercial and operational overview with owner-authorized actions and blockers. |
| Supplier/provider experience | Only the participant's assigned proposal, supply/service commitment, execution and evidence responsibilities. |
| Network Operations | Moderation, trust evidence, policy decisions, escalations and disputes under explicit platform authority. |
| Partner API / embedded experience | Typed, scoped references and status projections; no access to unrelated parties' records. |
| Mobile/PWA offline | Cached public/authorized read models and locally prepared evidence/actions with explicit pending sync; never display local queue state as accepted or verified. |

Use the hybrid UI selectively:
- Stable designed UI for the overall outcome shell and critical decision controls.
- Reactive state for quantities, component selection, progress and exceptions.
- Local-first capture for drafts and evidence queues, with visible provisional state.
- Workflow/state-machine UI for accept/reject, schedule, assign, execute, verify and dispute transitions.
- Streaming/refreshable projections only where a real owner event or polling contract exists.
- Schema-driven UI for bounded, validated evidence and request forms.
- Headless APIs for partners and embedded channels.
- Future generative/agentic presentation remains deferred; human approval and server authority remain mandatory.

### W.8 Reuse and revenue leverage

The strongest reuse is not a new universal workflow engine. It is the same small set of cross-domain contracts and evidence semantics reused across high-value commercial scenarios:

1. **Product + service outcomes:** product Order line links to Inventory/Fulfillment; installation line links to Service Booking; both appear in one buyer outcome.
2. **Wholesale and sourcing:** Requirement → Proposals → Quote → Order → supplier/receiving/fulfillment links, while Procurement retains its separate buyer-side PO.
3. **Agricultural/commercial field outcomes:** a buyer's requirement can compose inputs, transport, field service and evidence without forcing all providers into one Sellify tenant.
4. **Rental and asset use:** commercial acceptance remains separate from asset reservation, handover, return inspection and damage evidence.
5. **Subscriptions/recurring services:** each period or service instance has its own commitment and evidence; recurring billing authority remains distinct.
6. **Cross-border/multi-provider commerce:** seller, logistics, inspection and financial participants keep their own authority and evidence, while the buyer sees one explainable outcome.

This enables new network revenue from sourcing coordination, partner services, verification, logistics/fulfillment integrations and outcome-based propositions. These are opportunity hypotheses, not proven revenue forecasts. Prioritize only after the corresponding participant journey, willingness-to-pay and operating cost are validated.

### W.9 Bounded implementation package — MKT-OUT-01

**Outcome:** make component-level and multi-party commercial outcomes traceable from accepted commercial facts to domain-owned commitments and evidence, without creating duplicate operational authority.

**Prerequisites:**
- Preserve the completed B4 Quote → Order bridge; do not rebuild it.
- Reconcile current main, B4 contract/regression and the exact domain source contracts again before implementation.
- Reconcile the stale Offering/Pricing/Batch B documents through a dated status correction.
- Confirm the Marketplace Requirement/Proposal durable lifecycle and the explicit Proposal → Commerce Quote handoff before including sourcing lineage.
- Keep identity/OIDC implementation paused; use only already-authorized identity/authority contracts.
- No migration number is reserved by this audit.

**Work sequence:**
1. Build a source-backed line-level traceability matrix for Catalog lines, Offering components, Marketplace-originated Quotes, service lines, physical goods, logistics and external seller offers.
2. Identify which canonical domain request/commitment records already exist for each line type and the exact command that creates them.
3. Define owner-qualified lineage references and idempotent handoff semantics. Persist only missing relationships; do not duplicate the owner domain's record.
4. Define the outcome projection as a rebuildable, audience-scoped read model over canonical records/events. It must not authorize or mutate domain state.
5. Add partial/unknown/stale/reconciliation states and explicit exception paths; preserve completed component facts when another component fails.
6. Connect buyer, seller, provider and operator experiences through the same lineage contract, each with a different permission-filtered projection.
7. Validate end-to-end on at least two materially different journeys: (a) Product + Installation + Delivery and (b) Requirement → Proposal → Quote → multi-party fulfillment.
8. Verify retry, timeout-after-commit, duplicate delivery, stale revision, revocation, partial completion, substitution, cancellation, refund and evidence-review paths.

**Acceptance criteria:**
- Each accepted Quote line and Offering component can be traced to its corresponding canonical Order line.
- Each operational request/commitment has a typed, owner-qualified relationship to the originating commercial line where applicable.
- Domain state is read from the domain owner; the outcome projection does not invent or overwrite it.
- Partial, unknown, stale and exception states remain visible and explainable.
- A component failure does not erase successful work or misrepresent the overall outcome.
- Payment authorization/capture/settlement and evidence submitted/verified remain distinct.
- Buyer, seller and partner views reveal only authorized information.
- Existing B4 conversion, Procurement PO, Payment Core, Inventory, Booking, Fulfillment and Logistics authority boundaries remain intact.
- The same contracts support web, mobile/PWA, Workspace, Seller Center and partner APIs without channel-specific business logic forks.
- The outcome projection can be rebuilt from canonical owner records and reliable event/audit references.

**Stop conditions:**
- Stop if the design requires a universal state machine or a new central operational authority.
- Stop if an Order or Offering snapshot is mutated to mirror later domain state.
- Stop if a notification, local queue, provider callback or uploaded evidence is treated as authoritative without owner validation.
- Stop if the proposed lineage duplicates an existing domain record or requires broad speculative schema changes.
- Stop if public/partner projections expose private participant IDs, contact data or evidence.
- Stop if identity/OIDC or platform reviewer authority must be reactivated to make the proposed flow appear functional.

### W.10 Documentation and evidence maintenance decisions

The following source documents are not equally current:
- Current-main commercial-core audit: latest audited commercial authority/status synthesis.
- B4 conversion contract and regression: specific implementation and test evidence for Quote → Order.
- Offering Composition contract v1.0: still useful for invariants and boundaries, but its bridge status is stale against current main.
- Pricing Evaluation contract and Batch B progress documents: require exact current-main reconciliation before being used as delivery authority.
- Part 2 Stages 9B–9G and Commercial Architecture Refinement v1.1: governing target architecture, not claims about current implementation.

**Opportunity:** maintain a compact current-main capability status register with source SHA, evidence date, implementation status, exact tests/CI status and superseded-document pointers. This should replace repeated contradictory status statements, not become another large duplicate architecture document. The existing implementation register is stale and should not be treated as authoritative until refreshed from current main and active PRs.

**Appendix W conclusion:** the next high-leverage commercial capability is not another checkout engine. It is a small, typed, auditable lineage and handoff contract that connects demand and accepted commercial facts to independent operational commitments, execution evidence and truthful outcome presentation. This is the connective layer that makes Sellify a real commercial network.

**Appendix W is documentation-only.** No runtime source, tests, schema, migration, permission, authentication, deployment or production behavior was changed.


---

## Appendix X — Requirement/Proposal → canonical Commerce Quote handoff: source lineage, buyer mapping and offer-target compatibility

**Audit date:** 2026-12-28  
**Main baseline:** `56ce6332571670af1a42bc9bf952aa28dac81014`  
**Related draft chain:** PR #487 → #488 → #489 → #490 (all open, draft, unmerged at audit time)  
**Related audit:** PR #495, Appendices W and U/V  
**Status:** source-confirmed handoff constraints and cross-artifact gap analysis; no runtime validation or implementation.

### X.1 Executive determination

The target Requirement → Invitation → Proposal → Clarification → comparison → selected Proposal → Commerce Quote journey is coherently defined in the draft lifecycle contract (#488). The readiness matrix (#489) correctly says the durable Marketplace sourcing runtime is not ready, and that the existing tenant-scoped Commerce Quote command is the only canonical Quote authority.

This audit confirms three concrete handoff gaps that need to be closed before the journey can be implemented end to end:

1. **Buyer/customer mapping:** current Commerce Quote creation requires a seller-organization-scoped `customerId`. A Marketplace buyer identity or Requirement owner is not automatically a customer record in the selected seller's customer book.
2. **Sourcing source lineage:** current Quote creation stores customer, lines, Pricing/Offering snapshots and audit facts, but the inspected create contract and INSERT do not persist Requirement, Requirement revision, Invitation, Proposal ID/version or buyer-selection lineage.
3. **Offer-target compatibility:** the current Quote creation path resolves Catalog product IDs and Offering selections within the seller's tenant. It does not establish a complete handoff for external seller offer snapshots, unclassified requirement lines or every service/external target kind.

These are not reasons to create a Marketplace Quote engine. They are requirements for a safe adapter and relationship contract around the existing Commerce Quote authority.

### X.2 Reconciled draft artifacts and status

| Artifact | Current draft status | Contribution | Remaining boundary |
|---|---|---|---|
| PR #487 — Proposal submission authorization | Open, draft, unmerged; head `58cbb31a49ff92a9585b23e79795cb6a6113e7e6` | Proposes purpose-specific `marketplace_proposals:submit` and connected seller authority | Permission/delegation policy is not accepted or active |
| PR #488 — Requirement/Invitation/Proposal lifecycle | Open, draft, unmerged; head `436cd1fc047f22b84c7c4be8fe44f1eb0f42a5f3` | Marketplace lifecycle, immutable Proposal versions, explicit seller-authorized Quote handoff | Documentation contract only; no durable sourcing runtime |
| PR #489 — Lifecycle readiness matrix | Open, draft, unmerged; head `d08c7cbc28c8f47db0c13650201dd6a2d309c1bf` | Maps existing capabilities, blockers and safe implementation sequence | Readiness decisions depend on unresolved policy and authority |
| PR #490 — Lifecycle policy decision register | Open, draft, unmerged; head `f5a18f3636d985158a1991997dfa19ce57eee27b` | Makes policy questions and recommended defaults explicit | Recommendations are explicitly not accepted policy |
| PR #495 — Discovery/Requirement-first audit | Open, draft, unmerged | Connects Discovery, Requirement-first sourcing, public references and commercial outcomes | Audit only; no runtime implementation |

The four lifecycle PRs are a stacked documentation chain, not four independent merge-ready changes. PR #495 is a separate documentation-only branch based on main. No merge/rebase was attempted in this audit.

### X.3 Current canonical Commerce Quote command — source evidence

Inspected current-main sources:

| Source | SHA | Relevant responsibility |
|---|---|---|
| `backend/server.js` | `3a9eb659639604d015e1e9456aa5c04ccaf7dce5` | `handleB2BQuotes` route, tenant session, authorization and idempotency boundary |
| `backend/lib/store-sqlite.js` | `d605e67c52c571b1a574c13c9a633c35fde16dfa` | `createQuote`, seller customer validation, Catalog/Offering resolution, Pricing snapshots and persistence |
| `docs/commerce/B4-accepted-quote-to-commerce-order-contract.md` | `61514c060c94d786c09fb39277d3bbc50a4f3c04` | Accepted Quote → seller Order contract |
| `phase0/b4-accepted-quote-to-commerce-order-regression.mjs` | `714d7438d419830fa22393160561b16789603dd2` | B4 conversion regression evidence |

The current route:
- Resolves the seller tenant from the route context.
- Requires an authenticated tenant session.
- Requires existing `b2b:quotes:manage` authorization for creation.
- Requires an `Idempotency-Key` header.
- Delegates to canonical `createQuote(chatId, input, session)`.
- Does not expose a public/tenantless Quote creation endpoint.

The store:
- Resolves the seller's canonical Organization from its tenant.
- Requires a non-empty `customerId`.
- Calls `assertQuoteCustomer(organizationId, customerId)`; the customer must belong to the seller's Organization.
- Requires at least one Catalog item or Offering selection.
- Resolves Catalog product IDs within the seller's tenant/Organization.
- Uses server-side Pricing and immutable line/Offering pricing snapshots.
- Writes Quote, Quote lines, fixed-bundle Offering pricing snapshots, idempotency record and audit event transactionally.

The current idempotency request hash includes customer, currency, items, Offering selections, notes, terms, validity and Quote number. The inspected Quote INSERT persists customer, commercial lines, totals, validity, notes/terms and actor/time. It does not persist the Marketplace Requirement, Invitation, Proposal or selected Proposal version references in the inspected create contract/INSERT/audit payload.

**Implication:** the canonical Quote authority is reusable, but the Marketplace sourcing-to-Quote source relationship is not yet evidenced as implemented. Do not put source IDs into free-text notes or overload the Quote number. Define a typed, provenance-bearing relationship.

### X.4 Gap 1 — buyer identity is not seller customer identity

The Marketplace buyer may be:
- anonymous while browsing;
- locally preparing a Requirement;
- represented by a person;
- acting for a buyer Organization;
- a buyer whose organization already has a customer record in the seller's Workspace;
- a new buyer unknown to the selected seller.

The current Quote authority requires a seller-owned customer record. Therefore:
- A Requirement owner ID must not be passed as `customerId`.
- A public Seller/Listing reference is not a buyer identity.
- A Telegram user ID, email, phone or client-supplied buyer ID is not proof of seller-side customer mapping.
- A buyer Organization ID from another authority is not automatically a seller's customer row.
- A guessed match by name/email/phone must not create a customer relationship or confer commercial authority.

**Required contract:** a seller-scoped buyer/customer relationship mapping that records the verified represented buyer party and the seller's canonical customer record. The mapping is contextual to the seller and can differ between sellers. It must preserve:
- buyer party reference and its authority/provenance;
- seller Organization/customer reference;
- who confirmed or created the mapping and under which authority;
- mapping state (unresolved, proposed, confirmed, rejected, revoked);
- permitted purpose and audience;
- evidence/time and revocation history.

Do not create a universal customer identity registry or duplicate customer master. Reuse the seller's existing customer record; add only the Marketplace relationship/mapping capability if no existing owner contract satisfies this requirement.

Until a valid mapping exists, the selected Proposal may remain selected/awaiting seller response or the seller may request clarification. Do not create a Quote against a placeholder customer. The exact user-facing path needs an explicit policy decision: buyer confirms the party details, seller maps/accepts an existing customer, or an approved external buyer/customer adapter resolves the relationship. This must not restart paused OIDC/provider work.

### X.5 Gap 2 — preserve exact sourcing lineage without contaminating the Quote

PR #488 correctly requires Quote source lineage:
- Requirement ID and exact revision;
- Invitation ID;
- Proposal ID and exact immutable version;
- buyer selection and acting buyer authority;
- seller actor and authority for Quote creation.

Current `createQuote` source inspection does not persist these Marketplace references. The handoff therefore needs an explicit relationship contract.

Recommended ownership:
- Marketplace owns Requirement, Invitation, Proposal, selection and their lifecycle.
- Commerce owns Quote, Quote revisions, accepted commercial snapshot and seller-side Quote state.
- A typed cross-domain relationship links the exact Marketplace source records to the canonical Quote.
- The relationship is not a second Quote, commercial offer or acceptance record.

Minimum relationship facts:
- stable relationship ID and version;
- relationship type (for example `MARKETPLACE_PROPOSAL_TO_COMMERCE_QUOTE`);
- source Marketplace Requirement + revision, Invitation, Proposal + immutable version and buyer-selection decision;
- target Commerce Quote ID + Quote revision;
- seller Organization and buyer/customer mapping references;
- seller actor and buyer actor/authority evidence where relevant;
- created/confirmed timestamps and source revisions;
- idempotency/correlation key and request hash;
- relationship state (prepared, awaiting seller action, Quote created, rejected, expired, superseded, reconciliation required);
- audience/visibility policy and provenance.

Do not require the Quote to copy every Marketplace private field. The Quote only needs the commercial facts it owns; Marketplace retains private sourcing context and a controlled reference to the Quote.

**Retry and consistency:** use the existing Quote idempotency/transaction behavior, plus an explicit stable handoff correlation. A timeout after Quote creation must be reconciled by correlation before retrying. The relationship must not create duplicate Quotes or attach one Proposal version to an unrelated Quote. If the current persistence architecture cannot atomically commit both domains, define a durable pending/reconciliation state and owner-controlled repair; do not pretend a distributed transaction exists.

### X.6 Gap 3 — Catalog/Offering target types and independent sellers

PR #488 permits mixed typed Requirement lines and recognizes independent sellers as first-class participants. PR #489 correctly states that the current Quote command is seller-tenant-scoped and external seller response remains a separate future gate.

The current Quote implementation supports:
- Catalog product lines resolved under the seller's tenant/Organization;
- Offering selections resolved against the seller's versioned Offering/Catalog composition;
- server-side Pricing and immutable commercial snapshots.

It does not establish that all target propositions can be quoted:
- `OTHER/UNCLASSIFIED` buyer Requirement lines are not automatically valid Quote lines.
- External seller offers do not have a fabricated Sellify Catalog identity.
- Public Supplier Network evidence does not become a seller's commercial commitment.
- A Service Requirement needs a valid supported service/Offering target and appropriate commercial terms; do not force it into physical Inventory semantics.
- A multi-provider outcome may require several seller Quotes or a deliberately governed lead/prime-seller Quote plus separately accepted partner commitments. Do not assume one seller Quote can bind all providers.

**Required mapping rules:**
1. A selected Proposal line maps to a seller-owned Catalog item or immutable Offering version only after owner and version validation.
2. A valid external-offer snapshot remains externally owned; use an explicit external seller commercial adapter/Quote contract when supported.
3. Unclassified scope remains clarification/negotiation material until a valid target and commercial representation are agreed.
4. Multi-provider outcomes preserve per-seller/per-provider commitments. A lead seller's Quote must not silently bind another organization's obligations.
5. Pricing must be re-evaluated by the canonical server-side Pricing/Commerce path at Quote creation; Proposal estimates are not accepted prices.

### X.7 Correct end-to-end sequence

The connected-seller journey should be:

1. Buyer prepares a local Requirement draft; local state remains private and provisional.
2. Buyer obtains existing server-verifiable ownership authority before durable Requirement submission.
3. Marketplace accepts a durable Requirement revision with explicit visibility and policy.
4. Buyer issues an Invitation to a specific eligible Seller Participation and Requirement revision.
5. Delivery state changes only with approved adapter evidence.
6. Connected seller actor submits an immutable Proposal version under accepted Proposal-specific authority and APPROVED participation.
7. Buyer clarifies, compares and selects an exact Proposal version; selection is not an award, Quote, acceptance or order.
8. Resolve seller-scoped buyer/customer mapping and validate the seller's canonical target mapping.
9. Seller explicitly reviews the selected Proposal and creates the canonical Commerce Quote using existing tenant session, permission, Pricing, idempotency and audit controls.
10. Persist the exact Marketplace-to-Quote source relationship and reconcile uncertain outcomes.
11. Buyer accepts the canonical Quote through its existing acceptance contract.
12. Existing B4 path creates the canonical seller Order exactly once.
13. Commerce/Payment/Inventory/Booking/Fulfillment/Logistics continue through their respective authorities; outcome lineage tracks them without collapsing states.

For an independent seller, steps 6–10 require a separate approved proof-of-control and external seller Quote adapter. Until that exists, preserve the response as external/unverified evidence and do not create a durable seller-authored Proposal or fabricate a tenant.

### X.8 Bounded next work packages and leverage

**MKT-SOURCE-01 — Seller-scoped buyer/customer mapping**
- Inventory existing customer relationship and buyer organization records.
- Define the mapping authority, confirmation/revocation and privacy contract.
- Verify whether an existing relationship model can be reused before proposing persistence.
- Test wrong seller scope, unconfirmed mapping, revoked mapping, buyer identity mismatch and cross-tenant customer ID.
- No new authentication provider or universal customer registry.

**MKT-SOURCE-02 — Proposal-to-Quote source relationship**
- Define exact immutable source references and stable handoff correlation.
- Reuse canonical Quote creation, Pricing, idempotency, audit and B4 conversion.
- Test duplicate selection, retry after timeout-after-commit, changed Proposal version, Quote replay conflict, seller authorization revocation and cross-seller attachment.
- Ensure Quote and Proposal histories remain separately owned.

**MKT-SOURCE-03 — Typed offer target adapter**
- Inventory supported Product, Service, Offering and external snapshot paths.
- Define only the adapters required by the first validated journeys.
- Keep unsupported and unclassified targets visibly pending/clarification-required.
- No second Catalog, Pricing or Quote engine.

**MKT-SOURCE-04 — Policy and lifecycle gate closure**
- Reconcile PR #487–#490 and accept/amend their policy recommendations explicitly.
- Do not treat draft recommendations as accepted policy.
- Preserve the current identity/OIDC pause and buyer-ownership gate.
- Close privacy, visibility, moderation, delivery, retention, deadline, amendment and dispute policy before durable public sourcing.

### X.9 Acceptance criteria for the first connected-seller handoff

- Only a server-verified buyer Requirement and exact seller-addressed Invitation can produce a durable Proposal.
- Only a currently authorized seller actor can submit the Proposal; Listing management and Supplier Network roles do not imply this authority.
- A Proposal is immutable by version and remains distinct from a Quote.
- Buyer selection points to one exact Proposal version and has no automatic commercial side effect.
- Seller-scoped customer mapping is confirmed and valid before Quote creation.
- The selected Proposal target resolves to the seller's current canonical Catalog/Offering or an explicitly supported external adapter.
- Seller explicitly creates the canonical Quote under the existing tenant-scoped Commerce authorization and idempotency contract.
- The Quote is linked to the exact Requirement revision, Invitation, Proposal version and buyer selection through typed provenance, not free-text notes.
- Repeated/uncertain handoff produces one Quote or a clear reconciliation state, never duplicates.
- Quote acceptance and B4 Order conversion remain unchanged and canonical.
- No automatic Procurement Award/PO, Payment capture, Inventory reservation, Booking, Fulfillment or Logistics commitment occurs merely because a Proposal is selected or Quote is created.
- Independent sellers are not forced into Workspace and are not represented by fabricated tenants/customers/Catalog rows.
- Privacy and seller-to-seller isolation are tested across every read projection.

### X.10 Evidence and decision

**Source-confirmed:**
- #488 explicitly defines Proposal as a versioned Marketplace response, separate from Quote/Order/Procurement records, and requires explicit seller-authorized Quote handoff.
- #489 explicitly marks durable Requirement/Invitation/Proposal runtime as not ready and identifies buyer ownership, seller participation, Proposal permission, public policy and customer mapping as blockers.
- #490 recommendations are not accepted policy; its POL-01–POL-15 gates must not be silently treated as approved.
- Current main Quote route requires tenant session, `b2b:quotes:manage`, and an Idempotency-Key.
- Current main `createQuote` requires a seller-organization customer record and resolves Catalog/Offering targets within the seller's domain.
- Current main Quote persistence inspected here does not include Marketplace Requirement/Invitation/Proposal source references.
- B4 accepted Quote → seller Order remains a separate existing canonical path.

**Not verified:** no runtime sourcing flow, customer mapping, Quote handoff, browser journey, automated test, Android preview or external-seller adapter was executed.

**Decision:** do not begin durable Requirement/Invitation/Proposal or Quote-handoff implementation yet. First close the buyer ownership and seller-specific customer mapping contracts, accept Proposal authority policy, and define the source relationship and target adapter. Then implement one connected-seller vertical slice using the existing Commerce Quote and B4 Order paths. Add independent-seller response as a separate later gate without narrowing the overall Marketplace target.

**Appendix X is documentation-only.** No runtime source, tests, schemas, migrations, permissions, authentication, deployment, issue or PR policy state was changed.


---

## Appendix Y — Canonical Customer reuse and Marketplace buyer authority mapping

**Audit date:** 2026-12-28  
**Main baseline:** `56ce6332571670af1a42bc9bf952aa28dac81014`  
**Related Appendix:** X — Requirement/Proposal → Commerce Quote handoff  
**Status:** source-confirmed Customer-domain reuse analysis; no runtime changes.

### Y.1 Correction and refinement to Appendix X

Appendix X correctly identified that canonical Quote creation requires a seller-Organization-owned Customer record. This appendix refines the proposed work: Sellify does not need a second Customer master or a new universal customer registry.

Current main already contains a canonical Customer domain. The unresolved requirement is not “create Customer”; it is **establish whether a Marketplace buyer party is legitimately represented by, and mapped to, a specific seller-owned Customer record for this commercial interaction**.

A Customer record is a seller's business relationship/contact record. It is not, by itself:
- a verified natural-person identity;
- proof that a person represents a buyer Organization;
- proof of authority to submit a Requirement or accept a Quote;
- a cross-seller identity;
- proof that the seller and buyer have consented to link their records;
- a global identifier suitable for anonymous public discovery.

### Y.2 Current-main evidence

| Source | SHA | Finding |
|---|---|---|
| `phase10.4-CUSTOMER-DOMAIN.md` | `bce4e08a8fb88a1bed6d3f25ba1c6cd62f112743` | Canonical Customer belongs to one Organization; optional default location; business/retail type; seller-scoped CRUD and authorization |
| `backend/lib/store-sqlite.js` | `d605e67c52c571b1a574c13c9a633c35fde16dfa` | Customer persistence, organization scoping, natural-key lookup, sync upsert, business-customer assertion and Quote validation |
| `backend/server.js` | `3a9eb659639604d015e1e9456aa5c04ccaf7dce5` | Tenant-session and central authorization on customer list/get/create/update |
| `backend/lib/store-sqlite.js` — Quote path | same SHA | `createQuote` calls `assertQuoteCustomer(organizationId, customerId)`, which delegates to `assertBusinessCustomer` |
| B4 accepted Quote → Order contract | `61514c060c94d786c09fb39277d3bbc50a4f3c04` | Accepted Quote conversion preserves canonical Customer and Quote lineage on the seller Order |

### Y.3 What the existing Customer domain actually provides

The Phase 10.4 Customer contract describes:
- one Customer owned by one Organization;
- optional default Location without duplicating a Customer per branch;
- customer type `retail` or `business`;
- name, phone, email, address, tax ID, notes, status and source;
- tenant-scoped routes for list, create, get and update;
- authenticated, tenant-scoped Customer routes; owner/manager/cashier customer management and staff view permissions; buyers/viewers cannot manage the seller's customer book;
- local-first customer registry and offline order synchronization;
- preservation of existing B2B accounts, order JSON, offline storage and legacy order name/phone fields.

The accepted Quote-to-Order contract also preserves the canonical Customer and Quote lineage on the seller Order. Marketplace sourcing must therefore resolve into this existing chain rather than create another customer or order association authority.

The store enforces Organization scope when loading a Customer. The Quote path requires a business Customer, not merely any Customer. The `assertBusinessCustomer` helper selects by both Customer ID and Organization ID, returns `CUSTOMER_NOT_FOUND` when it does not exist in that Organization, and returns `B2B_CUSTOMER_REQUIRED` when its type is not `business`.

This is a valuable existing control. Marketplace handoff should call the canonical Quote command and let this owner-side validation remain authoritative.

### Y.4 Existing natural-key synchronization is not a Marketplace relationship contract

Current store logic includes `findCustomerByNaturalKey(organizationId, phone, name)`:
- phone match is attempted first within the seller Organization;
- if no phone is supplied, normalized name matching is attempted among records with an empty phone;
- inactive customers are excluded from that lookup;
- sync upsert can update the matched record or create a new one;
- a supplied Customer ID is resolved only within the current Organization.

The Customer-domain document explicitly characterizes phone/name matching as pragmatic MVP deduplication, with future merge tooling outside its current scope.

**Do not reuse this natural-key matcher as proof of Marketplace buyer-party identity or authority.** Two distinct people or businesses may share contact details or names; details can be stale, shared or mistyped. A match can identify a possible existing seller record, not establish who is acting, whom they represent, or whether they are authorized to commit.

Do not automatically promote a retail Customer to business, change Customer type, merge records, or create a Customer solely because a public buyer supplied a name, phone or email. The seller's existing Customer-management policy and explicit authorized action remain in force.

### Y.5 Correct minimal relationship model

Reuse the current seller-owned Customer as the target. Add a Marketplace-owned, seller-scoped relationship only if no existing approved relationship contract already provides it.

Conceptual relationship:

```
Marketplace buyer party / represented Organization
          |
          | verified representation + seller-side confirmation
          v
Marketplace ↔ seller relationship record
          |
          | references, does not own
          v
Seller Organization → canonical Customer (business)
          |
          | existing Quote validation
          v
Canonical Commerce Quote
```

Minimum relationship facts:
- Marketplace relationship ID and revision;
- buyer party reference qualified by its owning authority;
- represented Organization reference where applicable;
- seller Organization reference;
- seller's canonical Customer ID;
- relationship state: `UNRESOLVED`, `PROPOSED`, `CONFIRMED`, `REJECTED`, `REVOKED`;
- confirmation evidence, confirming actor and authority;
- permitted purpose/scope and visibility;
- effective time, expiry/review time and revocation history;
- provenance and correlation to the Requirement/Proposal/Quote handoff.

The relationship is not a new identity provider, identity proofing system, CRM, customer master or universal party registry. It references existing authority-owned identities and Customer records. If an existing platform relationship can safely provide the needed evidence, reuse it rather than add another table.

### Y.6 Safe interaction and recovery

- **Known confirmed relationship:** the seller's authorized actor can select the mapped business Customer; canonical Quote creation revalidates Organization ownership and business type.
- **Possible natural-key match:** present it only as a seller-side candidate for review. It does not confirm a relationship.
- **No matching Customer:** seller's authorized Customer-management workflow may create a business Customer after collecting appropriate information and evidence; Marketplace must not create it with seller authority it does not possess.
- **Customer exists but is retail:** do not silently convert it. Seller must resolve classification under its existing policy.
- **Mapping rejected/revoked/expired:** block new handoff and preserve historical Quote/source links; do not rewrite old commercial records.
- **Customer becomes inactive or changes:** define whether an already-created Quote remains valid under Commerce policy; do not silently substitute another Customer.
- **Buyer is anonymous/local-only:** buyer can continue private Requirement preparation, but no seller-visible durable relationship or Quote should be inferred.
- **Cross-seller:** each seller has its own Customer authority and mapping. A buyer's mapping to Seller A must not be reused for Seller B.

The precise evidence needed for buyer representation and seller confirmation remains a policy decision. This does not authorize resuming the paused OIDC/provider implementation.

### Y.7 Revised work packages

Replace the broad interpretation of `MKT-SOURCE-01` in Appendix X with this narrower sequence:

1. **Reuse audit:** inventory existing buyer/Organization membership and relationship records; determine whether any existing contract provides verified representation, seller confirmation, purpose, revocation and audit.
2. **Customer compatibility:** verify that the selected seller Customer is active, Organization-scoped and `business`; keep existing Customer CRUD and sync behavior unchanged.
3. **Relationship contract:** define the smallest Marketplace-to-seller Customer relationship contract only if step 1 finds a genuine gap.
4. **Quote handoff:** pass only the canonical seller Customer ID to existing `createQuote`; preserve relationship/source provenance separately.
5. **Seller-side access boundary:** keep customer-book search and mutation within existing Customer-management permissions; expose only a narrow, purpose-limited association response to Marketplace.
6. **Policy and negative validation:** test ambiguous name/phone matches, shared contacts, wrong seller, cross-tenant ID, retail Customer, inactive/revoked Customer, revoked relationship, seller actor without Customer-management/Quote authority, retry, offline preparation and historical record retention.
7. Preserve legacy customer name/phone fields, existing B2B account compatibility and accepted Quote-to-Order Customer lineage.

### Y.8 Leverage across Sellify experiences and channels

One confirmed relationship can be referenced consistently by:
- Marketplace buyer sourcing and My Activity;
- seller portal/Seller Center proposal review;
- Business Workspace Customer and Quote views;
- approved partner API and embedded commerce;
- mobile/PWA offline preparation and later server reconciliation;
- outcome lineage and dispute review.

Each experience receives only the audience-authorized projection. A public Marketplace must not expose seller CRM details, contact data, tax IDs, internal Customer IDs or private relationship evidence. Offline UI can prepare a proposed mapping or selection, but cannot show it as confirmed until the owning authority confirms it.

This gives Seller Center and Workspace a shared commercial relationship without forcing every buyer into a seller's Workspace, duplicating Customer records, or making channel identity authoritative.

### Y.9 Revised decision

**Reuse the canonical Customer domain. Do not build another Customer entity.** The real gap is the authority-backed, seller-specific relationship between a Marketplace buyer party and an existing seller-owned business Customer record, if an existing relationship model cannot already satisfy it.

The natural-key matcher remains an MVP deduplication aid, not identity or representation proof. Existing Quote business-Customer and Organization checks remain mandatory. The Marketplace relationship, if required, must be independently auditable and revocable without changing the authority or ownership of the Customer or Quote.

**Confidence:** high for canonical Customer existence, seller-Organization scoping, Customer-management authorization, Quote validation and accepted Quote-to-Order lineage. The exact Marketplace buyer-principal representation and any pre-existing buyer-to-customer relationship mechanism still require source tracing before a schema or migration is proposed.

**Evidence status:** source-confirmed for the Customer model, seller scoping, sync matching, Quote validation and accepted Quote-to-Order lineage. Not verified for a Marketplace buyer-to-seller Customer relationship because no such end-to-end runtime flow was found in this audit. No tests or browser journeys were run. No implementation, schema, migration, permission, authentication, deployment, issue or PR policy state was changed.


---

## Appendix Z — Buyer-confirmed price and currency at direct Marketplace checkout

**Audit date:** 2026-12-28  
**Source baseline:** `56ce6332571670af1a42bc9bf952aa28dac81014`  
**Purpose:** determine whether the amount/currency shown to a buyer is still the amount/currency the buyer authorizes at the direct Marketplace checkout boundary. This is a narrow commercial-consent check, not a proposal for a new Pricing capability.

### Z.1 Current source evidence

| Source | SHA | Finding |
|---|---|---|
| `app/src/marketplace/checkout.js` | `67020e8a6d0f8af226c800045253f3cbe690cc5a` | Builds checkout line payloads with listing ID, seller/item refs, displayed `price` and `currency`; persists exact request and idempotency key before API submission; retry reuses that exact intent. |
| `backend/server.js` | `3a9eb659639604d015e1e9456aa5c04ccaf7dce5` | Direct checkout handler passes buyer identity, item lines, service details and idempotency key to the store. It does not perform a displayed-price/currency comparison. |
| `backend/lib/store-sqlite.js` | `d605e67c52c571b1a574c13c9a633c35fde16dfa` | `createMarketplaceOrder` resolves seller/item from current Catalog rows. The submitted line `raw.price` and `raw.currency` are not used as pricing authority. It calculates line totals from `catalog_products.price_minor` and derives seller currency server-side. |
| `phase0/phase11.4-marketplace-integrity-regression.mjs` | `e580ba96e56a602176d828ffd2aead7e1b34e263` | Covers quantity rejection, idempotent replay, inventory effects, ETB/KES mixed-currency totals and UNPAID payment allocations. It does not exercise a listing-price or listing-currency change between buyer review and first checkout submission. |

The UI handles `MARKETPLACE_PRICE_CHANGED` and `MARKETPLACE_CURRENCY_CHANGED` in its error paths and tells the buyer to refresh and review the total. The inspected direct-checkout server/store path does not emit those specific errors.

### Z.2 Correct interpretation

**Positive control:** the browser cannot dictate the seller's accepted price by changing the submitted amount. The server calculates from seller-owned Catalog state. This is an important authority boundary and must be preserved.

**Remaining gap:** the buyer's displayed price/currency snapshot is sent but is not compared with the current seller Catalog terms before a new order is created. If the seller changes price or currency after the buyer loaded/reviewed the listing, the server can calculate the order using the newer Catalog value without a demonstrated explicit buyer reconfirmation step.

This is a **buyer-confirmation / commercial-consent consistency gap**. It is not evidence that arbitrary buyer-supplied prices are accepted, not evidence of a Pricing-engine defect, and not a demonstrated production incident.

The existing idempotency behavior is also important: a retry of an already accepted request must continue to return the original result for the same idempotency key and request intent. A stale-price check must not turn a safe retry into a second order or reprice a committed order.

### Z.3 Bounded validation and acceptance

One narrow validation should cover:

1. Buyer loads a listing at price/currency snapshot A.
2. Seller changes the canonical Catalog price and/or currency to B before the buyer's first checkout submission.
3. The first submission must not silently create an order at B without buyer review/confirmation.
4. The response must identify a stable price/currency change outcome, preserve seller Catalog authority, and allow the buyer to refresh and explicitly review the new total.
5. An unchanged snapshot remains purchasable.
6. A retry using an idempotency key for an already committed checkout returns the original order/result and does not reprice, duplicate stock movement or create another order.
7. A manipulated client amount must never become the accepted price.

The implementation should reuse the existing listing snapshot, Catalog, checkout command and idempotency mechanism. Do not add a Pricing engine, price-history subsystem, Quote requirement, new order authority or generalized consent framework for this finding.

### Z.4 Priority decision

**Disposition: validate as a high-value, narrowly bounded direct-purchase trust gap before Marketplace pilot certification.** It directly affects the buyer's understanding of the commercial commitment and the amount they are accepting.

Do not expand this into an implementation task until the exact desired buyer interaction is agreed and the regression contract is clear. If validation shows an existing source path already guarantees buyer reconfirmation, downgrade/close the finding rather than build redundant behavior.

**Out of scope:** buyer identity expansion, Customer mapping, public cancellation, advanced sourcing orchestration, payment-provider activation, AI/agent runtime and general Pricing redesign.

### Z.5 Evidence and limitations

This appendix is source inspection only. No tests, live browser journey, Android preview or production transaction was executed. The regression file's presence and assertions do not establish that its tests passed during this audit. The finding is source-confirmed at the request/store boundary; real buyer-visible impact and exact stale-listing timing still require a functioning journey or a narrowly targeted regression.

**Status:** documentation-only audit addition. No application code, schema, migration, permission, authentication, test, deployment or production behavior changed.


---

## Appendix AA — Refine checkout price-consistency finding after tracing listing refresh

**Audit date:** 2026-12-28  
**Source baseline:** `56ce6332571670af1a42bc9bf952aa28dac81014`  
**Related finding:** Appendix Z.

### AA.1 Additional source evidence

| Source | SHA | Confirmed behavior |
|---|---|---|
| `app/src/marketplace/listings.js` | `90789d378e0f056cefa804850cedc4c82978d592` | `fetchMarketplaceListings()` fetches `/api/marketplace/search`; on a successful non-empty result it replaces in-memory listing data, rebases compatible cart entries, persists the listing cache and rerenders. On fetch failure it retains cached listings for offline operation. |
| `app/src/marketplace/checkout.js` | `67020e8a6d0f8af226c800045253f3cbe690cc5a` | Checkout resolves each cart line against the current in-memory `marketplaceListings` array and falls back to the cart's stored listing snapshot. Opening/submitting checkout does not itself await a new listing fetch. |
| `backend/lib/store-sqlite.js` | `d605e67c52c571b1a574c13c9a633c35fde16dfa` | Order calculation uses the seller Catalog's current price and currency; submitted buyer price/currency do not become authority. |

### AA.2 Corrected interpretation

Appendix Z must not be read as saying that Marketplace never refreshes a cart price. A refresh mechanism exists and can update the listing and cart snapshots when its request succeeds and returns results.

The narrower unresolved condition is the interval after the last successful listing refresh and before the first checkout submission. The checkout modal/submission path uses the current in-memory listing or falls back to a stored cart snapshot; it does not itself guarantee a fresh server read or an atomic expected-price/currency comparison at the order-creation boundary.

Therefore the risk is conditional, not universal:
- If a recent successful listing refresh updated the cart before buyer review, the displayed snapshot may already reflect the new price.
- If the refresh did not happen, failed, returned no results, or the seller changed terms after the last refresh, the buyer's snapshot may be stale.
- The server still protects seller pricing authority, but source inspection does not prove that the buyer explicitly confirms a changed server-side amount before the order is created.

### AA.3 Priority adjustment

Keep this as **one bounded validation item**, not a confirmed production defect and not an implementation mandate.

The decisive test is to change seller Catalog price/currency after the buyer's last successful listing refresh, then submit the checkout. Establish whether the buyer sees and explicitly confirms the new amount before the first order is created. Also verify that a committed idempotent retry returns the original order without re-evaluation.

If the existing UI refresh/review behavior already prevents silent acceptance under the supported journey, close or downgrade the finding. If it does not, specify the smallest server/client contract change that preserves Catalog authority, offline truthfulness and idempotency.

No general price history, Pricing engine, Quote requirement, workflow framework, or new authority is justified by this finding.

**Status:** source-tracing refinement only. No tests, browser journey, Android preview or production transaction was executed. No runtime, schema, migration, permissions, tests, deployment or production behavior changed.

---

## Appendix AB — Public Supplier Network discovery completeness beyond the first 500 participants

**Audit date:** 2026-12-28  
**Related implementation:** PR #467, branch `marketplace/public-supplier-discovery`.  
**Related consumer:** PR #468, buyer Requirement-to-public-supplier matching.

### AB.1 Defect and bounded correction

The public Supplier Network discovery path previously selected only the first 500 eligible participants in organization-name order before applying the search and matching logic in application code. A relevant supplier after that first page could therefore be omitted even when its public profile or published child records matched the buyer's search.

The correction replaces the single fixed first-page read with keyset pagination over the eligible participant set. Pages are ordered by organization name using `COLLATE NOCASE`, then organization ID as a deterministic tie-breaker. The next page uses the last row's name and ID as its cursor. Existing public eligibility rules, visibility filtering, matching, ranking and output limit remain in place.

### AB.2 Regression evidence

A scale regression inserts 500 alphabetically earlier public decoy suppliers and one matching public supplier after them. It then searches for the target's distinctive public profile text and asserts that exactly the target is returned.

- Public Supplier Network discovery workflow: `52369615959` — **PASS**, including the matching supplier beyond the first 500 participants.
- Full Sellify CI workflow: `52369616246` — **PASS**, all five jobs, on PR #467 head `f227ec427ffabbb6a1b16148b821a16015d334e9`.
- Additional supplier trust qualification, discovery HTTP authorization, activation authorization, pricing, cart currency, public seller discovery, local Requirement and Supplier Network capacity/performance visibility workflows on that head also completed successfully.

This establishes the tested completeness case and regression coverage. It is not a claim of production-scale capacity or performance.

### AB.3 Remaining performance and consistency limits

The current implementation still materializes all eligible participant rows before evaluating their public child records. For each participant it separately reads catalog, capabilities, service areas, capacity, commercial terms, qualifications and trust evidence. Keyset pagination removes the silent first-page omission but does not by itself reduce the total candidate work or eliminate the per-participant query pattern.

No latency benchmark, query-count benchmark, concurrent-write consistency test or larger-scale load test was part of the cited passing regression. The result must not be described as a performance optimization or a complete scalability certification.

Before making further performance changes, measure representative participant counts and query counts, then determine whether public search terms and supported filters can be safely pushed into SQL without changing visibility semantics, matching results, stable ordering or the existing Discovery Fabric consumer contract. Avoid raising the page size or introducing a separate search index without evidence.

### AB.4 PR and release boundary

- PR #467 remains draft and unmerged at head `ddf9732e2845b2c27b842748ba25502d8c118da2`.
- PR #468 remains draft and unmerged. Its base points to the exact current #467 head `ddf9732e2845b2c27b842748ba25502d8c118da2`; its current head is `ca15331636f57435811a801d0fad45768e642db1`.
- The stacked history was integrated using clean two-parent merge commits after comparing branch diffs from the shared merge base and confirming disjoint changed paths. The current #468 comparison is 0 commits behind its base. This is merge-based integration, not a linear rebase.
- PR #467 targeted public discovery, performance visibility, authorization, trust, capacity, activation, public seller and currency workflows passed on head `ddf9732e2845b2c27b842748ba25502d8c118da2`. Full Sellify CI run `52376166136`: **PASS**, all five jobs on that exact head.
- PR #468 has been advanced to include the batching optimization. On exact head `ca15331636f57435811a801d0fad45768e642db1`, the Requirement-to-public-supplier regression (`52376422168`), mobile browser persistence (`52376422142`) and other targeted Marketplace/Supplier Network workflows **PASS**. Full Sellify CI run `52376422191` remains in progress.

No merge, deployment, production transaction, schema migration or main-branch change is implied by these test results.

### AB.5 Measured query-count and latency baseline

A test-only benchmark was added to the existing public Supplier Network regression; no production instrumentation or runtime behavior was added.

On PR #467 head `247106b6c364f1c03e588f8df9a29e6678a994bf`:

- Workflow `52372793419` — **PASS**.
- Eligible public suppliers in the fixture: **502**.
- Prepared SQL statements per discovery pass: **3,516** in each of three measured passes.
- Measured durations: **95.30 ms**, **71.94 ms**, **97.76 ms**; median **95.30 ms**.
- The observed statement count matches the current source structure: seven child-collection reads per eligible supplier, plus two participant-page reads for this 502-row fixture.

The fixture deliberately gives the 502 suppliers empty child collections. It isolates the per-participant query overhead but does not represent populated supplier records, production data volume, concurrent requests, cold-start effects or a production database. The timing is a CI-runner baseline, not an SLO or a capacity claim. The result confirms that the >500 pagination correction does not reduce candidate hydration work.

Next performance work should compare the baseline with a measured batched-read design while preserving public visibility, evidence provenance, ranking, filter semantics, deterministic ordering and the existing Discovery Fabric consumer contract. Concurrent-write consistency remains untested.

### AB.6 Public-only child-read batching and measured improvement

The public-only discovery path was changed on PR #467 to batch its seven child collections (catalog, capabilities, service areas, capacity, commercial terms, qualifications and trust evidence) by participant page of up to 500 organizations. The tenant-scoped discovery path remains unchanged because it has relationship-dependent visibility semantics. The batch SQL explicitly selects only PUBLIC child rows; the existing in-memory visibility checks and result shaping remain in place.

A regression guard now requires the 502-supplier fixture to use no more than 20 prepared SQL statements per measured discovery pass.

On exact PR #467 head `ddf9732e2845b2c27b842748ba25502d8c118da2`:

- Public Supplier Network discovery workflow `52376166159`: **PASS**.
- Supplier Network performance visibility workflow `52376166220`: **PASS**.
- Supplier Network discovery HTTP authorization, trust qualification visibility, capacity evidence lifecycle, activation authorization, public seller discovery and cart currency workflows: **PASS**.
- Measured fixture: 502 eligible public suppliers; **16 prepared SQL statements per pass** (three consecutive measured passes).
- Measured durations: 3.86 ms, 3.56 ms and 3.63 ms; median **3.63 ms**.
- Compared with AB.5's earlier 3,516 statements/pass and 95.30 ms median, this fixture observed approximately **99.5% fewer prepared statements** and approximately **96.2% lower median duration**. This is a same-regression CI comparison, not a production performance guarantee.

The test fixture still has empty child collections for the 502 scale suppliers. Existing populated public catalog/capability/capacity fixtures continue to exercise response shaping and visibility, but this benchmark does not yet quantify large populated child collections, memory usage, concurrent requests or concurrent-write consistency. The measured result validates query batching and a substantial reduction in statement preparation for this fixture; it is not production-scale certification. Full Sellify CI run `52376166136` was still in progress when this appendix update was prepared.


---

## Appendix AB.7 — Populated public child-collection batching and trust-visibility boundary

**Audit date:** 2026-12-28  
**Related implementation:** PR #467, branch `marketplace/public-supplier-discovery`.  
**Related consumer:** PR #468, branch `marketplace/requirement-public-supplier-matching`.

### AB.7.1 Expanded populated fixture

The existing public Supplier Network regression was extended rather than creating a parallel test. Its single public supplier fixture now populates all seven child collections read by the public batching path:

1. Catalog listing.
2. Supplier capability.
3. Service area.
4. Capacity signal.
5. Commercial terms.
6. Verified qualification.
7. Trust evidence.

The regression asserts that PUBLIC catalog, capability, service-area, capacity, commercial-term and verified-qualification records are returned. It also adds NETWORK/PRIVATE child records and verifies that those records do not appear in the anonymous public projection. The private capacity record uses a distinct capability subject so it does not collide with the canonical uniqueness key of the public product capacity record.

Trust evidence has a different domain visibility contract: the existing `supplier_network_trust_evidence.visibility` CHECK constraint allows `NETWORK`, `RELATIONSHIP` and `PRIVATE`, but not `PUBLIC`. The fixture therefore creates actual NETWORK trust evidence and verifies that anonymous public discovery excludes it. The test does not invent a public trust visibility state or widen the trust domain's authority model.

### AB.7.2 Exact-head regression and benchmark evidence

On PR #467 exact head `e3d2635600d5354843657b739a4747f6f0fa5499`:

- Public Supplier Network discovery workflow `52378033349`: **PASS**, including populated-child inclusion/exclusion assertions and the >500 participant completeness case.
- Supplier Network trust qualification visibility `52378033345`: **PASS**.
- Supplier Network discovery HTTP authorization `52378033321`: **PASS**.
- Supplier Network capacity evidence lifecycle `52378033404`: **PASS**.
- Supplier Network activation authorization `52378033305`: **PASS**.
- Supplier Network performance visibility `52378033278`: **PASS**.
- Marketplace Public Seller Discovery `52378033376`: **PASS**.
- Marketplace Cart Currency Integrity `52378033283`: **PASS**.
- Marketplace Local Requirement Drafts `52378033259`: **PASS**.
- B2B Pricing Regression `52378033307`: **PASS**.
- Perplexity audit inventory `52378033306`: **PASS**.
- Full Sellify CI `52378033303`: still **in progress** at the time of this update; four of five jobs had completed successfully, and the baseline job was still executing.

The 502-eligible-supplier benchmark continued to measure **16 prepared SQL statements per pass**. Three measured durations were 6.81 ms, 6.64 ms and 6.76 ms; median **6.76 ms**. The scale fixture includes one populated public supplier and the 501-participant scale cohort; this is a CI-runner measurement, not a production latency/SLO or capacity claim. The statement-count reduction relative to the earlier per-supplier baseline remains approximately 99.5%; timing comparisons across separate CI runs should be treated cautiously because runner conditions and populated child rows vary.

### AB.7.3 Stacked Requirement consumer revalidation

PR #468 was advanced to use the exact #467 head `e3d2635600d5354843657b739a4747f6f0fa5499` as its base. The integration used a clean two-parent merge commit after confirming that the #467 delta changed only the existing public Supplier Network regression file and that its path was disjoint from #468's Requirement implementation changes.

- PR #468 head: `f540b17ef96987785b9d5d5c0061ed6bf35234ac`.
- GitHub comparison: 24 commits ahead, 0 behind; merge base exactly the #467 head above.
- Requirement-to-public-supplier matching workflow `52378160291`: **PASS**.
- Local Requirement drafts `52378160318`: **PASS**.
- Supplier Network discovery HTTP authorization `52378160517`: **PASS**.
- Marketplace Public Seller Discovery `52378160219`: **PASS**.
- Marketplace Cart Currency Integrity `52378160235`: **PASS**.
- Local Requirement browser persistence `52378160320`: **PASS**. Logs confirm IndexedDB save/reload/resume/edit/delete and no Requirement/RFQ/invitation write requests at the 390×844 touch-enabled Chromium viewport.
- Full Sellify CI `52378160216`: still **in progress** at the time of this update.

### AB.7.4 Remaining evidence limits and release boundary

The populated fixture proves projection and visibility behavior for the tested records; it does not establish large-scale performance with many populated suppliers, memory bounds, concurrent-read/write consistency, or physical Android-device/browser behavior. The 390×844 browser test is mobile-sized Chromium coverage, not a physical Android certification.

PRs #467 and #468 remain draft and unmerged. No merge to `main`, deployment, production transaction, schema migration or production behavior change is implied by these test results.


### AB.7.5 Full CI completion follow-up

The previously pending PR #467 full Sellify CI run `52378033303` has now completed: **PASS — all five jobs succeeded** on exact head `e3d2635600d5354843657b739a4747f6f0fa5499`. This completes the full-CI validation statement in AB.7.2. It does not change the evidence limits in AB.7.4: no production-scale, populated-many-supplier, concurrent-write or physical Android certification is claimed.


### AB.7.6 PR #468 exact-head full CI completion

The previously pending PR #468 full Sellify CI run `52378160216` has completed successfully on exact combined head `f540b17ef96987785b9d5d5c0061ed6bf35234ac`: **PASS — all five jobs succeeded**. The exact-head targeted workflows and browser persistence regression listed in AB.7.3 also passed.

This closes the full-CI validation gap for that branch head. The result is CI evidence only: it does not certify a physical Android device, production behavior, real buyer identity/authority, durable server-side Requirement submission, supplier operational availability, or a complete commercial sourcing-to-Quote journey. PR #468 remains draft and unmerged; no deployment or `main` change is implied.


### AB.7.7 Expanded Requirement-to-public-supplier browser journey — latest exact head

On PR #468 exact head `d9c570d6434dbb4e5e310dc7861429f7695984a6`, the expanded `Marketplace Local Requirement Browser Persistence` workflow `52381716302` completed **PASS**. The browser log records the complete tested sequence: save Requirement to IndexedDB, reload and recover it, invoke public supplier discovery, render the returned fixture supplier and its public product/capability/service-area fields, then resume/edit/delete the Requirement. The fixture response was HTTP 200 and contained supplier `Public Coffee Supplier Test`, product `Washed Coffee Grade 1`, capability `Bulk coffee supply`, and service area `Shakiso, Ethiopia`.

The same browser run logged: `Marketplace local Requirement save → IndexedDB → reload → public supplier discovery → resume/edit → delete: PASS` and `Public supplier browser results; explicit public-only GET; no Requirement/RFQ/invitation writes; mobile viewport 390×844: PASS`. It verifies exactly one Requirement-description search request and separately checks that all observed discovery requests use the explicit public-provider allowlist. This is touch-enabled Chromium at a mobile-sized viewport, not physical Android certification.

Targeted workflows on the same exact head also passed: Requirement-to-public-supplier matching `52381716306`, Supplier Network discovery HTTP authorization `52381716293`, Marketplace Public Seller Discovery `52381716297`, Marketplace Cart Currency Integrity `52381716269`, and Marketplace Local Requirement Drafts `52381716354`.

Full Sellify CI run `52381716311` was still **in progress** when this appendix was recorded: four of five jobs had completed successfully, while the Node 24 baseline job was executing its long regression sequence. Do not infer full-CI completion from the targeted workflows. PR #468 remains draft and unmerged; no deployment, production transaction or `main` change is implied. Existing evidence limits in AB.7.4 remain in force.


### Full Sellify CI completion — exact latest head

The previously pending full Sellify CI run `52381716311` has completed successfully on exact PR #468 head `d9c570d6434dbb4e5e310dc7861429f7695984a6`: **PASS — all five jobs succeeded**, including the Node 24 baseline job. The expanded browser journey `52381716302` and the targeted workflows recorded in AB.7.7 also passed on this exact head. This closes the CI-pending status stated in AB.7.7. PR #468 remains draft and unmerged; no production deployment, physical Android certification, durable server-side Requirement submission, verified buyer authority, supplier operational availability or complete sourcing-to-Quote transaction is established by these tests.
