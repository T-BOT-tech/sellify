# Sellify Pricing Evaluation — Phase 4 Contract

**Date:** 2026-12-09  
**Repository baseline:** `T-BOT-tech/sellify` main `605103795aa51ef893ac557d17062e8786b0c9c6`  
**Status:** Phase 4A shared evaluator is merged in main `a7705a72319a3f35df9ebb7a97cc927c70e1ce0b`. Phase 4B organization-scoped B2B pricing configuration API and migration 87 are under implementation on branch `feat/canonical-b2b-pricing-config-20261209`; client synchronization, Customer mapping UI and live POS activation remain incomplete.

## 1. Responsibility

Pricing evaluates a commercial line or selected Offering configuration in an explicit context. Commerce records the quote/order facts that were evaluated and accepted. Payment records financial outcomes. Catalog remains the identity and descriptive authority.

Pricing must not:
- mint Product/Service identities or mutate Catalog;
- treat a browser-calculated total as server-verified;
- create Quotes, Orders, Payments or operational commitments as a side effect of evaluation;
- rewrite historical Quote/Order facts when current rules change;
- invent taxes, fees, promotions, subscriptions, rental duration or contract semantics that are not represented by an authoritative rule.

## 2. Verified source behavior to preserve

### Quote channel
The existing server Quote path:
1. requires an organization-owned business Customer and tenant-owned Catalog item;
2. evaluates one active customer/product fixed-price rule at one evaluation instant;
3. otherwise falls back to canonical Catalog price;
4. rejects currency mismatch and invalid money;
5. ignores client-supplied unit-price fields;
6. snapshots quantity, description, unit price, currency, line total and the pricing-rule ID.

The current Quote path is whole-number quantity and does not yet evaluate quantity breaks, taxes, fees or Offering component treatments.

### POS channel
The existing browser POS path:
1. starts from Catalog price in integer minor units;
2. applies the selected local B2B account's pricing-tier percentage, if present;
3. applies the best matching volume discount after the tier discount;
4. rounds each discount to an integer minor-unit amount.

This behavior is currently calculated from local browser state: B2B accounts, pricing tiers and volume-discount tiers. It is not yet a canonical server-side Pricing rule set. The backend correctly classifies orders carrying this local-only B2B context as REVIEW_REQUIRED rather than trusting the client calculation.

**Compatibility rule:** do not remove or silently change the existing POS tier/volume behavior while moving its configuration and evaluation to server authority.

## 3. Shared evaluation input and output

The shared evaluator accepts server-loaded inputs only:
- canonical Catalog unit price and currency;
- Catalog quantity unit and precision;
- canonical evaluation timestamp;
- optional active customer/product fixed-price rule;
- optional customer pricing-tier assignment;
- optional volume-discount rules and enablement;
- explicit channel/profile context.

It returns:
- schema version and evaluated/pending status;
- evaluation profile and source;
- evaluation timestamp;
- canonical currency;
- validated quantity, unit precision, evaluated unit price and line total;
- applied rule identifiers/types and relevant discount evidence;
- stable reason codes when evaluation cannot be completed.

The evaluator never accepts a client-authored total or client-authored price provenance as trusted input.

## 4. Initial deterministic profile behavior

The implementation foundation preserves the existing channel contracts:

| Profile | Evaluation behavior |
|---|---|
| `QUOTE` | Active canonical customer/product fixed price; otherwise Catalog base. This matches the current Quote contract. |
| `POS` | Active canonical customer/product fixed price takes precedence; otherwise Catalog base, then assigned B2B tier discount, then the best eligible volume discount. Tier then volume ordering and per-step minor-unit rounding preserve the existing POS calculation. |
| `STANDARD` | Active canonical customer/product fixed price when explicitly supplied; otherwise Catalog base. |

A negotiated customer/product fixed price is not silently discounted a second time by tier/volume rules. This is the proposed deterministic default for the shared evaluator; activating it for POS requires the canonical Customer mapping and server-owned tier/volume configuration to be in place.

## 5. Quantity, money and currency

- Money remains integer minor units.
- Percentage discounts are applied and rounded at each existing POS step, preserving current results.
- Quantity must be positive, finite and compatible with Catalog precision (0–6).
- Fractional line totals are calculated using integer quantity units and a single defined rounding to minor units; floating-point accumulation is not authoritative.
- Currency must match the canonical Catalog/tenant pricing context.
- Invalid precision, currency, amount, rule window or quantity fails closed with a stable reason/error code.
- Do not silently round a quantity to fit Catalog precision.

