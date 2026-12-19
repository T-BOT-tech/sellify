# Batch C1 — Accepted Quote Service Component Handoff

**Date:** 19 December 2026  
**Status:** Draft implementation; current implementation head CI passed (076f11c967a5c3b7ede2fdee4e6ecba81dce5753; run 50506526697)  
**Branch:** `batch3/service-order-line-handoff-20261219`  
**Dependency:** PR #397 — Catalog Identity Foundation

## Objective

Connect an accepted B2B Quote's actionable Service component to the existing Service Booking authority using an exact, immutable seller Order-line reference.

This is a bounded vertical slice, not a new workflow engine or cross-domain orchestration service.

## Existing authorities reused

- **Quote:** accepted commercial terms and line snapshots.
- **Commerce Order:** canonical seller commitment created by accepted Quote conversion.
- **Service Booking:** appointment request, acceptance/rejection, confirmation, resource commitment, execution and completion.
- **Catalog:** service/product identity and descriptive metadata.
- **Inventory, Payment and Logistics:** remain independent; no side effects are inferred from creating a booking.

The existing authenticated Service Booking endpoint remains the command boundary:
`POST /tenants/:chatId/orders/:serverOrderId/service-bookings`.

## Source-backed gap

The accepted-Quote conversion in `backend/lib/store-sqlite.js` copied the Quote's Catalog type into `catalog_item_type`. The Service Booking validator only inspected `item_type`, so a service line produced by this path could fail the service-line check.

In addition, Service Booking rows stored the canonical Order ID and Catalog service item ID, but not the exact Order line. A single Offering may contain multiple components that reference the same Catalog service item. Catalog item ID alone cannot identify which component's service commitment is being requested.

A `DISPLAY_ONLY` service component is informational and must not create an operational booking.

## Contract

### Order-line identity

- Accepted Quote line ID is preserved as `order_line_id` in the converted seller Order line.
- Newly synchronized non-Marketplace seller Orders receive server-generated, distinct `order_line_id` values after the existing local-Order idempotency lookup. A retry returns the persisted line IDs rather than generating replacements.
- Newly synchronized seller Order lines also receive a server-derived `catalog_item_type` snapshot from the active canonical Catalog identity. Service Booking and the operator workspace prefer this snapshot over legacy/client `item_type` fields; missing Catalog identities become `unknown` and cannot be booked as Services.
- The ID is scoped by the canonical Order ID; it is not a global Catalog identifier.
- Offering ID, Offering version, component key, price treatment and accepted commercial snapshots remain on the Order line.
- Existing Marketplace/legacy Orders without explicit line IDs retain a compatibility path: a unique matching service line may be resolved from its existing line ID or Catalog item ID.

### Booking creation

- A request may supply `order_line_id`.
- The backend verifies that the exact line belongs to the canonical Order, references the requested service Catalog item, is a Service line and is operationally actionable.
- `CHARGEABLE` and `INCLUDED` service components may be booked; `DISPLAY_ONLY` components may not.
- If the Order has exactly one actionable line matching the service item, older callers may omit `order_line_id`.
- If multiple actionable lines match the same service item, omission fails with `SERVICE_BOOKING_ORDER_LINE_REQUIRED`.
- A supplied reference that does not identify exactly one matching service line fails with `SERVICE_BOOKING_ORDER_LINE_INVALID`.
- The resolved line reference is stored on the booking, returned by the canonical API and included in the server-authored audit event.
- A caller-supplied line reference is included in the booking-create idempotency fingerprint. When omitted for a unique matching line, the pre-migration fingerprint shape is preserved and legacy command replay is checked before new line validation.

### Migration 98

- Adds nullable `service_bookings.order_line_id`.
- Adds a tenant/organization/Order-scoped lookup index.
- Uses column inspection before additive DDL and `CREATE INDEX IF NOT EXISTS`, so interrupted migration can resume.
- Existing booking rows remain valid with a NULL reference; no historical Order JSON or booking lifecycle is rewritten.

## Explicit non-effects

- Quote acceptance or Order conversion does not automatically create a booking.
- A booking request begins in `REQUESTED`; it is not an appointment confirmation or resource reservation.
- Service Booking does not mutate Catalog, Inventory balances, Payment state, payment ledger, Logistics assignment or Core Fulfillment state.
- No duplicate lifecycle engine, event bus, workflow engine or service is introduced.

## Implementation files

- `backend/lib/store-sqlite.js`
  - migration 98;
  - Quote-line identity copied to Order line;
  - Service Booking validation, idempotency, persistence and audit projection.
- `app/src/logistics/service-bookings.js`
  - operator workspace resolves the linked Order line and surfaces the Offering component key.
- `phase0/b4-accepted-quote-to-commerce-order-regression.mjs`
  - authenticated Quote → Order → Service Booking handoff regression.
