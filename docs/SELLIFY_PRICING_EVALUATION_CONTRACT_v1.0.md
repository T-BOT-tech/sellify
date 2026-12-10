# Sellify Pricing Evaluation Contract v1.0

**Date:** 2026-12-09  
**Status:** Source-backed design contract for the next implementation batch; proposed precedence choices are explicitly marked for validation.  
**Strategic basis:** Sellify Commercial Architecture Refinement & Implementation Plan v1.1; Capability Leverage & Implementation Blueprint v1.1.  
**Repository baseline inspected:** `main` at `605103795aa51ef893ac557d17062e8786b0c9c6`.

## 1. Purpose and authority

Pricing is a coherent evaluation capability, not a scattered checkout calculation or a single mutable `price` field.

Pricing evaluates commercial amounts and returns evidence explaining the decision. Commerce preserves the accepted commercial facts at the Quote/Order acceptance boundary. Pricing must not create Orders, reserve Inventory, create Bookings, allocate assets, assign workers, execute Fulfillment, or mutate Payments/Settlements.

The evaluator must be reusable across POS, Quote, Offering and future commerce channels. Channel clients may cache a pricing result for offline display, but client-reported amounts are not canonical evidence.

## 2. Verified current repository behavior

### 2.1 Catalog and customer-specific rules

- Catalog Product/Service records provide the current base `price_minor` and currency.
- `customer_pricing_rules` is tenant-organization scoped and keyed by canonical `customers.id` plus `product_id`.
- A rule supports fixed `price_minor`, currency, active/inactive status, `effective_from`, `effective_to`, reason and creator.
- `upsertCustomerPricing` currently updates the same customer/product row on conflict; it is not an append-only pricing-rule history.
- `createQuote` now calls the shared server evaluator at one quote-creation instant. It applies an active effective customer/product fixed price first; otherwise it applies the assigned server-side customer tier and exact Product/unit volume rule when enabled. Client-supplied price/discount claims are ignored.
- Quote quantities remain positive integers in this implementation slice. Fractional Quote/PO quantity storage remains a separate schema-compatible follow-up.

### 2.2 Legacy POS B2B tier and volume pricing

- `app/src/b2b/pricing.js` computes the current local POS price from Catalog base price.
- If a selected local B2B account has a pricing tier, the tier percentage discount is applied first.
- If volume discounts are enabled and a matching quantity break exists, the volume percentage discount is applied second.
- `applyPercentDiscount` uses integer minor-unit arithmetic and rounds at each step.
- The local `pricingTiers` records contain `id`, `name`, and `discountPct`.
- The local `volumeDiscountTiers` records contain `id`, `minQty`, and `discountPct`.
- The local `b2bAccounts` records contain business/contact fields and `pricing_tier_id`, but no canonical `customer_id`.
- POS checkout sends `b2b_account_id`, account name and local tier metadata; it does not send a canonical business-customer binding from that account.
- `saveQueuedOrders` detects this local-only B2B context and marks pricing `REVIEW_REQUIRED` rather than claiming that a Catalog-equal amount is server verified.
- The customer-specific pricing UI explicitly uses canonical business customer IDs and documents that legacy local B2B accounts are not valid customer foreign keys.

These are distinct current paths. The unified evaluator must preserve the tier and volume capabilities while moving the decision authority to the server and linking the account to a canonical business customer.

### 2.3 Quantity and money

- `backend/lib/quantity.js` is now the shared exact scaled-integer quantity contract used by Offering Composition and POS order-line validation.
- Decimal-string inputs are parsed without floating-point conversion; excess fractional digits are accepted only when they are trailing zeroes. Numeric POS inputs normalize only harmless IEEE-754 representation noise within the existing 1e-8 step tolerance.
- POS order JSON now retains `quantity_units` as a decimal string alongside the display-compatible `qty`, Catalog unit and `quantity_precision`.
- POS line totals use exact BigInt multiplication and half-up rounding in integer minor units; money is never calculated with floating-point arithmetic.
- Quote items still store integer `quantity`; fractional Catalog quantities are not yet represented in the Quote line schema. Product quantity precision is still passed to the evaluator for canonical rule matching and line-total rounding.

This removes the duplicate Offering/POS quantity parsers. The Quote line schema remains the next quantity-compatibility gap.

