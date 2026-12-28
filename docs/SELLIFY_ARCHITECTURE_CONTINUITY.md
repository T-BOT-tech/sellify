# Sellify Architecture Continuity and Agent Handoff

**Last updated:** 2026-12-28  
**Applies to:** ChatGPT, Codex, Claude, Gemini, other AI agents, contributors and reviewers working on Sellify  
**Repository:** `T-BOT-tech/sellify`  
**Purpose:** Preserve accepted strategic decisions and completed architecture exploration so future sessions and agents can continue without repeating work.

> This is the current strategic architecture handoff. It is not an implementation register, repository audit, release certification, or authorization to change code. Verify implementation against the current repository and exact runtime evidence.

## 1. Start here — required agent procedure

Before planning or changing Sellify:

1. Read the root [`AGENTS.md`](../AGENTS.md) and accepted ADRs it identifies.
2. Read this handoff. It records decisions and exploration already completed; do not reopen settled subjects without new evidence or explicit product-owner direction.
3. Read the [documentation index](README.md). Refresh the [Implementation Register](SELLIFY_IMPLEMENTATION_REGISTER.md) against live `main`, open PRs and branches before relying on its operational status. Its dated snapshot is not proof of today's state.
4. Use the governing source corpus listed in Section 3 when available in the active project. The user-provided Part 1 and Part 2 files are strategic sources; they are not automatically repository files.
5. Inspect current source, migrations, contracts, callers, tests, open PRs and exact commit before making implementation claims or proposing code changes.
6. Reuse or extend the existing authoritative document/register. Do not create parallel inventories, decision logs, capability registries, audit frameworks or handoffs.
7. Report evidence honestly: distinguish accepted decision, proposal, source observation, implemented behavior, executed test, release and real business validation.

**No implementation authorization is implied by this handoff.** Unless the product owner explicitly authorizes a specific change, do not modify application code, schema, migrations, configuration, branches, commits, deployments or provider settings.

## 2. Product identity and governing direction

Sellify is a **Commerce OS and commercial network**, not a generic Business OS. Its 2033 ambition is to connect commercial discovery, intent, matching and composition, negotiation, commitment, execution, trust, evidence, settlement and expansion.

The repository, existing code, tests, historical handoffs, current limitations and implementation convenience are evidence—not authority over the future product. Do not narrow the strategic vision because a capability is missing today. Do not preserve existing implementation automatically; disposition can be KEEP, ADAPT, REPLACE, REMOVE, QUARANTINE or BUILD based on evidence.

Decision hierarchy:

1. Latest explicit product-owner direction and accepted decisions.
2. 2033 strategic vision and governing product requirements.
3. Product and experience architecture.
4. Commerce/domain authority architecture.
5. Technology and operating architecture.
6. Current implementation evidence and repository assessment.
7. Delivery sequencing.

The six-layer Stage 9C architecture and the three-layer Section 74 capability model complement one another; neither replaces the other. Logical capability boundaries do not automatically imply separate applications, services, databases or deployments.

### 2033 principles

- **Channel independence:** browser, mobile/PWA, POS, embedded, API and partner access must not dictate domain authority.
- **Experience independence:** Marketplace, Business Workspace, Seller Portal, Partner and Network Operations have distinct journeys and release needs while reusing governed capabilities.
- **Capability composability:** products, services, rentals, subscriptions, bundles, sourcing and outcome propositions compose governed capabilities rather than duplicate engines.
- **Network interoperability:** external organizations and systems participate through explicit, replaceable contracts.
- **Multi-party identity and authority:** person, organization, external application and future automated participant identities require explicit relationship, role, scope, purpose and authorization. An API key is not business authority.
- **Evidence-based trust:** issuer, provenance, validity, applicability, limitations, assessment and disclosure scope remain explicit.
- **Responsibility per capability:** Sellify-owned and externally owned capabilities can coexist inside the same broad domain without confusing authority.
- **Reuse must be proven:** reuse shared mechanisms where invariants align; preserve specialized domain lifecycles where they differ.

Sellify remains focused on commerce. It can coordinate external HR, ERP, accounting, manufacturing, logistics, healthcare, government and other systems without automatically absorbing their responsibilities.

