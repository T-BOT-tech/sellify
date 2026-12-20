import assert from 'node:assert/strict';
import { calculateMarketplaceCartSummary } from '../app/src/marketplace/cart-totals.js';

const summary = calculateMarketplaceCartSummary([
  { qty: 2, listing: { price: 1250, currency: 'ETB', seller_id: 'seller-et', seller_name: 'Ethiopia Seller' } },
  { qty: 1, listing: { price: 3000, currency: 'KES', seller_id: 'seller-ke', seller_name: 'Kenya Seller' } },
  { qty: 3, listing: { price: 500, currency: 'etb', seller_id: 'seller-et', seller_name: 'Ethiopia Seller' } },
  { qty: 1, listing: { price: 700, seller_id: 'seller-et-2', seller_name: 'Other Ethiopia Seller' } },
]);

assert.equal(summary.totalQuantity, 7);
assert.equal(summary.stallCount, 3);
assert.deepEqual(summary.totalsByCurrency, [
  ['ETB', 4700],
  ['KES', 3000],
], 'same-currency lines aggregate, but ETB and KES remain separate');

assert.deepEqual(
  calculateMarketplaceCartSummary([]),
  { totalQuantity: 0, stallCount: 0, totalsByCurrency: [] },
  'empty carts have no totals',
);

assert.throws(
  () => calculateMarketplaceCartSummary([{ qty: 0.5, listing: { price: 100, currency: 'ETB' } }]),
  /safe integer until fractional checkout/,
  'fractional cart quantities remain disabled until the full stock/order contract is ready',
);
assert.throws(
  () => calculateMarketplaceCartSummary([{ qty: 1, listing: { price: 1.25, currency: 'ETB' } }]),
  /integer in minor units/,
  'cart summary rejects non-integer minor-unit prices',
);
assert.throws(
  () => calculateMarketplaceCartSummary([{ qty: 1, listing: { price: Number.MAX_SAFE_INTEGER, currency: 'ETB' } }, { qty: 1, listing: { price: 1, currency: 'ETB' } }]),
  /currency total exceeds/,
  'currency aggregation must not overflow safe integer money',
);

console.log('Marketplace multi-currency cart summary regression: PASS');
