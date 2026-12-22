# Shared Inventory Command Contract and Cross-Pack Conformance

**Document type:** Domain contract and implementation conformance reference  
**Version:** 1.0  
**Status:** Proposed; source-derived; implementation changes remain separately gated  
**Applies to:** Warehouse, Procurement, Marketplace, Fulfillment, Agriculture, Restaurant and future commerce/operations packs  
**Canonical source baseline:** `main` at the time this document was prepared

---

## 1. Purpose

Define one reusable command boundary for physical inventory movements across Sellify experiences and vertical packs. The objective is to preserve one canonical physical-stock ledger while allowing different business journeys to initiate legitimate inventory consequences.

This document formalizes existing source behavior and identifies contract gaps. It does not create a new inventory service, ledger, event broker, universal workflow engine or capability registry. It does not authorize a schema migration or runtime change.

## 2. Authority model

- **Canonical physical movement record:** `inventory_movements`.
- **Canonical write operation:** backend `appendInventoryMovement()`, with its transaction-scoped implementation.
- **Canonical online client boundary:** `recordCanonicalInventoryMovement()` → `POST /tenants/:chatId/inventory/movements`.
- **Canonical offline/replay boundary:** `inventory.movement.record` → existing durable outbox → `POST /events/:chatId` → the same canonical Inventory movement authority.
- **Balance:** a projection derived from accepted ledger movements and the canonical balances read model.
- **Compatibility only:** legacy `product.stock` and `stockTransactions` representations. They must not become a competing writer for connected/current canonical contexts.

No experience, vertical pack, device, provider or adapter becomes the stock authority merely because it initiated a movement.

## 3. Responsibility boundaries

| Concern | Responsible authority |
|---|---|
| Business intent (receipt, sale, adjustment, damage, etc.) | Originating domain/journey |
| Permission to perform the operation | Server-side session, tenant, organization, location and Inventory authorization |
| Physical movement validation and persistence | Canonical Inventory backend |
| Movement identity and replay decision | Canonical `eventId` handling and unique ledger identity |
| Offline delivery persistence | Existing shared durable outbox |
| Accepted stock balance | Canonical Inventory projection/read model |
| Procurement receipt lifecycle | Procurement |
| Order and fulfillment lifecycle | Commerce / Core Fulfillment as applicable |
| Audit record | Existing audit authority |

A domain may own its business record and delegate the physical stock consequence to Inventory. For example, Procurement owns the receipt record; Inventory owns the resulting physical movement. One does not replace the other.

## 4. Single-movement command

### 4.1 Existing input shape

The current client constructs a command with these fields:

| Field | Meaning | Rule |
|---|---|---|
| `eventId` | Stable identity for this intended movement | Preserve exactly across retry/replay. Server generates one only when omitted; clients should supply one for durable retry. |
| `productId` | Canonical catalog product identity | Required; must resolve within the tenant's catalog. |
| `quantity` | Non-zero numeric movement quantity | Required; signed quantity is persisted as supplied. |
| `movementType` | Movement classification | Required; normalized uppercase and validated against the server allowlist. |
| `locationId` | Organization location receiving the movement | Strongly recommended for all new cross-pack calls; server currently resolves the organization's default location when omitted. |
| `referenceType`, `referenceId` | Originating business record reference | Optional; use stable domain record identity where applicable. |
| `occurredAt` | Time the movement occurred | Optional; server supplies receipt time when omitted. Preserve on replay when supplied. |
| `reason` | Human/business explanation | Optional; server truncates to 500 characters. |
| `metadata` | Bounded domain-specific context | Optional; must not replace canonical fields or authorization. |

The server derives tenant, organization and actor context from the authenticated route/session. Client-supplied organization or actor claims must not override that authority.

### 4.2 Supported movement types in the current backend

`PURCHASE`, `SALE`, `RETURN`, `TRANSFER_IN`, `TRANSFER_OUT`, `ADJUSTMENT`, `DAMAGE`, `LOSS`, `RESERVATION`, `RELEASE`, and `OPENING_BALANCE`.

This is the current backend allowlist, not a statement that every pack may use every type. A caller must use only the type whose business meaning and lifecycle are valid for its journey. Adding a type requires domain review and regression coverage.

### 4.3 Server validation and authorization

The online endpoint:
1. Resolves the tenant from the route.
2. Requires an authenticated tenant session.
3. Requires server-side `inventory:edit` authorization.
4. Validates any supplied location belongs to the organization and is within the actor's location scope.
5. Calls the canonical append operation.

The canonical append operation validates product identity, non-zero finite quantity, movement type, organization/location ownership, and rejects service catalog items from physical inventory. The database write and corresponding audit record occur in the canonical transaction.

### 4.4 Idempotency and conflict behavior

`eventId` is the movement's stable identity. An exact replay returns the existing canonical movement. A reused ID with a different intent is rejected with `INVENTORY_EVENT_ID_REUSED` (HTTP conflict); an ID already owned by another organization also fails closed.