## 3. Governing source corpus and precedence

Use the newest user-approved version available. If two sources conflict, follow the hierarchy above and do not silently treat a historical implementation document as current product authority.

1. **Part 1 — Foundation and Stages 2–8:** `Sellify_Part_1_Foundation_and_Stages_2_to_8.md`. Foundational vision, 2033 boundary and R1–R5+ principles.
2. **Part 2 — Stages 9B–9G:** `Sellify_Part_2_Stage_9B_to_9G.md`. Product/experience separation, six-layer architecture, domain/capability model, technology and transition sequencing. Supersedes Part 1 where sequencing or wording differs, except where the user has explicitly preserved a prior rule.
3. **Commercial Architecture Refinement v1.1:** `Sellify_Commercial_Architecture_Refinement_and_Implementation_Plan_v1.1.docx`. Catalog → Offering Composition → Pricing → Commercial Terms → Commerce → Payment/Settlement boundaries and operational handoffs. A proposed architecture, not proof of implementation.
4. **December 22 Experience & Architecture Blueprint:** connecting synthesis for experience journeys, hybrid UI and journey-to-screen/API/domain traceability. Not implementation certification.
5. **Capability Leverage & Implementation Blueprint v1.1:** prioritization, reuse, source verification, implementation governance, evidence classification and pilot sequencing. Not an implementation certification or authority to create parallel frameworks.
6. **Accepted ADRs in `docs/architecture/decisions/`:** binding recorded decisions. ADR-001 is summarized below.
7. **Historical handoffs, old ZIPs, repository snapshots, code, tests, PRs and phase records:** evidence only; check their date, commit, scope and status.

The ingestion prompt is subordinate to the governing source corpus. The older UI/Commerce Marketplace architecture ZIP is reference material only. Preserve `SELLIFY_AI_HANDOFF.md` unchanged as protected historical continuity; do not follow its stale instructions over current `AGENTS.md`, accepted ADRs and the governing source corpus.

## 4. Settled product and architecture decisions

### Product experiences and channels

- Marketplace, Business Workspace, Seller Portal, Partner interfaces, embedded commerce and Network Operations are distinct experiences over shared governed capabilities.
- Seller audiences include internal and independent external sellers; do not force every independent seller into the internal Workspace.
- Web-first and shareable-link capable. Mobile/PWA is an experience/access channel, not a separate commerce authority.
- **ADR-001 (accepted 2026-12-28):** Telegram Bot and Telegram Mini App are excluded as required or planned implementation channels for Releases 1 and 2. A future Mini App may only be an optional access surface to the same Sellify web experience after R2; messaging is a separate optional channel. Telegram is not identity, authorization, commercial record or operational prerequisite. Do not reopen without explicit product-owner direction and a superseding ADR.

### UI architecture

Use a deliberately hybrid architecture:
- Stable, designed UI and shared components.
- Reactive and event-driven UI.
- Selective local-first/offline behavior.
- Validated schema-driven and cached server-driven UI where appropriate.
- Workflow/state-machine behavior and explicit status presentation.

AI/agent runtime is excluded from R1/R2. Keep future compatibility where it is inexpensive and safe, but do not build an AI/agent platform now.

### Commercial and domain authority

- Catalog owns canonical product/service identity.
- Offering Composition creates reusable commercial propositions from Catalog references; it is not another Catalog.
- Pricing evaluates price in context; clients do not supply trusted totals.
- Commercial Terms represent eligibility and conditions; do not create another authority without evidence.
- Commerce owns accepted quotes/orders and immutable commercial snapshots.
- Payment and Settlement remain distinct from Commerce and from provider execution.
- Inventory owns stock facts/movements when Sellify Inventory is the authority; external inventory can remain authoritative under an explicit integration contract.
- Warehouse, Fulfillment, Logistics, Service Booking, Rental, Accommodation, Production, Clinical Encounter, Learning Management and other domain authorities retain their own commitments, state machines and invariants.
- Experiences, channels, notifications, read models, analytics and orchestration do not become canonical business authorities.
- Evidence is not the same as a claim, document, verified fact or decision. Uploading evidence does not prove the claim.
- Request, feasibility, authorization, commitment, execution, evidence, verification and accepted outcome are distinct.
- Identity, membership, role, permission, operational responsibility, qualification, assignment, delegation and representation are distinct.
- External provider integration follows canonical contract → adapter → provider, with explicit ownership, direction, mapping, idempotency, conflict handling, reconciliation and exit strategy.
- Acknowledgement is not acceptance; acceptance is not execution; execution is not verified completion.
- Unknown is not success. Offline queued is not server accepted. Stale evidence is not current authority.

