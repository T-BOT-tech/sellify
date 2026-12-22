# Marketplace UI and Experience Integration Audit

**Status:** Source-backed architecture refinement; proposed target direction is separated from current implementation evidence.  
**Repository baseline:** `a50af24f057047a0fdc3a9e5e507fd708d39b7da`  
**Related work:** PR #440 — Public Marketplace Offering publication boundary.  
**Change class:** Documentation only. No runtime code, schema, migration, workflow, or production behavior changed.

## 1. Purpose and scope

This note selectively applies useful principles from the Sellify UI / Commerce / Marketplace Architecture Documentation Pack v1.0 to the current Marketplace Offering and seller-participation work. The pack is an older target-state reference, not a new roadmap, implementation plan, final API specification, or repository certification.

The current focus remains the Public Marketplace Listing / Offering publication boundary and seller participation contract. This note does not replace that work with a general frontend redesign.

## 2. UI principles retained from the reference pack

### 2.1 Separate experience boundaries; share foundations

Retain the distinction between:
- **Public Marketplace:** public, discovery-led buyer experience, optimized for search, comparison, trust, sourcing and conversion.
- **Business Workspace:** authenticated, organization-scoped business operating environment.
- **Seller Center / Portal:** focused Marketplace participation and operations for independent sellers who should not need to adopt the full Business Workspace.

These are experience/product boundaries, not mandates for separate backend authorities or premature micro-frontends. Reuse design tokens, accessible component primitives, domain-aware UI patterns and versioned API contracts while allowing each experience its own navigation, information architecture and task model.

### 2.2 Use a hybrid UI composition model

Keep stable, designed screen shells and component primitives. Add dynamic composition only where real variation in actor, role, business model, channel, workflow or policy justifies it. Do not make every screen server-driven or replace domain contracts with UI schemas.

For Marketplace work, the useful reusable patterns are:
- component-driven composition for listing cards, seller trust panels, price/term summaries, comparison, RFQ status and order timelines;
- reactive query/read models for search, seller and order status;
- explicit workflow/state-machine-aware actions for publication, review, quote and order transitions;
- command-based API actions with server authorization and idempotency;
- progressive and resilient loading/recovery for changing or uncertain network outcomes;
- local-first storage for provisional drafts or selected queued tasks, with server reconciliation before any accepted state is shown.

Schema-driven regions, live streaming, maps and collaborative features should be introduced only where the journey needs them. Generative/agentic UI is a future option, not an early-release dependency.

### 2.3 Keep state and authority distinct

Frontend implementations should distinguish:
- transient view state (open panels, selected tabs, local filters);
- remote query/read-model state (loading, stale, partial, unavailable, refreshed);
- workflow state (review, submitted, pending, accepted, rejected, conflict);
- durable canonical business state (Listing, Quote, Order, Payment and operational records).

A hidden button is not authorization. A local draft or queued command is not a server-accepted transaction. Search projections and caches do not become business authorities.

## 3. Current repository evidence relevant to the experience boundary

The following is bounded to the inspected current-main source at the baseline above.

### 3.1 Public Marketplace buyer experience

- The current application shell is `app/index.html` and `app/src/main.js`; Marketplace listing, cart and checkout modules are imported from `app/src/marketplace/listings.js`, `cart.js` and `checkout.js`.
- The current Marketplace checkout UI groups buyer cart entries by seller and currency and submits Catalog-item lines. The checkout request does not carry Offering ID, immutable Offering version or selected component references.
- The current public Marketplace search and checkout routes are `GET /api/marketplace/search` and `POST /api/marketplace/checkout` in `backend/server.js`.
- This is evidence of a Marketplace experience implemented within the current shared application shell. It is not evidence that the target separate Public Marketplace frontend has already been delivered.

**Disposition:** KEEP the current buyer journey and its working commerce behavior; ADAPT it through the existing Listing/Offering contract and, when justified by delivery sequencing, evolve the experience boundary without duplicating commerce authorities. Do not rebuild checkout as a second Order system.

### 3.2 Seller participation and seller operations

