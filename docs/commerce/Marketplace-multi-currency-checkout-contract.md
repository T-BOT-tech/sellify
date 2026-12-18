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

## Persistence contract

- `marketplace_orders.currency = MULTI` is an internal parent marker only; it is not a transaction currency.
- `marketplace_orders.total_minor = 0` for multi-currency parents is a compatibility sentinel, never an amount due.
- `total_by_currency_json` is the authoritative parent summary; each entry is an integer minor-unit total in that currency.
- API responses expose `currency_mode: MULTI`, null scalar currency/total, and `totals_by_currency`.
- Seller orders, payment allocations, and settlements remain the monetary authorities.

## Channel behavior

The web/API checkout supports mixed-currency baskets. The legacy Telegram `sendData` handoff retains its single-scalar-total contract and is used only for single-currency baskets; mixed-currency Telegram WebApp baskets use the canonical API checkout with the verified Telegram buyer identity.

## Non-goals

No FX provider, currency conversion, consolidated payment, tax calculation, cross-border compliance or new settlement authority is introduced.
