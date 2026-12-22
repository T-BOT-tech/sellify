# Marketplace and Supplier Network Capability Activation and Reuse Audit

**Document type:** Product-first capability activation, experience separation and cross-domain authority audit  
**Version:** 1.0  
**Status:** Proposed; source-derived; no runtime changes authorized by this document  
**Repository baseline:** `main` at `ecd78b2d3c3bc72c345a76ea51272b0b12a46ad9`  
**Product baseline:** Sellify Part 2 (Stages 9B–9G) supersedes earlier Part 1 wording where they differ  
**Scope:** Public Marketplace, Commerce Marketplace, Catalog, seller channel configuration, Supplier Network, Discovery Fabric, Procurement/Sourcing, and Payment/Order boundaries

---

## 1. Purpose and decision method

This audit evaluates the current repository against the target product architecture, not the reverse. It distinguishes:
- a connected user-facing product journey;
- an implemented domain authority or backend contract;
- a read-only projection/federation;
- a UI or regression fixture that does not prove end-to-end execution;
- a missing independent product experience;
- a missing capability that must remain in the full destination.

Repository dispositions are **KEEP, ADAPT, REPLACE, REMOVE, QUARANTINE, BUILD**. These apply to individual capabilities or seams, not automatically to whole domains.

Evidence labels:
- **Connected source path:** source shows a user-facing entry point and concrete frontend-to-backend call path.
- **Canonical backend path:** source shows the owning server route/store authority.
- **Regression source:** tests assert behavior; test execution status is separately stated.
- **Declared/contract only:** a contract or traceability model exists without proving a complete product journey.
- **Operationally unverified:** no live deployment, actual customer journey or production operation was established by this audit.

No runtime tests were executed in this audit. Existing regression sources and handoff records were inspected; historical PASS statements are not represented as newly executed results.

## 2. Product target and non-negotiable distinctions

The Part 2 product baseline defines:
- Public Marketplace as a standalone buyer- and sourcing-oriented product, not simply a Workspace tab or seller catalog.
- Workspace as an independent business product.
- Seller Center as an independent seller participation and management experience.
- Supplier Center as a capability- and sourcing-oriented supplier experience.
- Marketplace Seller and Procurement Supplier as distinct roles; a seller is not automatically a supplier.
- Marketplace participation, listing publication, operational availability and verification as separate decisions.
- Buyer browsing without mandatory account, while identified buyer actions, confidential sourcing and accepted commitments require an appropriate buyer identity/authorization policy.
- Direct, negotiated, sourcing, recurring, rental, service and outcome-based commercial journeys.
- Demand-first sourcing as a first-class Marketplace capability.
- Advanced AI/agents deferred; rules and evidence first.

This audit preserves the product-level separation while reusing canonical domains. It does not recommend separate databases or services merely to make experiences look independent.

## 3. What is connected today

### 3.1 Marketplace discovery and buyer cart

The existing Marketplace client has a connected read path:
- `app/src/marketplace/listings.js#fetchMarketplaceListings()` calls `GET /api/marketplace/search`.
- Remote listing data is sanitized before use.
- Buyer search/category filtering and cart state are client experience state, not order authority.
- Quantity/unit precision changes are surfaced rather than silently reinterpreted.
- The client retains cached/local listing state when offline.

**Important limitation:** the module contains sample fallback listings and only replaces them when the server returns a non-empty result. This is useful for a demo/offline fallback, but must never be treated as authoritative published Marketplace supply. A future public production experience must distinguish demo/sample content, cached content, empty authoritative results and live canonical results explicitly.

**Classification:** Connected Marketplace UI and backend search path; full standalone public Marketplace information architecture and production truth presentation are not established by this legacy surface alone.

### 3.2 Multi-seller checkout

The buyer checkout path is substantive:
- `app/src/marketplace/checkout.js` groups cart lines by seller and currency.
- It persists an exact API intent and stable idempotency key before the network side effect.
- Ambiguous outcomes remain pending and retry with the same request/key; duplicate Telegram handoff is not blindly replayed.
- `POST /api/marketplace/checkout` delegates to `createMarketplaceOrder()`.
- The backend resolves current Catalog rows and quantity contracts rather than trusting client-supplied price, unit or precision.
- It groups seller obligations and creates a master Marketplace order with seller-specific sub-orders.
- The Payment Core bootstrap is a separate later path; payment creation, verification, provider settlement and Marketplace seller payout are not conflated.