## 6. Rule precedence and effective time

- A fixed customer/product rule is eligible only when active and its effective window contains the evaluation timestamp.
- Effective-window boundaries are inclusive; stored timestamps are normalized to UTC.
- If no eligible fixed rule exists, the selected profile's fallback rules apply.
- POS tier and volume rules are server-loaded and deterministic; the highest eligible `minQty` break is selected.
- The evaluator records which rules actually contributed to the result.
- Tax, fees, promotions, organization/contract rules and time-based/rental/subscription pricing remain explicit future rule families; they must not be approximated by hidden client logic.

## 7. Canonical Customer mapping and offline behavior

**Phase 4B backend foundation in progress:** the current branch adds migration 87 and an organization-scoped configuration contract:
- `GET /tenants/:chatId/b2b/pricing-config` reads the organization pricing configuration.
- `PUT /tenants/:chatId/b2b/pricing-config` requires `b2b:pricing:manage`, an `expectedVersion`, and a complete validated configuration.
- The configuration contains pricing-tier definitions, volume-discount breaks, the volume-discount enablement flag, and assignments from canonical business Customer IDs to pricing-tier IDs.
- Writes are transactional, audit-recorded, tenant/organization scoped, and protected by optimistic row-version conflict detection.
- Duplicate customer assignments, unknown tier references, non-business Customers, invalid discounts, invalid quantity breaks, cross-organization references and stale versions fail closed.
- Configuration is organization-scoped so stores/locations in one organization can share the same commercial policy; a Customer assignment must still reference a business Customer in that organization.

The API is a backend foundation only. The existing browser B2B accounts, tier settings and volume rules remain local until the follow-on UI migration/reconciliation is merged. Do not claim that online POS pricing is server-authoritative merely because this API exists.

The existing local B2B account is not the canonical Customer record.

The existing local B2B account is not the canonical Customer record. The next implementation increment must:
1. allow an existing local B2B account to be explicitly linked to an organization-owned business Customer, or create/reconcile a canonical business Customer through the existing Customers authority;
2. preserve the local account ID and local data during migration/reconciliation;
3. persist tier definitions, customer-tier assignments, volume breaks and enablement in the existing tenant/organization backend boundary;
4. make server-loaded settings the source of truth for online evaluation;
5. retain local cached values only as offline guidance/provisional calculations;
6. keep offline orders with unverified local pricing in REVIEW_REQUIRED until server evaluation or an authorized review resolves them.

No customer identity is inferred solely from a matching name. Cross-tenant customer/tier references must fail closed.

## 8. Offering integration

Offering Composition defines which canonical Catalog components are selected. Pricing evaluates the selected components in context. Price treatment is interpreted by Pricing:
- `CHARGEABLE`: evaluate and include the component's price.
- `INCLUDED`: include it in the Offering amount only under an explicit server-side inclusion/package pricing rule; preserve the component breakdown.
- `DISPLAY_ONLY`: informational only, no charge and no operational request.

If any required component price is missing, stale, conflicting or unevaluable, return an explicit pending/unknown result. Do not publish a trusted total or create a Quote using browser arithmetic.

## 9. Acceptance invariants

Tests must cover:
- Catalog fallback and active/inactive/effective-window customer rules;
- exact POS tier-then-volume order and rounding compatibility;
- customer fixed-price precedence and no accidental double discount;
- highest eligible volume break;
- fractional quantities at each supported Catalog precision;
- currency mismatch and invalid money/quantity/rule rejection;
- server/client tampering and unauthorized configuration changes;
- tenant isolation for Customers, tier assignments, Catalog items and rules;
- offline provisional pricing and server review recovery;
- deterministic provenance and evaluation timestamp;
- historical Quote/Order stability after later Catalog or Pricing changes.

## 10. Implementation slices

**Phase 4A — Shared evaluator:** pure evaluator, quote integration and regression coverage. No live POS behavior change yet.

**Phase 4B — Canonical B2B pricing configuration:** tenant-scoped tier/volume configuration, Customer mapping, authorized APIs, safe local-data reconciliation and restart/offline compatibility.

**Phase 4C — POS server evaluation:** server evaluates queued POS lines from canonical Customer and pricing context; local calculation remains provisional only.

**Phase 4D — Offering pricing and Quote snapshot:** selected Offering version/components flow through server evaluation into immutable Quote line/component snapshots.

**Next after Phase 4:** verify and implement the accepted Quote → canonical Commerce Order bridge as a separate idempotent, transactional and audited operation. Do not conflate it with the existing B2B Purchase Order bridge.
