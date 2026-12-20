import assert from 'node:assert/strict';
import { calculateMarketplaceCartSummary } from '../app/src/marketplace/cart-totals.js';

const summary = calculateMarketplaceCartSummary([
  { qty: 2, listing: { price: 1250, currency: 'ETB', seller_id: 'seller-et', seller_name: 'Ethiopia Seller' } },
  { qty: 1, listing: { price: 3000, currency: 'KES', seller_id: 'seller-ke', seller_name: 'Kenya Seller' } },
  { qty: 3, listing: { price: 500, currency: 'etb', seller_id: 'seller-et', seller_name: 'Ethiopia Seller' } },
  { qty: 1, listing: { price: 700, seller_id: 'seller-et-2', seller_name: 'Other Ethiopia Seller' } },
]);

assert.equal(summary.itemCount, 4);
assert.equal(summary.stallCount, 3);
assert.deepEqual(summary.totalsByCurrency, [
  ['ETB', 4700],
  ['KES', 3000],
], 'same-currency lines aggregate, but ETB and KES remain separate');

assert.deepEqual(
  calculateMarketplaceCartSummary([]),
  { itemCount: 0, stallCount: 0, totalsByCurrency: [] },
  'empty carts have no totals',
);

const fractionalSummary = calculateMarketplaceCartSummary([
  {
    listing: { price: 1000, currency: 'ETB', unit: 'kg', quantity_precision: 3, seller_id: 'seller-et' },
    qty: 0.5, quantity_units: 500, quantity_precision: 3, unit: 'kg',
  },
  {
    listing: { price: 1000, currency: 'ETB', unit: 'kg', quantity_precision: 3, seller_id: 'seller-et' },
    qty: 0.125, quantity_units: 125, quantity_precision: 3, unit: 'kg',
  },
  {
    listing: { price: 3000, currency: 'KES', unit: 'kg', quantity_precision: 3, seller_id: 'seller-ke' },
    qty: 0.25, quantity_units: 250, quantity_precision: 3, unit: 'kg',
  },
]);
assert.equal(fractionalSummary.itemCount, 3);
assert.deepEqual(fractionalSummary.totalsByCurrency, [
  ['ETB', 625],
  ['KES', 750],
], 'fractional line totals remain exact and unlike currencies stay separate');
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