The current replay comparison includes organization, location, product, quantity, movement type, reference type/id, reason, canonicalized metadata and supplied occurrence time. Do not generate a replacement ID merely because a response was lost.

## 5. Offline and uncertain outcomes

The existing shared outbox remains the single local delivery mechanism.

| Situation | Required interpretation |
|---|---|
| Local command durably enqueued | `PENDING`; not a canonical stock change |
| Request explicitly accepted by server | `ACCEPTED / SYNCED`; canonical movement exists |
| Server explicitly rejects the command | `REJECTED`; retain visible error/recovery path |
| Transport failure or response lost | `UNKNOWN`; retain and retry the exact payload and `eventId` |
| Retry returns the same accepted movement | Reconcile local work to the canonical movement |
| Same `eventId`, different intent | Conflict; do not silently overwrite or mint a new ID |

The event type is `inventory.movement.record`. The server validates tenant/session authorization and location scope before processing. It applies the event through the same canonical movement validator and protects the event receipt and movement identity against conflicting replay.

**Invariant: UNKNOWN is not SUCCESS.** A queued or transport-uncertain movement must not be projected as accepted canonical stock. Local intent may be displayed as pending work, but canonical balance remains based on server-accepted movements.

## 6. Multi-line atomic commands

The repository also has a distinct batch movement operation at `POST /tenants/:chatId/inventory/movements/batch`. It requires:
- `commandId` (non-empty, at most 128 characters);
- explicit `locationId`;
- 1–100 lines, each with a unique `lineId`, `productId`, non-zero finite `quantity`, `movementType` and optional line metadata;
- optional shared reference, reason, occurrence time and command metadata.

The backend canonicalizes line ordering and metadata, fingerprints the command, derives stable per-line movement event IDs from organization + command ID + line ID, and applies every line in one SQLite transaction. An exact duplicate returns the prior movements; reuse of a command ID for a different or incomplete command fails with `INVENTORY_COMMAND_ID_REUSED`. A failure in any line rolls back all movements in that command.

**Restaurant recipe/preparation consumption is a strong candidate for this existing batch boundary** because one preparation can consume several ingredients and must not partially consume only some of them. The current Restaurant bridge preflights a local stock projection and then calls the synchronous legacy mutation one line at a time. If this journey is activated or modernized, do not replace that with sequential single-movement API calls; use the atomic batch endpoint with a stable preparation-scoped `commandId` and stable ingredient `lineId` values, after verifying the intended preparation lifecycle and recovery behavior.

Agriculture harvest receipt currently represents one movement and can use the single-movement command if that journey is intended and wired. Do not infer an active UI journey from the exported bridge alone.

Do not emulate an atomic multi-line business operation by issuing unrelated single-movement requests and assuming they commit together. Use the existing batch boundary where its semantics fit, or retain the owning domain's transaction boundary where a stronger business transaction already exists.

## 7. Cross-pack integration rules

1. A pack expresses its own business intent and retains its own canonical business record.
2. Physical stock consequences are delegated to the shared Inventory authority.
3. The caller supplies stable references and a stable movement identity.
4. The caller must not mutate `product.stock`, local movement arrays or another pack's persistence as a substitute for the canonical command.
5. A vertical bridge may adapt a pack-specific contract to the canonical Inventory command, but must not create a second ledger or hide accepted/rejected/unknown outcomes.
6. Do not infer that a kitchen status, order status, purchase award, dispatch or booking automatically represents a physical movement. The owning lifecycle must explicitly define when the consequence occurs.
7. Preserve participant, tenant, organization and location isolation.
8. Keep the original business record and Inventory movement separately traceable.

### 7.1 Current flow mapping

| Journey | Owning business record | Inventory consequence |
|---|---|---|
| Warehouse receipt / adjustment | Warehouse operation | Canonical PURCHASE / ADJUSTMENT movement |
| Procurement receiving | Procurement receipt | Canonical PURCHASE movement per accepted receipt line |
| Marketplace checkout | Marketplace / Commerce order | Canonical SALE after canonical balance validation |
| Marketplace cancellation | Marketplace / Commerce cancellation | Canonical RETURN where the existing cancellation rules authorize it |
| Core Fulfillment terminal consequence | Fulfillment | Canonical SALE under the existing fulfillment transaction |
| Restaurant kitchen status | Restaurant order / kitchen projection | No movement merely because a kitchen status changes |
| Agriculture receiving / field operations | Agriculture domain record | Requires explicit mapping of the actual business event; do not assume a generic legacy stock mutation is equivalent |

## 8. Source reconciliation findings

The current source corpus contains a known authority-description conflict:

