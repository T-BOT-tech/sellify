# Sellify Catalog Identity and Physical-Product Contract Audit

**Audit date:** 2026-12-21  
**Repository:** [T-BOT-tech/sellify](https://github.com/T-BOT-tech/sellify)  
**Exact main baseline:** ecd78b2d3c3bc72c345a76ea51272b0b12a46ad9  
**Scope:** Commercial Architecture Refinement & Implementation Plan v1.1, Phase 0–2 (Catalog identity and physical-product contract validation).  
**Status:** Source-backed implementation audit; not deployment or production certification.

## 1. Executive result

The current mainline supports a useful tenant-scoped Product/Service Catalog with basic commercial descriptors and exact unit precision. It does **not** yet establish canonical first-class Variant, seller SKU, GTIN/barcode, serial-instance, or batch/lot identity contracts.

Do not treat arbitrary JSON payload properties or Supplier Network supplier_sku as canonical Catalog identity. Do not add a global Product registry or generalized attribute/identifier schema merely to fill these gaps.

The protected Catalog identity foundation in PR #397 is still a draft and is not part of this main baseline. It establishes stable tenant/organization-bound Catalog identities, retirement/tombstones, versioned writes and offline conflict reconciliation; it explicitly does not introduce mandatory Variants, SKUs, GTINs or a global Product registry.

## 2. Verified current-main Catalog contract

### Canonical identity and persistence
- The current Catalog row key is (chat_id, product_id) in catalog_products.
- The Catalog row stores the remaining item payload in product_json; the table also has price, compatibility stock, marketplace publication and update columns.
- productFromRow() reconstructs the JSON payload and overlays server-owned stock revision, currency and price.
- getCatalog() reads tenant-scoped rows; saveCatalog() writes within a SQLite transaction.
- The current identity is a tenant-scoped item ID, not a globally deduplicated Product identity.

### Supported Product/Service descriptors
The current normalizer and editor support:
- item_type: product or service;
- name and integer minor-unit price/currency;
- category;
- unit and quantity precision from 0–6 decimal places (fractional precision requires a non-empty unit);
- tags and simple modifier strings;
- image/image URL;
- Marketplace listing flag;
- optional logistics service profile/delivery model where the service contract applies.

The current editor exposes Product/Service type, name, price, category, unit, quantity precision, tags, restaurant modifiers, image and Marketplace listing. It does not expose a canonical variant, SKU, barcode or serial/lot workflow.

### Product/Service and operational boundaries
- Product/Service type changes are guarded when relevant Order or physical Inventory history exists.
- Catalog does not own authoritative physical stock balances or movements. inventory_movements remains the canonical physical stock ledger; Catalog stock is a compatibility projection.
- Service Booking is a separate operational lifecycle; a Service Catalog record does not itself create a booking.
- Marketplace listing/publication is not proof of operational availability or stock commitment.

### Supplier SKU distinction
supplier_network_catalog_listings.supplier_sku is a supplier-network listing field. It is not a canonical seller SKU on catalog_products, not a global Product identifier, and not a GTIN/barcode registry.

## 3. Capability status

| Requirement | Current-main evidence status | Decision |
|---|---|---|
| Tenant-scoped Product/Service identity | Implemented in current Catalog contract | Preserve; complete the protected identity/versioning work through PR #397 |
| Product vs Service discriminator | Implemented and regression-covered | Preserve the existing distinction |
| Category, unit, quantity precision, tags, modifiers, image | Implemented within current bounded contract | Reuse; do not generalize without validated use cases |
| Exact fractional Marketplace quantity | Source/CI integrated through PRs #428 and #429 | Keep server Catalog unit/precision authoritative |
| Variants/options | Not established as canonical Catalog entities | Design only against selected real journeys; do not infer from string modifiers |
| Seller SKU | Not established in canonical Catalog | Keep supplier listing SKU separate; define ownership and uniqueness scope before adding |
| GTIN/barcode/external product identifiers | Not established as canonical Catalog contract | Add only when a validated channel, scanning or interoperability journey requires it |
| Serial-instance identity | Not established | Defer to a specific serialized-goods operational journey |
| Batch/lot identity | Not established | Defer to traceability, expiry, recall or receiving requirements |
| Physical stock/location/movement | Canonical Inventory authority exists | Do not duplicate in Catalog |
| Availability and feasibility | Separate operational concerns exist | Do not infer availability from listing visibility or Catalog existence |

## 4. Protected work and migration constraints

- The main branch is currently unprotected (GitHub branch metadata reports protection disabled). No branch-protection or ruleset settings were changed in this work.
- PR #397 remains open and draft. Its head had historical green Catalog Identity Foundation and full Sellify CI runs, but it has not been merged or production-rehearsed.
- PRs #398–#402 remain a protected stacked operational chain based on the Catalog identity work. Do not modify or rebase them casually.
- PR #431 is merged at this main baseline. It reserves migration 97 for the Catalog identity foundation and moves Marketplace reservation quantity metadata to migration 104.
- Migration 103 remains protected and untouched.
- PR #430 (Marketplace buyer price/currency expectations) remains a separate draft based on an older main commit. Its old green checks do not certify the current main baseline; it must be rebased and revalidated before merge.

No migration number or new Catalog table is proposed by this audit.

## 5. Evidence and source locations

- [Catalog normalizer and persistence](https://github.com/T-BOT-tech/sellify/blob/ecd78b2d3c3bc72c345a76ea51272b0b12a46ad9/backend/lib/store-sqlite.js): normaliseProduct(), productFromRow(), getCatalog(), saveCatalog(), catalog_products schema and migration runner.
- [Catalog editor](https://github.com/T-BOT-tech/sellify/blob/ecd78b2d3c3bc72c345a76ea51272b0b12a46ad9/app/src/products/catalog.js): renderCatalog(), renderProductFormSelects(), addProduct(), saveProductEdit().
- [Catalog HTTP boundary](https://github.com/T-BOT-tech/sellify/blob/ecd78b2d3c3bc72c345a76ea51272b0b12a46ad9/backend/server.js): handleCatalogGet(), handleCatalogPost().
- [Service Catalog HTTP regression](https://github.com/T-BOT-tech/sellify/blob/ecd78b2d3c3bc72c345a76ea51272b0b12a46ad9/phase0/first-experience-service-catalog-http-regression.mjs)
- [Service Catalog frontend/sync regression](https://github.com/T-BOT-tech/sellify/blob/ecd78b2d3c3bc72c345a76ea51272b0b12a46ad9/phase0/first-experience-service-catalog-frontend-sync-regression.mjs)
- [Catalog identity foundation PR #397](https://github.com/T-BOT-tech/sellify/pull/397)
- [Migration collision correction PR #431](https://github.com/T-BOT-tech/sellify/pull/431)
- [Marketplace stale price/currency PR #430](https://github.com/T-BOT-tech/sellify/pull/430)

## 6. Next safe sequence

1. Complete the protected Catalog identity/version/conflict foundation and its migration rehearsal; preserve PR #397–#402 as a coordinated chain.
2. Complete older-PWA compatibility and offline reconciliation validation tracked by [issue #406](https://github.com/T-BOT-tech/sellify/issues/406).
3. Select one physical-product pilot and identify only the variant/option semantics it actually needs (for example, size/colour/capacity); distinguish those from SKU, GTIN, serial and lot identity.
4. Define ownership, uniqueness scope, lifecycle, API/UI, tenant authorization, migration/backfill and historical snapshot behavior before implementation.
5. Keep availability, inventory, pricing, commercial acceptance and fulfillment as separate authorities. A variant selection must resolve to a canonical sellable Catalog identity before it can appear in accepted commercial snapshots.
6. Add end-to-end tests for Marketplace, POS, Offering, Procurement/Receiving and Fulfillment consumers that actually use the new identity contract.

## 7. Certification boundary

This document records source inspection and references existing CI evidence. It does not claim:
- deployment verification;
- a production database migration rehearsal or backup/restore rehearsal;
- customer/device acceptance;
- complete Variant/SKU/GTIN/serial/lot capability;
- production operational readiness.

**Conclusion:** preserve the current Catalog and Inventory authorities, complete the protected stable-identity foundation, then design a narrowly scoped Variant/identifier increment from a validated physical-product pilot.