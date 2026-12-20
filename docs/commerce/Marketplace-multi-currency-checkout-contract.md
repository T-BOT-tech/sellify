# Marketplace Multi-Currency Checkout Contract

## Commercial model

A single Marketplace parent order may coordinate seller orders denominated in different transaction currencies. The parent is a grouping/coordination record, not one fungible monetary obligation.

- Each seller order retains its seller-authoritative currency and subtotal.
- Payment allocations and settlements remain seller-scoped and currency-specific.
- Parent totals are represented as a map of currency code to integer minor-unit amount.
- A multi-currency parent has no scalar payable total or single transaction currency.
- Single-currency parent records retain their existing `currency` and `total_minor` fields for compatibility.

## FX and display

- Checkout does not convert between currencies.
- No exchange rate is inferred from country, seller, display currency or client input.
- The buyer sees separate totals, for example `ETB 2,400 + KES 1,500`.
- FX display/conversion requires a separately sourced, timestamped, expiring quote and explicit buyer acceptance. It must not rewrite seller obligations or settlement currencies.

## Buyer price/currency consent

- Buyer-provided `price` (integer minor units) and `currency` are optional expected-value preconditions, not monetary authority.
- When supplied, the backend compares them with the current seller Catalog price and seller transaction currency before any inventory/order mutation.
- A mismatch returns `409 MARKETPLACE_PRICE_CHANGED` or `409 MARKETPLACE_CURRENCY_CHANGED`; the client must refresh the listing and obtain buyer review before submitting a new checkout intent.
- The server always calculates seller-order totals from current Catalog price and seller currency. It never uses the buyer's expected values to calculate or persist the amount.
- Expected price/currency values participate in the idempotency request hash when present. A successful retry replays the original accepted order before consulting mutable Catalog data; it does not reprice an already accepted order.
- Legacy clients that omit these optional fields retain their existing request-hash compatibility, but do not receive stale-price protection until they send the expected values.

## Persistence contract

- `marketplace_orders.currency = MULTI` is an internal parent marker only; it is not a transaction currency.
- `marketplace_orders.total_minor = 0` for multi-currency parents is a compatibility sentinel, never an amount due.
- `total_by_currency_json` is the authoritative parent summary; each entry is an integer minor-unit total in that currency.
- API responses expose `currency_mode: MULTI`, null scalar currency/total, and `totals_by_currency`.
- Seller orders, payment allocations, and settlements remain the monetary authorities.

## Channel behavior

The web/API checkout supports mixed-currency baskets. The legacy Telegram `sendData` handoff has neither a unit/precision contract nor the expected-price/currency precondition path, so it is retained only for single-currency, unitless, whole-number carts. Unit-aware/fractional and mixed-currency Telegram WebApp baskets use the canonical API checkout with the verified Telegram buyer identity.

## Non-goals

No FX provider, currency conversion, consolidated payment, tax calculation, cross-border compliance or new settlement authority is introduced.
