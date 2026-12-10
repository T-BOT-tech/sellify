# B2B POS Pricing Snapshot — Client Safeguards

## Authority and endpoint

- The authenticated client reads the scoped snapshot from `GET /tenants/:chatId/b2b/pos-pricing/:customerId?product_ids=...`.
- The request is scoped to the active tenant, one canonical business Customer and the explicitly requested Catalog Products. The client must not use the superseded `/b2b/pricing-preview/` endpoint.
- The snapshot is a read-only preview/cache payload. It does not authorize an order price. Server-side order validation remains authoritative.

## Cache identity and freshness

- Cache keys include both tenant ID and canonical customer ID; snapshots must never be reused across either boundary.
- Cache payloads are accepted only when schema version, organization, customer, currency, pricing configuration row version and requested Product coverage are valid.
- Catalog price, currency, unit and quantity precision must still match the current Catalog values before a cached snapshot can influence a preview.
- Snapshot chunks must agree on organization, customer, currency and pricing configuration row version before they are combined.
- A snapshot past its freshness window, or one that no longer matches Catalog, is not used as current server pricing. The client requests a refresh with bounded retry frequency and uses its existing local provisional calculation until a compatible snapshot is available.

## Quantity and pricing behavior

- Quantity thresholds remain exact scaled integer units serialized as decimal strings. The client compares them with `BigInt`; it must not round thresholds or convert them through ordinary floating-point numbers.
- Quantity must be representable at the Catalog precision. Excess fractional precision or malformed quantities must not receive a volume-price preview.
- Product/unit/precision mismatches make the corresponding volume rule ineligible.
- Customer/Product contract prices, tier discounts, volume rules, currency and effective-time conditions retain the canonical evaluator's established precedence. The browser preview must not invent a new precedence.

## Offline behavior

- Local retail/B2B calculation remains available as provisional guidance when a compatible server snapshot is unavailable.
- Stale or incomplete snapshots must not be presented as current verified pricing.
- Queued orders retain the existing server-review behavior; synchronization re-evaluates against canonical server data and may require review.

## Regression coverage

The client cache regression covers the active endpoint, tenant/customer cache keying, exact threshold arithmetic, Catalog price/currency/unit/precision mismatch, stale snapshot expiry, offline fallback, chunk currency consistency, and protection against the superseded endpoint.