## 5. Completed architecture exploration — cumulative tranche ledger

**Tranches 1–22 have been discussed.** The following records the scope completed so future agents do not repeat it. These are conceptual architecture findings, not claims that all capabilities exist in code.

| Tranche | Subject | Completion |
|---|---|---|
| 1 | Returns, after-sales, remedies and dispute boundaries | Conceptual findings; durable Return implementation was not demonstrated in the scoped historical inspection. |
| 2 | Documents, evidence, Case coordination and obligations | Responsibilities and distinctions reconciled; universal implementation not verified. |
| 3 | Communication, notifications, work queues, handoffs and approvals | Concepts and authority boundaries reconciled. |
| 4 | Organization operations, workforce, roles, responsibilities, delegation and resources | Identity/role/qualification/assignment boundaries reconciled; broad implementation unverified. |
| 5 | Project, field operations, work orders and execution | Project/work-order/Commerce-order/task distinctions reconciled; full capability unverified. |
| 6 | Agriculture and agribusiness operations | Capability groups, farm/plot/harvest distinctions and buyer disclosure boundaries reconciled. |
| 7 | Manufacturing, processing and production operations | Production/BOM/material/quality/Inventory boundaries reconciled; full capability unverified. |
| 8 | Digital products, software, content, subscriptions and platform services | Transaction/entitlement/payment/provisioning/usage distinctions reconciled. |
| 9 | Healthcare and medical service operations | Clinical Encounter, patient/representative, consent, diagnostics and pharmacy boundaries reconciled; legal/implementation readiness unverified. |
| 10 | Education, training and learning operations | Course/enrollment/session/assessment/credential distinctions reconciled; implementation unverified. |
| 11 | Professional services and consulting | Engagement/project/contract/deliverable/time/billing boundaries reconciled. |
| 12 | Rental, leasing and shared-use operations | Rental custody, reservation, inspection, deposits, asset and maintenance boundaries reconciled. |
| 13 | Cross-domain capability composition | Section 74 three-layer model reconciled with Stage 9C six-layer architecture. |
| 14 | Audit framework and anti-rework controls | Existing Blueprint/FUX/DoD controls reused; no parallel audit framework recommended. |
| 15 | Architecture baseline reconciliation | Source precedence, historical-vs-current evidence and eight unresolved questions recorded. |
| 16 | Canonical authority and capability boundary reconciliation (U-01/U-02) | Conceptually reconciled; implementation map unverified. |
| 17 | Commercial-to-operational handoffs (U-03) | Handoff contract, five example journeys, failure/recovery and candidate acceptance tests defined. |
| 18 | Identity, authority, organization relationships and delegation (U-04) | Authorization inputs, delegation lifecycle and participant journeys reconciled. |
| 19 | Evidence, documents, provenance and verification (U-05) | Claim/document/evidence/assessment/decision lifecycle and disclosure/storage controls reconciled. |
| 20 | Experience, channel, offline and synchronization contracts (U-06) | Cross-channel states, offline command boundaries, idempotency and recovery reconciled. |
| 21 | External authority, integration contracts and provider replaceability (U-07) | Four authority patterns, integration contract, conflict/reconciliation and provider transition reconciled. |
| 22 | Capability readiness, release proof and business validation (U-08) | Existing Blueprint/FUX/DoD controls applied; delivery readiness distinguished from real business validation. |

### Cross-cutting conclusions from the tranches