- FUX-49, FUX-50, FUX-51 and FUX-52 describe the canonical API/outbox/ledger path and classify legacy local stock mutation as compatibility-only.
- `app/src/warehouse/inventory.js` implements a guarded compatibility-only `applyStockChange()`.
- The Phase 13.11.17 Architecture-Lint document still names `app/src/warehouse/inventory.js#applyStockChange` as a canonical stock-mutation anchor and explicitly describes Agriculture's direct bridge import as legitimate.
- The Phase 16.2 authority registry also names `applyStockChange` as the Inventory execution boundary.
- `app/src/verticals/agriculture/inventory-bridge.js` exports `receiveHarvestIntoInventory()`, which imports and calls `applyStockChange()` synchronously and checks the local `inventoryMovements` projection for duplicates.
- The separate Agriculture ↔ Warehouse composition contract exports `buildAgricultureWarehouseReceivingHandoff()` and `executeAgricultureWarehouseReceivingHandoff()`. The latter delegates an existing Warehouse receiving contract to an injected `executeReceiving`; it does not execute the Agriculture Inventory bridge.
- Repository code search found no non-test production imports/calls of `receiveHarvestIntoInventory()`, `buildAgricultureWarehouseReceivingHandoff()` or `executeAgricultureWarehouseReceivingHandoff()`. The source-level functions exist, but a live product entry point is **not established**.
- `app/src/verticals/restaurant/inventory-consumption.js` exports `consumeThroughCoreInventory()`, which accepts and calls an injected `applyStockChange`; the Restaurant composition contract exposes this through `executeRestaurantInventoryHandoff()`.
- Repository code search found no non-test production imports/calls of `executeRestaurantInventoryHandoff()` or `consumeThroughCoreInventory()`. Existing Restaurant integration regressions exercise them with injected synchronous stubs, not a connected user journey.
- Separately, `phase0/inventory-movement-batch-runtime-regression.mjs` exercises the real backend batch operation: multi-line atomic commit, exact replay, conflicting command reuse, rollback on an invalid later line, concurrent replay and organization-bound event identity. This proves the backend batch primitive, not Restaurant UI/command wiring.
- Phase 13.12.1's authorization inventory explicitly records that Agriculture and Restaurant have no executable vertical authorization evaluator and that executable mutations must map to the canonical Core authorization boundary before mutation. The Inventory batch HTTP handler itself enforces Core Inventory edit authorization and canonical location scope.

These descriptions cannot all be authoritative at once. The source evidence supports the API/outbox/ledger as the current canonical mutation path, while some architecture metadata still encodes the older anchor. The correct next step is a controlled caller and regression audit, then a coordinated metadata/bridge update. Do not simply rename the function, weaken its guard, or change a single lint assertion.

## 9. Conformance checklist for each caller

- [ ] Business purpose and owning domain record are explicit.
- [ ] Correct movement type and trigger point are validated.
- [ ] Product is a physical-stock item, not a service.
- [ ] Organization and location scope are explicit and authorized server-side.
- [ ] Stable `eventId` survives timeout, retry, app restart and offline replay.
- [ ] Exact replay is idempotent; conflicting replay fails closed.
- [ ] Pending/unknown/rejected/accepted outcomes are distinct.
- [ ] No local projection claims canonical acceptance before server confirmation.
- [ ] No direct legacy stock mutation or second ledger is introduced.
- [ ] Audit and originating business reference remain traceable.
- [ ] Cross-pack and end-to-end regressions cover duplicate, conflict, unauthorized, wrong-location, offline, delayed and rejected outcomes.
- [ ] Physical-device offline/reconnect evidence is recorded separately from source-level regression.

## 10. Controlled next steps

1. Do not yet describe either vertical Inventory bridge as a confirmed production defect: current evidence establishes exported bridge code and test coverage, but not a user-facing route/module entry point.
2. Decide whether harvest receipt and preparation consumption are intended executable capabilities in the current product experience or future capabilities awaiting UI/workflow wiring.
3. If Agriculture harvest receipt is activated, replace the synchronous legacy bridge execution with the canonical single-movement command, preserve the harvest event identity/reference, and define how Warehouse Receiving acceptance relates to stock acceptance (one must not imply the other).
4. If Restaurant preparation consumption is activated, replace sequential legacy ingredient mutations with the existing atomic batch command; derive a stable `commandId` from the preparation lifecycle and stable line IDs from ingredient identity. Do not mark preparation consumption complete until the batch outcome is confirmed or explicitly represented as pending/unknown.
5. Before either integration becomes executable, map its actor, organization and location permissions to the canonical Core authorization boundary; the server endpoint remains authoritative.
6. Add end-to-end tests through the actual product entry point, including offline/restart/retry and rejection cases. Keep the existing backend batch runtime regression as the lower-level atomicity proof.
7. Update stale architecture anchors and tests only after caller disposition is agreed; preserve Warehouse, Procurement, Marketplace and Fulfillment behavior and all protected integrity controls.
8. Keep schema migrations, production data and existing active PR chains untouched unless a separately reviewed change proves they must change.

---

**Governing rule:** One canonical physical inventory authority; many legitimate business journeys. Reuse the command boundary and delivery infrastructure, preserve each domain's own records and lifecycle, and never turn local intent or a compatibility helper into a competing stock truth.