- `phase0/fux-42-core-fulfillment-regression.mjs`
  - verifies server-generated seller Order-line identities remain stable across sync retries.
- `phase0/gap-2-production-readiness-regression.mjs`
  - migration sequence and migration-98 contract assertions.

## Validation cases

The B4 and FUX-42 regressions exercise:
1. Quote conversion preserves the immutable service Order-line ID.
2. Normal seller Order sync assigns distinct server-owned line IDs, snapshots canonical Catalog type rather than trusting client hints, and preserves line IDs on idempotent retry.
3. Two Offering components referencing the same service Catalog item are independently addressable.
4. A booking request without an exact line reference is rejected when the same service appears in multiple components.
5. An explicit line reference creates a `REQUESTED` booking and is returned by the authenticated HTTP endpoint.
6. Same-key retry replays the same booking without creating another.
7. A `DISPLAY_ONLY` service component is rejected.
8. A Product line cannot be used as a Service Booking reference.
9. Quote conversion itself creates no booking, Inventory movement or payment-ledger entry.
10. The operator workspace surfaces the linked Offering component.

**Current implementation-head validation passed:** [Sellify CI run 50506526697](https://github.com/T-BOT-tech/sellify/actions/runs/50506526697) completed all five jobs successfully. The Node 24 baseline completed 182 steps, including B4 accepted Quote → Order → Service Booking, FUX-42 normal seller Order line identity/type authority, Order Pricing Review, and the existing commercial regressions. Phase 13 completed all 23 steps, including the Phase 13.11.20/21 historical continuity gates, the Phase 13.11.22 current source-hash gate, and Service Booking operator browser regression. Logistics L18, Logistics exit certification and Phase 21 capacity evidence also passed.

These are automated temporary test-database/browser results. They do not constitute a representative production database backup/migration/restore rehearsal or production deployment.

## Remaining Batch C work — verified next gap

This slice establishes exact Service Booking traceability and server-owned Order-line identity. It does not complete component-level physical Fulfillment or partial Inventory execution.

The next source audit found:

- Core Fulfillment (FUX-42/FUX-44) persists one parent fulfillment per canonical seller Order; the existing `fulfillments.server_order_id` is unique.
- No canonical `fulfillment_lines` or `fulfillment_items` persistence table currently exists.
- `applyCoreFulfillmentInventoryConsequence` runs at the parent fulfillment's terminal transition and aggregates physical quantities by Catalog product ID. It cannot represent independent partial outcomes for two separate Offering components that use the same Catalog item.
- The existing unified-fulfillment contract is explicitly projection-only. It composes Commerce, Core Fulfillment, Warehouse, Inventory, Logistics and vertical projections; it is not a mutation authority or a substitute for per-line execution.
- Logistics delivery assignments retain history, but the active-assignment uniqueness is scoped to one Core Fulfillment parent. Because Core Fulfillment is currently unique per Order, the existing model cannot represent multiple simultaneously active shipment groups for one Order.
- The current terminal Inventory consequence filters service items through Catalog type, but does not distinguish `DISPLAY_ONLY` product components. This needs an explicit regression and a safe exclusion before extending line-level execution.

### C2 design constraints

1. Reuse Core Fulfillment as the lifecycle authority; do not create a second Fulfillment or a universal workflow engine.
2. Use the new canonical `order_line_id` on server-synced seller Orders and accepted-Quote Orders as the component reference.
3. Represent per-line quantity allocation and independent outcome within the existing Fulfillment domain. For split shipments, evaluate a shipment/batch child under the existing Order Fulfillment parent, with its own line allocations, proof and Logistics assignment. This can preserve the current one-parent-per-Order compatibility boundary without making the parent status independently editable.
4. Scope Logistics assignment and delivery proof to the shipment/batch child where required; retain Logistics as the authority for courier/delivery transitions and avoid a second route/dispatch engine.
5. Apply Inventory movements only for actually fulfilled physical quantities, through the existing Inventory authority, with idempotency scoped to the exact fulfillment allocation and Order line.
6. Exclude Service and `DISPLAY_ONLY` components from physical Inventory consequences; `INCLUDED` physical components still require fulfillment and stock accounting.
7. Preserve the current parent Order/Fulfillment status as an aggregate compatibility projection, not a second independently editable status.
8. Keep Marketplace's distinct seller-order/fulfillment contract separate unless a verified adapter boundary requires a shared projection.

The C2 increment must cover split delivery, partial quantity, duplicate Catalog product components, retry after a committed movement, cancellation/return, and historical accepted Order snapshots before production readiness.

## Release gate

PR #398 is stacked on PR #397 and remains draft. No merge, production migration, production database operation or deployment has occurred. Migration 98 requires a representative database-copy backup/migration/restore rehearsal before production use.