- Do not flatten specialized domain lifecycles into a generic workflow.
- Reuse shared technical primitives—identity/scope, time, idempotency, concurrency, events/audit, evidence references, adapters and error/recovery semantics—only where their invariants align.
- Keep canonical business records in their owning domains. Read models and queues are projections, not duplicate authorities.
- Cross-domain journeys need stable references, correlation, idempotency, explicit receiver acceptance, partial outcome representation and reconciliation.
- A Case can coordinate investigation and remedy without replacing Return, Payment, Logistics, Inventory, Warranty or other domain authority.
- Documents and evidence need provenance, original/derivative relationships, integrity, access, retention and assessment history; a hash proves byte integrity, not truth.
- Offline capture and drafts may be useful; consequential actions require server-side authorization and domain acceptance where the relevant contract requires it.
- Provider replacement must preserve existing commitments, identifiers, events, observations and evidence.
- Release readiness requires end-to-end journey proof, server-side security, failure recovery, operations/observability, migration/rollback and truthful UI state. Real business value requires real participant use and outcome evidence.

## 6. Eight reconciled architecture questions

All eight questions are **conceptually reconciled**. This does not certify their implementation.

- **U-01:** Who owns each canonical fact and state transition?
- **U-02:** Which capabilities are genuinely reusable versus merely similar?
- **U-03:** How does a commercial promise become an accepted operational commitment and verified outcome?
- **U-04:** Who may act, for which organization, under what scope, purpose and delegation?
- **U-05:** How are claims, documents, evidence, provenance, assessment and decisions distinguished?
- **U-06:** How do experiences/channels share truthful state, including offline work and synchronization?
- **U-07:** How are external authorities and providers integrated, reconciled and replaced?
- **U-08:** What evidence proves a capability is implemented, integrated, verified, released and validated in business use?

## 7. Current status — do not overclaim

- Architecture exploration: **22 tranches discussed; U-01–U-08 conceptually reconciled.**
- Product/architecture decisions: recorded in this handoff and accepted ADRs where applicable.
- Repository implementation assessment for the eight questions: **not performed as part of this exploration; not verified.**
- Current tests, CI, runtime, production deployment, backup/restore and business usage: **not certified by this exploration.**
- No code, schema, migration, runtime, deployment or provider changes were made by the architecture exploration.
- The Implementation Register's 2026-11-21 snapshot must be refreshed before using its branch/PR/test status for a current task.
- Open PRs and branch inventory change over time. Inspect live GitHub before planning work.

Do not convert conceptual findings or candidate acceptance tests into claims of implemented tests.

## 8. Next valuable activity — source-backed pilot readiness assessment

Do not add another industry survey, architecture taxonomy, audit framework or general-purpose register. The next useful activity is to establish which **one complete, commercially meaningful Sellify journey** is closest to reliable real use.

Recommended sequence:

1. Refresh the live `main` SHA, open PRs, branches and current Implementation Register.
2. Select one candidate journey based on real demand, readiness, risk, reuse and ability to validate an outcome—not merely because code already exists.
3. Trace the complete participant journey across Marketplace/Seller/Workspace/Partner as applicable, UI, API, canonical records, authorization, integrations, events, evidence, operations and recovery.
4. Inspect exact source, migrations, callers, tests and runtime evidence. Classify each requirement using the existing Capability Blueprint evidence categories; do not invent a second status taxonomy.
5. Identify only the gaps that block the selected outcome. For each, name the existing artifact/authority to update, dependency, non-goals, exact acceptance evidence and risk.
6. Recommend the smallest safe next action. Do not implement until the product owner authorizes that specific action.
7. After a real pilot, measure outcomes and support/recovery burden. Test a second materially different scenario before claiming broad reuse.

### Current repository workstream evidence snapshot (2026-12-28)

The live `main` baseline was `a7300b7686acc60a43d550cadf08b8b027def065`. Comparing it with the Marketplace audit baseline `56ce6332571670af1a42bc9bf952aa28dac81014` shows five commits ahead, all limited to agent instructions, ADR-001 and the documentation index; no application/runtime source files changed. The source findings in the two Marketplace audit drafts below therefore remain relevant to the current code baseline, subject to review and exact-source verification before implementation.

There were 80 open PRs in the 2026-12-28 live check. Many Marketplace PRs are deliberately stacked; branch counts and PR titles are not independent work counts. Inspect live GitHub and ancestry before planning or merging anything.

