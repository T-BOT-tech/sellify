# Sellify Offering Composition Contract v1.0

**Date:** 2026-12-09  
**Status:** Initial implementation-backed contract for the Offering Composition foundation; not a certification of the complete commercial journey.  
**Strategic basis:** Sellify Capability Leverage & Implementation Blueprint v1.1 and Sellify Commercial Architecture Refinement & Implementation Plan v1.1.  
**Repository baseline:** `main` at `605103795aa51ef893ac557d17062e8786b0c9c6`.

## 1. Purpose and responsibility

An Offering is a commercial proposition composed from one or more canonical Catalog Products and/or Services. It explains what is being presented to a customer and how its components relate.

Offering Composition is a logical capability. It is not automatically a new deployable service or a universal workflow engine.

| Responsibility | Canonical owner |
|---|---|
| Product and Service identity and supported descriptors | Catalog |
| Commercial composition and component relationships | Offering Composition |
| Contextual price evaluation and pricing-rule application | Pricing |
| Quotes, acceptance, orders and accepted commercial facts | Commerce |
| Payment and settlement lifecycle | Payment Core |
| Stock, bookings, delivery, fulfillment, rental/asset and execution commitments | Their respective operational domains |

An Offering may connect several domains through references and later handoffs. It must not take over their records, authorization, availability, commitment, scheduling, allocation, execution or completion.

## 2. Current implemented component contract

The current persisted implementation supports Catalog-referenced components with these semantics:

- **Catalog reference:** a tenant-owned `catalog_item_id`; the canonical Catalog item determines whether the component is a Product or Service.
- **Selection:** `REQUIRED`, `OPTIONAL`, or `ALTERNATIVE`.
- **Alternative groups:** explicit group key, label, minimum selections and maximum selections. An alternative component must reference a declared group; group cardinality must fit the number of components in that group.
- **Quantity:** `FIXED` or `SELECTABLE`.
- **Quantity precision:** inherited from the current Catalog item (0–6 decimal places). Quantities are stored as scaled integer units, not floating-point money or quantity values.
- The shared parser/formatter is `backend/lib/quantity.js`; POS order validation and Offering Composition now use the same exact scaled-integer contract. POS order JSON also preserves the scaled units as `quantity_units`.
- **Selectable quantity bounds:** default, minimum, maximum and step. Values must fit the Catalog unit/precision and the configured range/step.
- **Dependencies:** an optional dependency on another component key. Unknown dependencies and dependency cycles are rejected.
- **Price treatment metadata:** `CHARGEABLE`, `INCLUDED`, or `DISPLAY_ONLY`.
- **Ordering:** explicit component display order.

The component key is unique within an Offering version. The stored Catalog item name, type, unit and quantity precision are snapshots for that version.

### Deliberately not implied

- `price_treatment` is metadata; it is not a price, discount, tax or fee calculation.
- A Service component does not create a Service Booking.
- A Product component does not reserve or move Inventory.
- An Offering does not allocate an asset, assign a worker, schedule delivery or mark work complete.
- Publication does not create a Quote, Order, Payment or Settlement.
- Catalog visibility does not imply commercial eligibility or operational availability.

## 3. Lifecycle and version behavior

The current lifecycle is:

`DRAFT → PUBLISHED → SUSPENDED → PUBLISHED` (through publication of a new/current draft where applicable), with `RETIRED` as a terminal commercial state.

The persisted status set is `DRAFT`, `PUBLISHED`, `SUSPENDED`, and `RETIRED`. An `UNDER_REVIEW` state is not currently implemented; add it only if a real approval/review workflow and its authority are established.

- Draft definitions can be edited using an expected record version.
- Publishing checks current Catalog freshness and publishes an immutable Offering version.
- A published version is not edited in place; a new draft version is created from the current published version.
- A new publication supersedes the prior published version.
- Suspension and retirement use an expected Offering row version.
- Commands are idempotent within organization and tenant scope.
- Audit events are written for creation, draft changes, publication and lifecycle transitions.

Published component/group rows are protected by database triggers. The current schema is migration 86:
`offerings`, `offering_versions`, `offering_component_groups`, `offering_components`, and `offering_commands`.

## 4. Catalog ownership and freshness

Offering components intentionally reference existing Catalog item IDs; they do not create Product or Service identities.

The current Catalog save path can replace tenant Catalog rows in batches. For that reason, Offering component references are not hard foreign keys to Catalog rows. Instead, each version preserves the Catalog identity/type/unit/precision snapshot and publication checks the current Catalog record.

The current freshness check detects:
- missing Catalog item;
- Product/Service type change;
- unit change;
- quantity-precision change.

A stale or missing Catalog reference must not be treated as valid. Revalidation requires editing a draft against the current Catalog and publishing a new version.

This is not a substitute for a first-class Catalog variant/SKU/GTIN/barcode/serial/lot contract. The Wave 0 audit found those identities are not established as canonical Catalog contracts.

## 5. Validation layers and current limits

| Validation layer | Current status |
|---|---|
| Tenant and organization ownership | Enforced by server-side routes and store checks |
| Catalog reference existence and tenant scope | Implemented |
| Catalog Product/Service type, unit and precision freshness | Implemented |
| Component key uniqueness, selection groups and cardinality | Implemented |
| Quantity precision, bounds and step | Implemented |
| Dependency references and cycle detection | Implemented |
| Published-version immutability and optimistic concurrency | Implemented |
| Idempotency, replay and audit | Implemented |
| Component compatibility beyond explicit dependencies | Not yet implemented |
| Customer/commercial eligibility and Commercial Terms evaluation | Not yet integrated |
| Pricing completeness or an explicit `PRICE_PENDING` evaluation result | Not yet integrated |
| Component-specific operational prerequisites | Not yet modeled as a validation contract |
| Availability, feasibility, authorization or operational commitment | Not performed by Offering Composition |
| Quote/Order component traceability and accepted commercial snapshots | Not yet integrated |
| Component-level partial fulfillment/completion | Not yet integrated |