**Classification:** Connected source path and canonical backend order creation path, with meaningful idempotency and commercial validation foundations. This is not proof of a complete public Marketplace release or live production operation.

### 3.3 Buyer identity is a target-state alignment gap

The current general checkout handler accepts an optional bearer session. Outside the Telegram-specific branch, it can call `createMarketplaceOrder()` without an authenticated buyer session. The store normalizes `buyer_identity || buyer_id || 'anonymous'`, while the client may send a client-side profile/staff ID or `web_user`.

This may be a deliberate legacy/guest checkout behavior, but it does not by itself establish the target product's identified-buyer authority for an accepted commitment. A client-provided string is not proof of a buyer identity or organization authority.

**Disposition: ADAPT** the buyer identity boundary before treating this path as the final independent public Marketplace commitment flow. Define an explicit policy for:
- authenticated individual buyer;
- buyer acting for an organization with scoped authority;
- any intentionally supported guest flow, including verified contact/claim/recovery, consent, fraud controls and the legal/commercial record identity;
- idempotent retry and order retrieval without allowing arbitrary caller-supplied buyer IDs to impersonate another principal.

Do not solve this by requiring every browser visitor to own a Workspace. Buyer identity and Workspace membership are separate concepts. Preserve public browsing and a low-friction buyer journey while ensuring accepted commitments have a governed principal.

## 4. Supplier Network: backend authority is real; independent Supplier Center is not established

### 4.1 Existing domain foundation

The repository has a substantial Supplier Network domain in `backend/lib/store-sqlite.js`, with contracts under `app/src/supplier-network/` for:
- profile and visibility;
- capabilities;
- catalog references;
- service areas;
- capacity signals;
- commercial terms;
- qualifications and evidence;
- performance observations;
- trust evidence;
- deterministic discovery;
- Marketplace integration.

The authority mapping is explicit:
- Organizations owns canonical organization identity.
- Procurement owns supplier participation and procurement execution.
- Supplier Network owns its profile, declared capability, network-facing catalog references, capacity signals, qualification/evidence, performance and trust projections within their declared scope.
- Commerce/Catalog remains listing and product authority.
- Inventory owns stock truth.
- Payment owns payment and settlement records.

The Phase 18.12 handoff records a cumulative structural exit, and the Phase 19.5 handoff records federation of Supplier Network discovery into the Discovery Provider Registry. Those are useful historical implementation records, not independent proof of live operation.

### 4.2 Authenticated discovery is connected to the Procurement workspace

The current Procurement UI contains `searchSupplierNetwork()`:
- It sends a unified Discovery request to `GET /api/discovery?providers=supplier-network&chatId=...`.
- It supports search, product/capability reference, minimum quantity and unit, and availability-window inputs.
- It renders supplier candidates, declared capacity and derived sourcing opportunities.
- It can prepare a Procurement demand from an opportunity or create a supplier relationship through the existing Procurement path.
- It labels declared capacity as non-reservation/non-verification and opportunity results as derived, persistence-free and non-executing.

The backend unified discovery handler:
- requires explicit tenant context when Supplier Network is included;
- requires a tenant session and `supplier-network:discovery:discover`;
- discards client-supplied actor data and uses the authenticated server session;
- federates deterministic candidates and does not create source-domain records.

The direct tenant-scoped Supplier Network discovery route also enforces session and permission. Existing HTTP authorization regression source covers unauthenticated, cross-tenant, viewer-role and actor-spoofing denial, plus authorized buyer access. That regression was inspected, not executed here.

**Classification:** Connected supplier-discovery path within the buyer's Procurement workspace, with canonical server authorization and read-only discovery federation.

### 4.3 Supplier Center is a missing independent experience, not a missing Supplier Network domain