- `backend/server.js` exposes seller-side Marketplace order status mutation through `PATCH /api/marketplace/orders/status/:id`, with session and `marketplace_orders:update` authorization; cancellation adds an `orders:delete` authorization check.
- The inspected handler is an order-status operation, not evidence of a complete independent Seller Center journey covering onboarding, seller profile, Listing lifecycle, moderation, RFQs, proposals, fees/settlement and support.
- Seller contextual roles appear in the role/permission metadata as Marketplace Seller Admin and Seller Staff, and the authorization module includes Marketplace order view/update permissions. This establishes relevant permission vocabulary, not a complete independent seller participation or portal implementation.
- The seller storefront channel GET handler currently derives the returned channel list from Telegram storefront configuration. Its generic channel contract should not be mistaken for proof that every channel is operationally configured or that Telegram publication creates a Public Marketplace Listing.

**Disposition:** KEEP existing connected-seller order operations and permissions. ADAPT them into a focused connected-seller capability area where appropriate. BUILD independent seller participation and Seller Center capabilities against the Listing and seller-participation contract, rather than treating the existing channel settings or order-status endpoint as the portal.

### 3.3 Buyer identity: current checkout requires a deliberate policy boundary

The inspected public checkout handler authenticates a session when a bearer token is supplied. It also supports a verified Telegram buyer context. Outside those cases, it passes `body.buyer_id` and `body.customer_phone` into the buyer identity fallback used by `createMarketplaceOrder()`. The current browser checkout constructs `buyer_id` and `buyer_identity` from the platform customer profile, current staff identity, or the literal fallback `web_user`.

The downstream storage review adds important qualifications:
- `createMarketplaceOrder()` normalizes the supplied buyer identity and stores it as `marketplace_orders.buyer_identity`; the same value is used for the active-order rate-limit bucket. An untrusted caller-selected value can therefore affect identity grouping and rate-limit behavior.
- Public order tracking is separately protected by a generated tracking token whose hash is stored and compared using a timing-safe comparison. The tracking route requires the token; this is a meaningful protection and should be preserved.
- Telegram buyer order and fulfillment retrieval queries bind both the stored buyer identity and seller scope. These Telegram-specific checks do not establish an equivalent authenticated buyer-order history for ordinary web guests.
- The current evidence therefore supports a **buyer-principal / abuse-resistance hardening requirement**, but does not establish that arbitrary buyer IDs alone grant access to another buyer's order. The tracking-token boundary must not be weakened, and downstream cross-seller access tests remain required.

This is not, by itself, a complete security finding. The exact impact of caller-selected buyer identities depends on all retrieval, rate-limit, recovery and seller-visibility paths, which require focused regression and threat-model review.

**Required target behavior:** the server must bind accepted commitments to a server-established principal. A client-provided buyer ID is not proof of identity. If guest checkout is supported, use a server-issued stable guest principal and explicit contact verification/recovery policy. Preserve the distinction between anonymous browsing, individual buyer, organization buyer, authorized procurement principal and API/partner principal.

**Disposition:** VERIFY downstream buyer ownership and tracking protections; then ADAPT the checkout identity boundary with explicit regression coverage. Do not silently treat the current browser fallback as the target identity model.

### 3.3.1 Existing regression leverage and remaining web-buyer gap

The repository already has useful tests that should be reused rather than duplicated:
- `phase0/first-merchant-to-first-checkout-regression.mjs` exercises the public HTTP checkout path, idempotent replay, canonical seller order, inventory movement, Payment Allocation and pending Settlement.
- `phase0/sc-03.5-buyer-appointment-order-regression.mjs` proves buyer mismatch and cross-seller tenant mismatch are rejected for Telegram buyer service-booking retrieval and creation.
- `phase0/marketplace-order-payment-bootstrap-regression.mjs` covers Marketplace checkout through canonical Payment Core bootstrap and evidence/reconciliation lifecycle.
- `phase0/tg10-telegram-security-cumulative-regression.mjs` covers Telegram storefront publication/capability and cross-tenant boundaries.
- `phase0/phase11.4-marketplace-integrity-regression.mjs` covers idempotency, duplicate checkout, MarketplaceOrder/SellerOrder creation, tracking credentials, inventory, payment allocation, settlement and cancellation/refund invariants.

The inspected tests provide useful transaction, Telegram buyer and seller-tenant isolation coverage. They do not establish a complete ordinary-web guest principal lifecycle, verified contact recovery, or web buyer order-history authorization contract. Do not assume Telegram-specific ownership checks automatically cover web guests.