Before an Offering is quoted, the intended validation layer must combine structural validity with the relevant Pricing and commercial-eligibility outcomes. Unknown or unavailable price evidence must remain explicit (for example, price pending); it must never be converted into a trusted zero or client-authorized total.

Operational prerequisites may be represented or evaluated, but the Offering validator must not reserve stock, allocate resources, schedule work or create domain commitments.

## 6. API and authorization contract

Current tenant-scoped routes:

| Method | Route | Responsibility |
|---|---|---|
| GET | `/tenants/:chatId/offerings` | List Offerings |
| POST | `/tenants/:chatId/offerings` | Create a draft |
| GET | `/tenants/:chatId/offerings/:offeringId` | Read an Offering and its versions |
| PATCH | `/tenants/:chatId/offerings/:offeringId` | Update the current draft |
| POST | `/tenants/:chatId/offerings/:offeringId/versions` | Create a draft revision |
| POST | `/tenants/:chatId/offerings/:offeringId/publish` | Publish a validated draft |
| POST | `/tenants/:chatId/offerings/:offeringId/suspend` | Suspend a published Offering |
| POST | `/tenants/:chatId/offerings/:offeringId/retire` | Retire an Offering |

Server permissions:
- `b2b:offerings:view`
- `b2b:offerings:manage`
- `b2b:offerings:publish`

The merchant management interface is available in the core Catalog tab, not only in the wholesale Accounts area. Client-side visibility is not authorization; the server remains authoritative.

## 7. Operational and financial boundaries

Offering create, edit, version, publish, suspend and retire operations must not:
- write Inventory balances or movements;
- create or confirm Service Bookings;
- create Fulfillment or Logistics assignments;
- allocate Rental/Asset resources or Workforce;
- create or mutate Commerce Orders;
- create or mutate Payments, refunds or Settlements.

The API regression explicitly checks that Offering lifecycle operations do not create Inventory movements, Service Bookings or Payment records.

## 8. Known gaps and planned extensions

The following are not removed from the target architecture. They remain future work, subject to validated scenarios and existing canonical contracts:

1. **Descriptive-only commercial components:** the current schema requires a Catalog reference. The refinement recommends allowing purely commercial descriptive components where appropriate and explicitly modeled. Define their non-operational and pricing semantics before adding them.
2. **Component-specific operational requirements:** define references to the relevant domain capabilities without copying their lifecycle or claiming availability/commitment.
3. **Review/approval lifecycle:** decide whether `UNDER_REVIEW` is required and who owns the review decision.
4. **Pricing:** use one server-authoritative evaluator across POS and Quote flows, preserving validated local B2B tier/volume behavior while eliminating client-trusted totals.
5. **Quote integration:** allow a customer to select/configure an Offering and create a Quote with Offering version, component references, quantities, evaluated prices, terms and provenance.
6. **Accepted commercial snapshots:** preserve accepted component and price facts so later Catalog or Pricing changes cannot rewrite historical transactions.
7. **Quote acceptance → canonical Commerce Order:** implement the missing idempotent, audited bridge without conflating B2B Purchase Orders with sell-side Commerce Orders.
8. **Traceability and partial outcomes:** maintain Offering component → Quote line → Order line → domain request/commitment → execution/evidence references; represent partial fulfillment and component-specific completion.
9. **Physical product extensions:** variants, SKU/external identifiers, packaging and unit conversion remain subject to a separately validated Catalog contract.
10. **Additional business models:** rental, subscription, marketplace, restaurant, hospitality, wholesale and hybrid propositions must compose through their existing domain owners; they are not excluded by the initial UI.

## 9. Acceptance invariants

- Offering references canonical Catalog items; it does not duplicate Product/Service identity.
- Pricing evaluates; Commerce preserves what was accepted; Payment records financial outcomes.
- Editing an Offering never silently rewrites an accepted Quote or Order.
- Quote acceptance or Order creation does not imply stock reservation, booking confirmation, resource allocation, delivery assignment or execution completion.
- Each operational domain owns its own commitments and transitions.
- Channel visibility, commercial eligibility, availability, feasibility, authorization, commitment and execution remain distinct.
- Unknown or stale evidence is never success.
- Tenant/org scope is enforced server-side.
- Component-level traceability and partial outcomes remain representable in the complete commercial design.

## 10. Verification evidence

Implementation sources:
- `backend/lib/offerings-store.js`
- `backend/lib/store-sqlite.js` (migration 86 and exported Offering store functions)
- `backend/server.js` (tenant-scoped Offering routes)
- `backend/lib/authorization.js`
- `app/src/catalog/offerings.js`
- `app/src/ui/tabs.js`
- `app/src/auth/permissions.js`
- `app/index.html`

Regression sources:
- `phase0/offering-composition-regression.mjs`
- `phase0/offering-composition-ui-regression.mjs`
- `phase0/offering-starter-templates-regression.mjs`

PR #348 (backend foundation) and PR #349 (merchant management UI) were merged after their PR CI checks passed. The post-merge CI for the current main SHA is tracked separately; passing PR CI does not certify the full Offer-to-Transaction journey.

---

**Completion status:** Offering Composition management foundation is implemented. The complete commercial capability remains in progress until Pricing, Quote/Order snapshots, accepted Quote → canonical Order integration, component traceability and relevant operational handoffs are implemented and validated.