The current frontend source tree contains Supplier Network contracts and Procurement workspace UI, but no dedicated `supplier-center` experience module or independent supplier-facing workspace was identified in the inspected tree. The current Procurement UI is buyer/procurement-side: it discovers suppliers, creates relationships, manages demands/RFQs and displays supplier response counts/evidence. It is not a complete supplier-owned experience for maintaining capability, managing participation, receiving invitations, submitting proposals, managing relationships or reviewing performance.

Backend Supplier Network routes exist for profile, capability, catalog, qualification, commercial terms, capacity, service areas, trust and performance. The existence of these routes does not prove a coherent supplier-facing journey, safe role-specific navigation or external supplier onboarding.

**Disposition:**
- **KEEP** the Supplier Network domain and its authority boundaries.
- **KEEP** authenticated Discovery federation and Procurement-side sourcing UI.
- **BUILD** the independent Supplier Center experience over those existing authorities.
- **ADAPT** backend/API contracts only where the experience audit finds genuine missing operations, role scopes, evidence workflows or lifecycle transitions.
- Do not create a second supplier identity, procurement participant ledger, product catalog or opaque trust score.

The independent experience should support supplier onboarding/participation, capability and coverage declarations, capacity windows, product references, qualifications/evidence, commercial conditions, sourcing invitations, RFQ responses/proposals, relationship visibility, performance and after-sales/operational handoffs according to the supplier's actual permissions.

## 5. Seller Center and channel configuration

### 5.1 Current seller channel management is narrower than Seller Center

The current `app/src/channels/storefront.js` and settings integration provide a connected seller channel configuration panel:
- list seller storefront channel configurations;
- configure a Telegram storefront using a secret reference rather than storing a raw bot token;
- verify and publish the Telegram channel through backend routes;
- display configured operation flags and unsupported capabilities;
- preserve the distinction between channel configuration and business/transaction authority.

The generic channel contract includes web, PWA, Telegram, native, embedded and partner channel types, but the inspected UI is materially Telegram-focused. Configured capability flags are not proof that each operation is supported or ready.

The current app source tree does not contain a dedicated Seller Center experience module. The channel settings panel is not a complete independent seller portal.

### 5.2 Required Seller Center scope remains broader

The target Seller Center includes independent seller participation, evidence submission, listing/Offering publication, order and RFQ response, buyer communication, fulfillment handoffs, after-sales cases and performance. It must work for independent sellers without requiring a full Workspace subscription.

**Disposition:**
- **KEEP** the channel configuration authority and credential-reference boundary.
- **ADAPT** channel readiness reporting to show per-operation supported/configured/verified/active states, not infer readiness from publication or capability flags.
- **BUILD** the independent Seller Center experience and its minimum complete seller journeys.
- Reuse Catalog, Offering, Marketplace participation, Commerce, Payment, Fulfillment and Logistics authorities. Seller Center must not own duplicates.

## 6. Sourcing and Procurement composition

The current Procurement workspace UI is a connected buyer-side sourcing surface:
- loads canonical procurement demands, RFQs and supplier relationships;
- supports demand submit/sourcing and RFQ prepare/send/close/compare actions based on role permissions;
- uses Supplier Network discovery candidates as derived evidence;
- can prepare demand from an opportunity;
- records capacity evidence snapshots in RFQ supplier rows;
- labels supplier capacity as declared and not a reservation or confirmed commitment.

The existing source families cover demand, RFQ, response, comparison, award, purchase order, receiving, payment and settlement. These are valuable foundations. However, the buyer Procurement workspace and the supplier's independent response experience are separate product journeys.

**Disposition:**
- **KEEP** existing Procurement demand/RFQ/award/PO and receipt authorities.
- **KEEP** the supplier capacity snapshot and provenance boundary.
- **ADAPT** UI/contract integration to preserve explicit supplier invitations, response visibility and per-supplier evidence.
- **BUILD** the missing independent supplier-facing invitation/response/proposal experience where it is not already connected through another product surface.
- Do not let a discovery match create an RFQ, select a supplier, reserve capacity or imply acceptance.
- Do not conflate declared capacity, current availability, qualification, trust, supplier selection, quote acceptance or purchase-order commitment.

## 7. AI and proposal boundary