**Efficient validation strategy:** extend the existing first-checkout HTTP regression and Marketplace integrity regression where practical, rather than introducing a parallel test harness. Add explicit cases for (1) missing/forged client buyer IDs, (2) session-derived identity overriding client-supplied identity, (3) guest principal stability and contact verification/recovery, (4) tracking token required/invalid-token rejection, (5) cross-buyer and cross-seller retrieval isolation, (6) idempotency replay with principal binding, and (7) rate-limit behavior that cannot be reset by rotating arbitrary client buyer IDs. Preserve the existing token hash and timing-safe comparison.

This is a targeted test gap, not evidence that current tracking-token authorization is bypassable.

### 3.4 Pricing and availability

- Current Marketplace checkout is Catalog-line based and resolves the Catalog base price on the server. The current path is not evidence that Marketplace checkout evaluates all buyer-, seller-, channel- or Offering-specific commercial terms through a Marketplace Pricing profile.
- The shared Pricing evaluator remains the reuse target. A Marketplace profile/context should be deliberately defined and tested rather than creating a Marketplace-only pricing engine.
- Marketplace listing visibility and availability remain separate. The public search projection's unassessed availability must not be represented as stock or a supply commitment.

**Disposition:** KEEP the shared evaluator and canonical Inventory / Booking / capacity authorities. ADAPT Marketplace checkout to use the appropriate shared pricing context when defined. Preserve explicit unknown, stale, pending and unassessed states.

## 4. Focused implications for current Offering / Listing work

1. The Listing contract remains the Marketplace publication authority and must stay distinct from Catalog Product/Service, Offering publication, Offer terms, Availability, Quote and Order.
2. The target-polymorphic Listing boundary remains necessary: connected Catalog item, versioned Offering and governed external seller offer.
3. The buyer UI should render the Listing and its resolved target/terms; it should not infer that an internally published Offering is publicly listed.
4. Offering selection and configuration UI should be composed from validated Offering version/component metadata and approved components. Browser calculations are previews; server evaluation governs price and acceptance.
5. Seller publication UI should reflect seller participation and Listing lifecycle separately from internal Offering lifecycle and generic channel configuration.
6. Buyer checkout must preserve seller/currency grouping and canonical Commerce, Payment, Inventory, Booking, Fulfillment and Logistics boundaries.
7. UI status language must distinguish draft, queued, submitted, pending, accepted, rejected, unknown and reconciled states.

## 5. Suggested validation order (within the current work)

- **A. Buyer identity review:** trace buyer principal creation, persisted identity, order tracking token, buyer order retrieval, seller visibility and cross-seller isolation; add negative and positive regression cases.
- **B. Offering/Listing UI contract:** define the minimum buyer-facing versioned Offering summary, component-selection constraints, price-treatment display and stale-version behavior.
- **C. Seller publication contract:** map connected Workspace affordances and the future independent Seller Center to the same Listing commands and seller participation policy.
- **D. Pricing and availability:** define the Marketplace evaluation context and explicit availability projection/freshness semantics.
- **E. Experience evolution:** only after the above contracts are stable, decide whether the public buyer app should be extracted into a separate deployable frontend. Keep shared design system and API semantics; avoid premature micro-frontends.

This order refines the current Marketplace Offering work. It is not a replacement for the wider staged Commerce OS roadmap.

## 6. Non-goals and safeguards

- No broad UI redesign or wholesale navigation rewrite is authorized by this note.
- No new frontend framework, micro-frontend platform, generic workflow engine, UI-schema runtime or AI/agent runtime is prescribed.
- No new buyer, seller, Quote, Order, Payment, Inventory or Fulfillment authority is introduced.
- No claim is made that the target Public Marketplace frontend or independent Seller Center is fully implemented.
- No runtime implementation, schema migration or production behavior is changed by this documentation update.

## 7. Source references

Repository source inspected at `a50af24f057047a0fdc3a9e5e507fd708d39b7da`:
- `app/index.html`
- `app/src/main.js`
- `app/src/marketplace/checkout.js`
- `app/src/marketplace/cart.js`
- `backend/server.js`
- `backend/lib/pricing-evaluator.js`
- `backend/lib/authorization.js`

Architecture reference:
- Sellify Architecture Documentation Pack v1.0, especially the unified experience boundaries, hybrid UI composition, state/authority principles, Marketplace buyer and seller journeys, and explicit target-state / non-certification status.

