# Sellify Batch 2.1 — Catalog identity foundation

**Status:** Draft implementation on `batch2/catalog-identity-foundation-20261218`  
**Scope:** Canonical Product identity and legacy reference continuity. This is not the complete Product → Variant → SKU → External Identifier model.

## Decisions

1. **Catalog remains the canonical Product/Service authority.** No parallel global Product registry or new Catalog service is introduced.
2. **Existing tenant-scoped IDs remain valid.** The legacy key remains `(chat_id, product_id)`; the new opaque identity ID is a stable internal reference mapped to that key.
3. **Ownership is explicit.** Every identity records its owning canonical Organization and tenant. Equal legacy IDs in different tenants produce different identities; no automatic cross-tenant or cross-organization merge is performed.
4. **Simple Products and Services remain complete without Variants.** Variant modeling, seller SKU, GTIN/manufacturer identifiers, serials and lots remain separate increments, each justified by validated journeys.
5. **Retirement is not physical deletion.** A version-matched snapshot that omits an active item retires its identity, preserves the Catalog row and tombstone, and removes Marketplace publication. A retired legacy ID cannot be rebound; a replacement item must receive a new ID.
6. **Historical commercial facts remain unchanged.** Quote/Order/PO/Payment and inventory records are not rewritten by Catalog changes. Existing accepted fulfillment/receiving paths continue to use their accepted references and snapshots. This distinction is intentional: retirement blocks new propositions and new bindings, not completion, reversal or reconciliation of previously accepted commercial/operational commitments. Historical PO receiving, order fulfillment and cancellation must remain possible where their authoritative records require it.
7. **Catalog snapshots are optimistic-concurrency controlled.** The server compares the submitted `catalogVersion` with the current tenant Catalog version before applying the full snapshot. Stale writes fail with a conflict. An omitted version is accepted only for an empty, never-populated Catalog.
8. **Internal trusted store calls remain compatible.** In-process calls that omit the version are applied against the current canonical version. The HTTP handler always passes either the submitted version or explicit `null`, so external clients cannot bypass the version check.
9. **Persistence uses UPSERT, not SQLite REPLACE.** Updates no longer delete-and-reinsert the Catalog row, avoiding REPLACE delete side effects for dependent references.
10. **Retired identities are excluded from new Catalog-bound propositions.** Marketplace publication is removed; public Marketplace product search, checkout, and seller-organization discovery exclude retired identities. New Offering components, customer pricing/product bindings, volume pricing, service-resource bindings, restaurant recipe bindings and Supplier Network Catalog/commercial listings reject or hide retired Catalog items. Supplier Network Marketplace integration and public seller-presence projections also exclude retired identities. Offering versions referencing a retired item become stale.

## Data model

### `catalog_product_identities`

- `id`: opaque stable identity.
- `organization_id`: canonical owner.
- `chat_id`: legacy tenant namespace.
- `legacy_product_id`: original product ID.
- `status`: `ACTIVE` or `RETIRED`.
- `created_at`, `updated_at`, `retired_at`.
- Unique `(chat_id, legacy_product_id)`.

### `catalog_sync_state`

- `chat_id`: tenant key.
- `version`: monotonically increasing Catalog snapshot version.
- `updated_at`.

Migration 97 creates both tables, backfills identities for existing Catalog rows, and seeds each tenant's sync version. Existing non-empty Catalogs start at version 1; empty Catalogs start at version 0.

## Sync contract

- Public `GET /catalog/:chatId` remains public and returns the current `catalogVersion`; it does not expose internal identity IDs.
- Authenticated owner `POST /catalog/:chatId` submits `{ products, catalogVersion }`; `products` must be an explicit array. An omitted/non-array `products` field is rejected so a malformed request cannot accidentally retire every item. An explicit empty array is the intentional retire-all operation.
- A version mismatch returns HTTP 409 with `CATALOG_VERSION_CONFLICT` and the current version.
- A missing version against an existing Catalog returns HTTP 409 with `CATALOG_VERSION_REQUIRED`.
- The PWA persists the version alongside its pending offline snapshot and separately under a tenant-scoped durable version key. Startup restores that accepted version before attempting sync, even after a successful sync cleared the pending marker and the device later restarts offline.
- On a version or stock-revision conflict, pending local edits are retained rather than silently overwritten by a remote snapshot. The client does not clear its pending marker or auto-refresh away unrelated local edits.
- Legacy offline snapshots that have no recorded version fail closed and require reconciliation before retrying.