The current source contains `ai-procurement-copilot.js` and `p0-ai-procurement-proposal.js`, and the Procurement UI contains buttons labelled “Use sourcing opportunity in AI proposal.”

The inspected UI code does not implement an AI provider or model call. It parses structured JSON, validates request-scoped intent/context/preparation contracts and creates a non-persistent, non-executing proposal for human review. Phase 22 contracts explicitly prohibit direct persistence, procurement execution, supplier selection/ranking, payment execution and inventory mutation.

This is not an AI runtime, and the deterministic Discovery provider explicitly reports `ai: false`. Nevertheless, “AI proposal” labels can imply a live AI capability that the inspected UI does not provide.

**Disposition:**
- **KEEP** the deterministic, rules/evidence-first discovery and non-executing proposal boundaries.
- **ADAPT** product labels and capability readiness claims so the UI accurately says “structured procurement proposal/preparation” unless an actual approved AI provider is connected.
- **DEFER** model/agent runtime and AI-generated decisions in R1/R2, consistent with the product baseline.
- Any later AI capability must remain advisory, explainable, provenance-aware and subject to existing domain validation and authorization. It must not select suppliers, authorize transactions or mutate canonical records by itself.

## 8. Cross-capability matrix

| Capability / journey | Current evidence | Authority | Classification | Disposition |
|---|---|---|---|---|
| Public Marketplace listing search | Marketplace UI → `GET /api/marketplace/search` | Commerce/Catalog + Marketplace | Connected source path | KEEP |
| Buyer cart | Client state, seller/currency grouping | Channel experience | Connected experience state, not order authority | KEEP |
| Multi-seller checkout | Durable client intent → `POST /api/marketplace/checkout` | Commerce order creation | Connected source path | KEEP / ADAPT identity |
| Seller sub-orders | Backend splits master checkout by seller | Commerce | Canonical backend path | KEEP |
| Buyer identity on accepted commitment | Optional bearer; anonymous/client-provided identity fallback | Identity/Commerce boundary | Target-state alignment gap | ADAPT |
| Supplier Network profile/capability/evidence | Domain store and backend routes | Supplier Network / Organizations / Procurement | Backend foundation | KEEP |
| Supplier discovery | Procurement UI → unified Discovery → Supplier Network provider | Discovery projection over Supplier Network | Connected source path | KEEP |
| Supplier Center | No dedicated independent frontend experience identified | Supplier Network + Procurement | Missing product experience | BUILD |
| Buyer-side sourcing | Procurement workspace demands/RFQs/relationships | Procurement | Connected source path | KEEP |
| Supplier RFQ response experience | Backend procurement response foundations; no dedicated Supplier Center UI identified | Procurement | Partial / experience gap | BUILD / ADAPT |
| Seller channel configuration | Settings panel and Telegram config/verify/publish | Seller channel configuration | Connected but channel-specific | KEEP / ADAPT |
| Seller Center | No dedicated independent frontend experience identified | Existing Commerce and Marketplace domains | Missing product experience | BUILD |
| Marketplace seller participation | Existing domain routes/contracts; no full independent journey proven | Marketplace participation | Partial | ADAPT / BUILD |
| AI procurement proposal | Structured UI-only, no AI provider or execution | Human review + existing Procurement | Non-AI preparation boundary | KEEP / ADAPT label |
| Payment and settlement | Separate Payment Core bootstrap and settlement records | Payment Core | Separate canonical authority | KEEP |

## 9. Reusability-by-design decisions

1. Reuse canonical Organizations identity across seller and supplier roles; never merge the roles or infer supplier participation from Marketplace seller status.
2. Reuse Commerce/Catalog product identity and Marketplace listing authority. Supplier Network catalog references link to canonical products; they do not create a parallel product catalog.
3. Reuse Supplier Network profile, capacity, qualification and trust evidence for discovery and supplier experiences, while preserving each evidence source, scope, visibility, freshness and verification state.
4. Reuse Discovery Fabric as a read-only federation and normalization layer. It must not become the owner of seller, supplier, product, availability, trust, order or sourcing truth.
5. Reuse Procurement demand, RFQ, response, comparison, award and PO lifecycle. Supplier Center should present and invoke those authorities through scoped contracts rather than invent a parallel sourcing ledger.
6. Reuse Payment Core and existing order/payment/settlement boundaries; a checkout-created order is not proof of payment or settlement.
7. Reuse channel contracts and credential references across web/mobile/embedded/partner channels. Keep channel configuration separate from transaction and business authority.
8. Reuse shared authorization, audit, idempotency and evidence provenance. Do not add a generic role/identity store or opaque trust score.
9. Build distinct Marketplace, Seller Center, Supplier Center and Workspace information architectures over these shared domains. Shared components do not imply a shared participant journey.