Quote and Quote-derived Purchase Order lines now persist the evaluator result JSON as accepted commercial evidence. This records the evaluation timestamp, profile, source, unit price, line total, quantity precision and applied rule identifiers without recalculating accepted documents later.

## 3. Pricing inputs and evaluation context

The server evaluator should accept an explicit context:

- organization and tenant;
- canonical customer ID when known;
- Catalog Product/Service ID or Offering version/component reference;
- quantity as scaled integer units plus Catalog precision and unit;
- currency;
- evaluation timestamp;
- channel/source (POS, Quote, Offering, other);
- applicable customer agreement or pricing-profile reference where one exists;
- selected Offering components and their selection/quantity semantics where applicable.

The evaluator must verify tenant/customer/Product ownership and currency. It must not infer a customer solely from a display name. Legacy local B2B account mapping must be explicit or created through an authorized, duplicate-safe flow.

## 4. Rule capabilities

The target Pricing capability must support the following rule families, subject to the current canonical contracts and staged rollout:

| Rule family | Existing evidence | Target behavior |
|---|---|---|
| Catalog base price | Implemented | Fallback when no higher-priority applicable rule exists |
| Customer/Product fixed contract price | Implemented in `customer_pricing_rules` | Preserve effective dates and currency; add immutable rule-version provenance |
| Customer/organization tier pricing | Legacy local percentage tiers | Move to server-owned, organization-scoped tiers and canonical customer assignments |
| Quantity-based pricing | Legacy local percentage breaks; refinement scenario also specifies fixed price at a threshold | Support unit-aware quantity breaks, percentage discounts and fixed unit prices |
| Discounts/promotions | Partial/legacy behavior | Add explicit rule type, scope, stacking and effective window rather than channel-specific arithmetic |
| Component-level pricing | Not yet connected to Offering | Evaluate each chargeable component and preserve component-level evidence |
| Taxes and applicable charges | Not established as one complete canonical authority in the inspected path | Integrate a governed tax/charge authority; do not hardcode a country-specific tax calculation into Catalog or POS |
| Currency and rounding | Integer minor units and tenant/product currency checks exist | Preserve currency precision, rounding method and effective-time context in the result |
| Time-bounded validity | Customer rules have effective dates | Apply one evaluation timestamp consistently across all lines and rules |

## 5. Proposed result contract

The evaluator should return a structured, explainable decision, not just a number:

- evaluation status: `PRICED`, `PRICE_PENDING`, `REVIEW_REQUIRED`, or `REJECTED`;
- currency and evaluation timestamp;
- quantity units, precision and unit;
- Catalog base unit price;
- selected customer/contract/tier/quantity rules and immutable rule-version references;
- ordered applied discounts and their amounts;
- tax/charge outcomes where a canonical authority is connected;
- final unit and line totals in integer minor units;
- explicit reason codes and source/provenance;
- evaluator/schema version.

Unknown, stale or unauthorised evidence must not be represented as a verified zero price. A manual/contract quote requirement should produce an explicit pending/review state.

## 6. Recommended precedence — proposed, requires acceptance tests

The existing repository proves only that local POS tier discount is applied before local volume discount, and that the canonical Quote path prefers an active customer/product fixed price over Catalog base price. It does not yet define a unified precedence across all rule families.

Recommended initial policy:

1. Validate customer, product, unit, quantity, currency and effective timestamp.
2. If an active explicit customer/product fixed contract price applies, use it as the final unit-price basis by default; do not silently stack generic tier/volume discounts on top.
3. Otherwise start from Catalog base price.
4. Apply the assigned customer-tier percentage discount.
5. Apply the best applicable volume percentage discount after the tier discount, preserving the existing POS order of operations.
6. If a fixed quantity-price rule applies, use an explicit rule priority/stacking policy. Recommended default is override rather than accidental stacking.
7. Apply supported taxes and charges after the net item price, using their own authority and rounding rules.

This precedence must be encoded in tests and returned provenance. It must not be hidden in client code.

## 7. Important policy decisions before implementation