## Offline reconciliation progress

- Added pure Catalog-domain three-way reconciliation primitives in `app/src/products/catalog-reconciliation.js`. They compare a durable base snapshot, local pending snapshot and current remote snapshot without storage or network side effects.
- Non-overlapping descriptive edits are merged automatically; same-field concurrent edits, concurrent additions and delete-versus-edit races are surfaced with explicit choices.
- Inventory-managed fields (`stock`, `stock_revision` and related quantity projections) are never resolved by ordinary Catalog field merge. They remain remote-projected and require a separate Inventory-authority refresh/reconciliation.
- Added `phase0/catalog-three-way-reconciliation-regression.mjs` and wired it into the Catalog Identity workflow.
- Durable base/session persistence is isolated in `app/src/products/catalog-reconciliation-storage.js`, independent of the UI, and covered by `phase0/catalog-reconciliation-storage-regression.mjs` for tenant isolation and snapshot recovery.
- The PWA now persists an accepted base snapshot per tenant after a server-confirmed pull or push. If any later persistence step or pending-marker clearance fails, the client restores the prior durable product snapshot, tenant version and accepted base together while retaining pending work. On Catalog version/retirement/stock conflict it fetches the current remote snapshot, durably stores base/local/remote plus remote version, and opens an explicit resolution dialog. Non-overlapping changes appear in the merged preview; users must choose local/server/delete for each supported conflict. Applying a resolution saves the merged local snapshot, durably adopts the remote version, and retains it as pending work for a separate sync. Product/version/pending-journal persistence failures roll back the in-memory and durable product/version state rather than leaving a partially applied resolution.
- Reconciliation sessions and base snapshots are tenant-keyed in the same durable storage layer. A failed remote fetch or session write leaves local edits untouched. Closing the dialog preserves the durable conflict session. After a browser restart, the normal tenant hydration restores the pending Catalog and the startup pull path reopens the saved conflict dialog before making another network attempt. If no durable session exists, ordinary dirty-state protection remains in place.
- Inventory conflicts are deliberately blocked from Catalog resolution; they require an Inventory-authority refresh. The current dialog explains this boundary and disables submission while such a conflict remains.
- **Still not production-complete:** the user-facing flow needs browser-level restart/tenant-switch verification, explicit Inventory refresh integration, stronger UI/accessibility coverage, and idempotent retry verification. It must not be treated as production-ready until those checks pass.

## Explicit non-goals

- No automatic Product matching across sellers or organizations.
- No mandatory Variant model.
- No seller SKU, external identifier, GTIN, serial, lot or packaging hierarchy in this increment.
- No new public identity endpoint.
- No DB replacement, broad rewrite, production migration or deployment.

## Remaining validation before merge

- Confirm the new three-way reconciliation regression passes in GitHub Actions.
- Browser-test tenant-scoped base snapshot persistence, remote conflict capture, dialog choices, restart/tenant switching, Inventory refresh handoff and safe retry. Confirm a resolved local snapshot is not silently submitted until the user initiates sync.
- Review every remaining direct Catalog consumer before treating retirement behavior as fully certified; current direct reads used to complete accepted PO receiving, accepted order fulfillment and cancellation are intentionally retained for historical commitment continuity.
- Validate migration 97 on a representative pre-migration database copy and verify backup/restore before any production migration.
- Run the focused identity, Marketplace discovery/checkout, seller-organization discovery, Offering freshness, service Catalog HTTP and Golden regressions.
- Run full Sellify CI, B2B Pricing Regression, Supplier Network regressions and Repository Security Checks.