## 10. Priority product gaps and controlled next steps

### Priority A — Buyer identity and accepted commitment
Define and implement a governed buyer principal/guest policy before calling anonymous checkout the final accepted-commitment journey. Preserve public browsing and avoid coupling buyer accounts to Workspace subscriptions.

### Priority B — Independent Seller and Supplier experiences
Create experience specifications and route/surface inventories for Seller Center and Supplier Center. Trace every action to existing domain authority and permission. Start with minimum complete journeys:
- seller: establish independent participation → submit evidence → publish eligible Offering → receive/manage order → coordinate fulfillment;
- supplier: establish participation → declare capability/capacity/evidence → receive sourcing invitation → submit response/proposal → view relationship/performance.

### Priority C — Marketplace publication and truth presentation
Separate sample/demo, cached, stale, empty and canonical published listing states. Make availability, verification and seller participation evidence explicit. Do not show fallback sample listings as live supply.

### Priority D — Sourcing lifecycle completeness
Trace supplier invitation and RFQ response from actual supplier entry point to canonical Procurement handler, including offline/unknown/recovery behavior. Preserve the buyer's and supplier's separate permissions and evidence.

### Priority E — Channel readiness
Define per-operation readiness and verification for web, PWA, Telegram, native, embedded and partner channels. Telegram configuration must not be treated as proof that the wider channel architecture is delivered.

### Priority F — AI deferral and truthful UI
Keep deterministic discovery and structured human-reviewed preparation. Defer AI runtime/agents until the roadmap and readiness gates permit them; relabel non-AI preparation surfaces in the meantime.

No runtime change, migration, production data operation, destructive cleanup or protected integrity-control modification is proposed by this audit.

## 11. Evidence record and limitations

Source files inspected at the stated baseline include:
- `app/src/marketplace/listings.js`, `cart.js`, `checkout.js`;
- `app/src/procurement/ui.js`;
- `app/src/supplier-network/*-contract.js`;
- `app/src/channels/storefront.js`;
- `app/src/platform/seller-channel-storefront-contract.js` and `seller-cross-channel-journey-contract.js`;
- `app/src/ai-procurement-copilot.js`, `p0-ai-procurement-proposal.js`, and Phase 22 intent/preparation/integration contracts;
- `backend/server.js`;
- `backend/lib/discovery/supplier-network-provider.js`, `marketplace-product-provider.js`, and `backend/lib/store-sqlite.js`;
- Phase 18.11/18.12, 19.3/19.5, supplier-discovery HTTP authorization, seller storefront, Marketplace checkout/payment and seller golden-journey regressions.

Historical handoff records inspected:
- Phase 18.12 records Supplier Network cumulative structural exit.
- Phase 19.5 records Supplier Network provider federation and authenticated discovery.
- Phase 19.3 records read-only Marketplace product discovery.
- These historical PASS statements were not re-run as part of this audit.

This audit does not claim:
- a live public Marketplace deployment or real customer conversion;
- a complete independent Seller Center or Supplier Center;
- live supplier participation, verified qualifications or actual capacity commitments;
- actual carrier/payment-provider operation;
- an AI provider/model runtime;
- that a source-level regression has passed in this session.

---

**Governing conclusion:** Sellify already has meaningful Marketplace checkout, buyer-side sourcing, Supplier Network authority and deterministic discovery foundations. The most important next work is not to duplicate those domains. It is to complete the independent Seller and Supplier experiences, align accepted checkout commitments with governed buyer identity, make Marketplace truth states explicit, and preserve the separation between discovery, sourcing, commitment, payment and execution.