1. **Contract price vs tier/volume:** recommended fixed customer/product contract price overrides generic discounts; confirm with existing customer agreements.
2. **Fixed quantity price vs percentage discount:** require explicit priority and stacking policy. The refinement scenario is Standard 100, Customer A contract 90, Customer B quantity price 85 at 100+ units.
3. **Quantity scope:** recommended volume quantity is aggregated per Product within the commercial transaction, not independently per duplicate line. This prevents splitting lines to manipulate a break; confirm this does not break an existing business convention.
4. **Unit scope:** current global local volume thresholds are not safe across kg, liters, pieces and service units. New server quantity rules should be Product/unit-aware. Legacy global rules must be migrated with an explicit scope or flagged for review, not blindly applied to every unit.
5. **Legacy B2B account mapping:** link each local account to one canonical business customer. Do not auto-merge on name alone. Use exact verified identity or explicit user selection; unresolved duplicates remain unlinked.
6. **Tier and volume migration:** migrate existing local settings and assignments without deleting or reducing them. Server becomes the authority; clients may hold a versioned read-only cache for offline display.
7. **Taxes and charges:** identify existing tax/fee authority before implementing calculations. Keep currency, tax and fee snapshots at the accepted commercial boundary.
8. **Offering pricing mode:** decide whether the initial supported mode is component-sum only or also fixed-bundle/quote-required. The current Offering schema stores component treatment metadata but no Offering-level fixed price. Do not infer a bundle price from `INCLUDED` components.

## 8. Offline POS behavior

- POS may display a locally cached, versioned pricing policy while offline.
- The queued order must retain the canonical customer link, quantity/unit/precision, cached pricing policy version and client calculation evidence.
- On sync, the server recomputes using the policy effective at the order's recorded evaluation time where that policy version is still available.
- If the policy is missing, changed, stale, or the customer mapping cannot be verified, return `REVIEW_REQUIRED`; do not silently rewrite the submitted amount or claim server verification.
- Authorized review remains available for genuinely unprovable historical/offline context.
- Exact retry remains idempotent; a changed payload under the same local order ID remains a conflict.

## 9. Quote and accepted-commercial snapshot requirements

The current Quote line stores Product ID, description, integer quantity, unit price, currency, line total and a pricing-rule ID. The target extension must preserve:

- canonical Product/Service or Offering reference;
- Offering version and component reference/key when applicable;
- quantity units, Catalog precision and unit;
- evaluated unit price and line total;
- applied discounts and taxes/charges;
- currency and rounding;
- customer/contract/tier/quantity rule IDs and immutable versions;
- evaluation timestamp and evaluator version;
- applicable commercial terms and Quote validity;
- final accepted total.

The Quote must snapshot these facts when issued/accepted as appropriate. Later Catalog or Pricing rule changes must not rewrite the historical Quote or accepted Order.

## 10. Side-effect boundaries

Pricing evaluation must not:
- reserve/decrement Inventory;
- create Service Bookings;
- allocate Rental/Asset resources;
- schedule or assign Logistics/Fulfillment;
- assign Workforce;
- create or transition Commerce Orders;
- create or mutate Payments, refunds or Settlements.

It returns an evaluation result. Commerce owns the accepted commercial record; operational domains own their commitments and execution.

## 11. Required regression scenarios

- Catalog base price 100 with no other applicable rule.
- Customer A explicit contract price 90.
- Customer B fixed quantity price 85 at 100+ units.
- Legacy POS customer tier discount then volume discount, with integer minor-unit rounding at each step.
- Contract-price override does not accidentally double-discount.
- Effective-from/effective-to boundaries use one evaluation timestamp for all lines.
- Unit-aware quantity break: 100 pieces must not equal 100 kg or 100 service hours.
- Fractional Catalog quantity uses exact scaled units and matching unit/precision.
- Duplicate Product lines use the defined aggregate quantity scope.
- Currency mismatch and invalid/foreign customer/Product are rejected.
- Client-submitted price cannot override server evaluation.
- Offline stale policy or missing canonical customer mapping produces `REVIEW_REQUIRED`.
- Rule updates preserve historical quote/accepted-order snapshots.
- Offering component treatments (chargeable/included/display-only) produce correct line and total behavior.
- Pricing evaluation causes no operational or financial side effects.

## 12. Implementation sequence