Existing work to reuse:
- [MKT-AUD-11D — Listing targets, Offering publication and external-offer lifecycle, PR #494](https://github.com/T-BOT-tech/sellify/pull/494) — draft, unmerged source-backed audit.
- [MKT-AUD-11E — Discovery Fabric, Public Marketplace and requirement-first sourcing, PR #495](https://github.com/T-BOT-tech/sellify/pull/495) — draft, unmerged cross-workstream source/branch audit.
- Public discovery implementation sequence: [PR #465](https://github.com/T-BOT-tech/sellify/pull/465) local-only Requirement drafts → [PR #466](https://github.com/T-BOT-tech/sellify/pull/466) public seller discovery → [PR #467](https://github.com/T-BOT-tech/sellify/pull/467) public Supplier Network discovery. All are draft and unmerged.
- Marketplace Requirement/Invitation/Proposal lifecycle contract: [PR #488](https://github.com/T-BOT-tech/sellify/pull/488), with readiness and policy follow-ups #489–#491.
- Proposal-to-Commerce Quote handoff contract: [PR #481](https://github.com/T-BOT-tech/sellify/pull/481).
- Seller participation and Listing runtime work is separately represented by #447, #450 and #451.

The MKT-AUD-11E draft records exact-head CI success for #465–#467, but it also records that the local Requirement regression does not prove browser IndexedDB save/reload/resume behavior and no functioning Android browser preview was exercised. It identifies public Supplier Network provider issues that require correction or explicit limitation before integration: advertised unit/date filters not applied, publication timestamp omitted from the evidence projection, public capacity subject-ID exposure needs review, and a 500-candidate scan ceiling. Do not describe the entire buyer journey as verified because CI passed.

The same audit says durable buyer Requirement submission requires a server-verifiable buyer principal/represented-party authority. Connected-seller Proposal authorship requires an explicit seller-side authority; existing Marketplace order roles do not automatically grant Proposal authorship. A seller-side Quote handoff also requires a verified buyer Customer relationship and explicit seller action. The current Customer contact match is not proof of buyer identity or representation. Authentication/OIDC implementation remains paused; do not resume it or invent identity mappings as a shortcut.

**Most actionable next bounded activity:** review the existing MKT-DISC-02A recommendation in PR #495. The initial source review below narrows the decision; it is a recommendation, not an accepted contract or implementation authorization.

#### MKT-DISC-02A — initial source review (proposed, not accepted)

Current-main files inspected:
- `backend/lib/discovery/unified-discovery.js` — existing `UNIFIED_DISCOVERY_VERSION` 1.0 response envelope and `unifiedDiscoveryContract()`.
- `backend/lib/discovery/provider-registry.js` — existing provider registration with provider version, entity types, capabilities and filters.
- `backend/lib/discovery/opportunity-model.js` — existing derived, non-persistent opportunity and action normalization.
- `backend/lib/discovery/marketplace-product-provider.js`, `marketplace-organization-provider.js`, `supplier-network-provider.js` — existing current-main provider projections.
- `backend/server.js` — `handleUnifiedDiscovery` provider selection and private Supplier Network authorization boundary.

Recommended decision:

1. **Extend the existing Discovery Fabric contract.** Keep `unifiedDiscoveryContract()` and `discoverUnified()` as the one composition authority. Do not create a second registry, search engine, result database or action framework.
2. **Type only source-backed result kinds initially.** Current main establishes product, seller-organization and tenant-scoped supplier candidates. The separate `supplier-network.public` provider exists only in an unmerged branch. Offering and external-offer result kinds remain out until their source contracts and adapters are real.
3. **Replace executable-looking route hints with semantic affordances.** Current provider actions carry raw HTTP methods and paths. The response should identify the owning authority, target reference, action meaning and preconditions—not tell a client to execute an arbitrary route. The owning domain must validate and execute its own command.
4. **Preserve source provenance and uncertainty.** Distinguish contract version, provider version and canonical source revision. Carry per-evidence issuer/source, observed time and validity where the source actually supplies them. Missing revision/time remains `UNKNOWN`; never substitute discovery evaluation time for evidence freshness.
5. **Represent provider-level partial failure.** Current federation calls providers sequentially and aborts when one throws. Add explicit provider outcomes such as `SUCCESS`, `PARTIAL`, `UNAVAILABLE`, `TIMED_OUT` and `NOT_REQUESTED` so one provider outage is not misrepresented as no supply or allowed to erase successful results.
6. **Enforce public/private provider selection on the server.** Current `handleUnifiedDiscovery` accepts requested provider IDs and requires a tenant session when the private `supplier-network` provider is included. Keep that private boundary. Add an explicit server-side public provider allowlist before the separate public Supplier Network provider is exposed; a client-supplied provider list or audience is not authorization.
7. **Use three-valued preconditions.** Discovery-time preconditions are advisory: `SATISFIED`, `UNSATISFIED`, `UNKNOWN`. Recheck authorization, eligibility, freshness and domain rules when the participant performs the action.

Minimum acceptance evidence for this decision:
- Positive/negative schema fixtures for each currently supported result kind and rejection of unknown kinds.
- Public request cannot invoke tenant-only providers; private provider still requires server-side session and permission.
- Public supplier fields and references are allowlisted; internal IDs and private evidence do not leak.
- Stale/missing source revision or evidence timestamps remain explicitly unknown.
- A provider timeout/failure preserves other providers' successful results and reports the affected provider.
- No discovery affordance itself creates a Requirement, Invitation, Proposal, Quote, Order, Payment, Inventory reservation or operational commitment.
- Every action maps to a real owning-domain journey and is revalidated by that authority.

**Non-goals:** no persistent search index, new search stack, universal action registry, new workflow engine, durable Marketplace Requirement API, identity/OIDC work, new transaction route, AI/agent runtime or microservice split. The immediate value is contract safety and truthful federation, not abstraction for its own sake.

This is a bounded contract decision using existing code and existing audit PR #495. It should be reviewed and accepted before any MKT-DISC-02B schema/validator or runtime task is opened.

For a first low-risk public Marketplace pilot, local-only Requirement preparation plus public discovery is a candidate, but it is not a complete durable sourcing or commercial transaction. A full Requirement → Invitation → Proposal → Quote journey remains gated by the buyer and seller authority decisions. The physical-product → accepted order → Inventory/Warehouse → Fulfillment/Delivery journey remains another candidate; compare its real demand and current readiness rather than selecting it automatically.

Do not merge any of these draft PRs or implement their recommendations without the specific product-owner authorization required by repository instructions.

### What a pilot must prove

- A real participant can complete the intended journey without hidden manual intervention.
- Every consequential fact and transition has one canonical owner.
- Server-side authorization and organization isolation hold, including negative cases.
- Duplicate retries, concurrency, stale data, partial acceptance, timeouts and unknown outcomes are handled safely.
- Payment, operational and customer-facing statuses remain distinct and truthful.
- Evidence supports the claimed outcome and can be retrieved by authorized participants.
- Operators can detect, diagnose and recover failures.
- Release/rollback and backup/restore requirements are met for the deployment scope.
- Real participants achieve a measurable benefit; establish a baseline before setting targets.

## 9. How to maintain this handoff without creating paperwork

- This file is the single concise strategic architecture continuity entry point for future agents. Root `AGENTS.md` must link to it; `docs/README.md` indexes it.
- Update this file only when an accepted decision, completed tranche, current next action or material source-precedence rule changes.
- Keep implementation status in the existing Implementation Register and source/runtime evidence in the relevant existing audit, test, PR or release artifact. Do not copy branch inventories or CI tables here.
- Keep detailed domain contracts and audits in their existing owning documents. Link them rather than duplicating them.
- Preserve historical records; do not rewrite protected handoffs or silently erase prior decisions.
- Each future continuation should state: current tranche/activity, settled decisions, evidence and confidence, verified vs. unverified implementation, open gaps, existing artifacts reused, non-goals and the next concrete action.
- A new document, register, abstraction or capability is justified only when an existing authoritative artifact cannot serve the need and the new item prevents a demonstrated failure or meaningful repetition.

**Continuation checkpoint (2026-12-28):** Tranche 22 complete; U-01–U-08 conceptually reconciled; no implementation certification; next activity is a live-source, end-to-end pilot readiness assessment.