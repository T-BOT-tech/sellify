# B4b — Versioned fixed-bundle pricing for Offerings

Status: integrated on `main`; current-main regression coverage verified; deployment/production operation not certified  
Integrated implementation: PR #370 lineage  
Migration: 93 (included-component policy migration 92 precedes it; accepted Quote conversion is migration 94)  
Verification baseline: `7570ffb4ae15617702ecc8d46ddec513a620c9ec` (main snapshot audited 2026-12-21)

## Business outcome

Allow a merchant to publish a Product/Service Offering with one explicit fixed base price while retaining component selection, server-side pricing for add-ons, canonical Catalog identity, and historical commercial snapshots.

This extends the existing Offering and Pricing capabilities. It does not create a second Catalog, a separate Pricing engine, or a new operational authority.

## Versioned Offering contract

Each Offering version has:

- `pricingMode`: `COMPONENT_SUM` (default for existing and new legacy-compatible versions) or `FIXED_BUNDLE`.
- `fixedBundlePriceMinor`: non-negative integer in the organization's currency minor units.
- `fixedBundleCurrency`: the organization's canonical currency.
- Existing component definitions and selection rules.

A published version's pricing mode, amount, currency, and inclusion policy are immutable. Draft revisions inherit the published pricing definition.

The merchant enters a decimal amount in the organization's currency. The server parses it using that currency's fraction-digit precision and integer arithmetic; the browser does not author a trusted minor-unit total.

## Fixed-bundle component semantics

For `FIXED_BUNDLE`:

- `INCLUDED`: covered by the fixed base price; the selected component's standalone canonical Pricing evaluation is retained as reference evidence and the component contributes zero additional charge.
- `CHARGEABLE`: a separately priced add-on; selected quantities are evaluated by the existing server Pricing evaluator under the Quote context.
- `DISPLAY_ONLY`: informational and not charged.
- The fixed base price is charged once per Offering selection, not once per component.
- Optional and alternative selections do not change the fixed base price. The merchant is explicitly defining those choices as variants within the same base-priced proposition.
- At least one `INCLUDED` component must be defined in the Offering and at least one must be selected for each Quote selection.
- `INCLUDED` components must use fixed quantities. Quantity-selectable components must be `CHARGEABLE` add-ons so their changed quantities are priced by canonical Pricing.
- Alternative-group cardinality and component dependency checks remain in force.

For `COMPONENT_SUM`, existing behavior remains unchanged: chargeable components are priced individually, and included components still require the explicit `ZERO_INCREMENTAL` policy.

## Quote and Purchase Order snapshots

A fixed bundle is an Offering-level commercial charge, not an artificial Catalog product line. Therefore the fixed base amount is stored in a separate `quote_offering_pricing` snapshot associated with the exact Offering selection. Component rows remain tied to their canonical Catalog products/services.

The Quote total is:

`fixed bundle base amounts + selected CHARGEABLE component line totals + other ordinary Quote line totals`.

Included and display-only component lines contribute zero. The fixed bundle snapshot preserves the Offering/version identity, selection identity, name, amount, currency, evaluation timestamp, and Pricing provenance. The accepted buyer Purchase Order receives a separate immutable copy in `purchase_order_offering_pricing`.

This intentionally does not invent a proportional allocation across component lines. Such allocation would require a separate, explicit policy for tax, refunds, revenue attribution, and component-level financial treatment. No such authority or policy is assumed here.

## Pricing scope and explicit non-goals

- The fixed base amount is a literal versioned Offering price in v1; customer-tier and product-volume discounts are not silently applied to it.
- Selected `CHARGEABLE` add-ons continue to use the existing canonical customer/product, tier, and volume Pricing evaluation.
- Offering-specific customer/contract pricing and discounts require a separately specified rule and precedence in the existing Pricing authority.
- Taxes, fees, negotiated overrides, fixed-price schedules by option/quantity, and component-level allocation are not introduced here.
- Quote acceptance and Purchase Order creation do not reserve inventory, book services, allocate resources, capture payment, or initiate fulfillment.
- The seller-side accepted-Quote-to-Order bridge is integrated in migration 94 and preserves the Offering-level price snapshot in the canonical seller Order; a total-only copy is not sufficient line-level provenance.

## Validation

The dedicated regression covers:

- Currency-precision parsing and fixed-bundle amount snapshots.
- Included, chargeable add-on, and display-only treatment.
- Alternative selection and fixed base price invariance across valid options.
- Fixed base charged once per Offering selection.
- Exact Quote total and buyer Purchase Order snapshot preservation.
- Published Offering and Quote/PO snapshot immutability.
- Draft revision inheritance.
- Invalid price precision, missing INCLUDED component, and selectable INCLUDED quantity rejection.

Current-main evidence: the baseline workflow includes both fixed-bundle and included-component pricing regressions, and both passed in the verified mainline run. Deployment, provider operation, and production certification remain separate acceptance gates.