1. Add the shared exact quantity utility and reuse it in POS order validation and Offering Composition. **Implemented in the current quantity-foundation change; Quote quantity extension remains open.**
2. Add versioned server Pricing policy storage for customer tiers and unit-aware quantity rules; preserve current customer/product fixed rules with immutable provenance.
3. Add canonical B2B local-account → business-customer linking and migrate local tier/volume configuration safely.
4. Implement one server evaluator and use it in Quote creation and POS order sync/review.
5. Define Offering pricing mode and integrate component-level evaluation.
6. Extend Quote lines for fractional quantities and Offering/component references; snapshot evaluation results.
7. Implement Quote acceptance → canonical Commerce Order and preserve accepted commercial facts.
8. Connect component traceability and operational requests only after Order acceptance.

**Completion status:** This document defines the next Pricing implementation contract. It does not claim that the unified evaluator, server tier/volume policy, local-account mapping, tax/charge rules, or Quote/Order integration already exist.


## Product- and unit-scoped volume discount rules (migration 88)

Volume discount rules are scoped to a canonical tenant Catalog Product (`productId`) and its canonical Catalog unit (`unitCode`). The backend rejects missing Product/unit scope, Products outside the tenant catalog, and unit values that do not match the Product's stored `unit`. Any pricing evaluator must match a rule to the same canonical Product and unit as the order line; cross-unit aggregation is invalid. The migration alone does not activate rules. Current server paths use the shared evaluator for B2B POS order-sync verification and B2B Quote creation. POS sync compares the submitted unit price with the server result and marks mismatches for authorized review; it does not silently rewrite an offline order. The server configuration flag controls whether volume rules participate in those evaluations.

Migration 88 adds nullable `product_id` and `unit_code` columns without rewriting existing rows. Existing unscoped rules remain visible as legacy records and must not be applied. Replacing a pricing configuration while legacy rows exist is blocked unless the caller explicitly sets `acknowledgeLegacyVolumeRuleRetirement: true`; review and explicit retirement are required before those rows can be discarded. This schema/API change does not by itself activate volume discounts in POS or Quotes.


## Typed and exact-quantity volume pricing (migration 89)

Migration 89 extends Product/unit-scoped volume rules with:
- an exact threshold stored as scaled integer quantity units plus the Catalog Product's quantity precision;
- an explicit rule type: `PERCENT_DISCOUNT` or `FIXED_UNIT_PRICE`;
- a fixed unit price in integer currency minor units for fixed-price rules.

The existing `min_qty` column remains as a compatibility/sort projection. Existing Product/unit-scoped percentage rules are backfilled using the canonical Product quantity precision. Legacy global rules remain unscoped and inert; this migration does not infer a Product, unit, or precision for them.

A fixed quantity unit price is an explicit override of generic tier/percentage discounts at its threshold. It is not silently stacked with those discounts. Percentage rules retain the established tier-then-volume order. Where multiple rules qualify at the same threshold, fixed unit price takes precedence, then configured display order determines a stable choice. A rule threshold must use the same quantity precision as its canonical Product.

The Product/unit-scoped rule editor manages these rules through the versioned server configuration API. When the server volume-pricing flag is enabled, the trusted B2B Quote path uses the rules to calculate and snapshot Quote prices; the B2B POS order-sync path uses them to verify submitted offline prices and records expected price, source and applied-rule evidence. A mismatch remains REVIEW_REQUIRED and is not automatically repriced. Offline POS display and checkout still use their local cached/legacy calculation path; a versioned server-policy cache and conflict-aware offline pricing handoff remain follow-up work.


## Scoped POS pricing policy snapshot

The authenticated POS pricing snapshot endpoint provides a read-only, tenant-scoped cache payload for one active canonical business Customer and an explicit list of Catalog Products. It returns only that customer's active Product fixed-price rules, assigned active tier, and active Product/unit volume rules matching the selected Products' canonical units, together with Catalog price/currency/quantity precision and the server pricing configuration row version.

The endpoint requires the existing `orders:create` permission because it is a narrowly scoped pricing-use operation for a POS order creator. It does not expose the organization-wide pricing configuration or other customers' pricing rules. The broader configuration and customer-pricing management/read endpoints retain their existing `b2b:pricing:view` / `b2b:pricing:manage` authorization.

This snapshot is a provisional offline display input, not canonical order evidence. On synchronization, the server independently recomputes the B2B POS price using its current authoritative records. A stale or mismatched offline amount remains subject to the existing pricing-review gate; the snapshot never authorizes the client to overwrite server prices or rewrite accepted Order amounts.
