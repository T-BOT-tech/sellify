import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculateServerPreviewUnitPrice, quantityToUnits } from '../app/src/b2b/server-pricing-preview.js';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const pricing = read('app/src/b2b/pricing.js');
const ui = read('app/src/b2b/ui.js');
const html = read('app/index.html');
const workflow = read('.github/workflows/b2b-volume-pricing-ui.yml');

assert.equal(quantityToUnits('10.25', 2), 1025n);
assert.equal(quantityToUnits('10.250', 2), 1025n);
assert.equal(quantityToUnits('10.251', 2), null);
assert.equal(quantityToUnits('-1', 2), null);
assert.equal(quantityToUnits(9007199254740992, 2), null,
  'unsafe JavaScript numeric quantities are rejected rather than rounded');
assert.equal(quantityToUnits('900719925474099200.25', 2), 90071992547409920025n,
  'string quantities retain exact scaled units beyond Number safe-integer precision');

const coffee = {
  id: 'coffee', price: 100, currency: 'ETB', unit: 'kg', quantity_precision: 2,
};
const baseSnapshot = {
  schemaVersion: 1,
  customerId: 'business-1',
  currency: 'ETB',
  pricingConfigRowVersion: 7,
  volumeDiscountsEnabled: true,
  customerTier: { id: 'wholesale', discountPct: 10 },
  customerProductRules: [],
  volumeDiscountRules: [{
    id: 'coffee-volume', productId: 'coffee', unitCode: 'kg',
    quantityPrecision: 2, minQtyUnits: '1000',
    ruleType: 'PERCENT_DISCOUNT', discountPct: 5, status: 'active',
  }],
  products: [{
    id: 'coffee', name: 'Coffee', catalogPriceMinor: 100,
    currency: 'ETB', unitCode: 'kg', quantityPrecision: 2,
  }],
};

assert.equal(calculateServerPreviewUnitPrice(coffee, 10, baseSnapshot), 86,
  'server preview applies tier then exact Product/unit percentage volume pricing');
assert.equal(calculateServerPreviewUnitPrice({ ...coffee, currency: 'USD' }, 10, baseSnapshot), null,
  'a Catalog currency mismatch disables the server snapshot preview');
assert.equal(calculateServerPreviewUnitPrice({ ...coffee, unit: 'each' }, 10, baseSnapshot), null,
  'a Catalog unit mismatch disables the server snapshot preview');
assert.equal(calculateServerPreviewUnitPrice({ ...coffee, quantity_precision: 3 }, 10, baseSnapshot), null,
  'a Catalog precision mismatch disables the server snapshot preview');
assert.equal(calculateServerPreviewUnitPrice({ ...coffee, price: 101 }, 10, baseSnapshot), null,
  'a changed Catalog price disables the stale server snapshot preview');
assert.equal(calculateServerPreviewUnitPrice(coffee, 9.99, baseSnapshot), 90,
  'volume pricing activates only at the exact canonical quantity threshold');

const fixedSnapshot = {
  ...baseSnapshot,
  products: [{ ...baseSnapshot.products[0], catalogPriceMinor: 15000 }],
  volumeDiscountRules: [{
    id: 'coffee-fixed', productId: 'coffee', unitCode: 'kg',
    quantityPrecision: 2, minQtyUnits: '500',
    ruleType: 'FIXED_UNIT_PRICE', fixedUnitPriceMinor: 9000, status: 'active',
  }],
};
assert.equal(calculateServerPreviewUnitPrice({ ...coffee, price: 15000 }, 5, fixedSnapshot), 9000,
  'fixed Product/unit volume price overrides tier discount');

const customerContractSnapshot = {
  ...fixedSnapshot,
  customerProductRules: [{
    id: 'contract-price', customerId: 'business-1', productId: 'coffee',
    priceMinor: 7000, currency: 'ETB', status: 'active',
  }],
};
assert.equal(calculateServerPreviewUnitPrice({ ...coffee, price: 15000 }, 5, customerContractSnapshot), 7000,
  'customer/Product contract price takes precedence over tier and volume rules');

const wrongUnitSnapshot = {
  ...baseSnapshot,
  volumeDiscountRules: [{
    ...baseSnapshot.volumeDiscountRules[0], unitCode: 'each',
  }],
};
assert.equal(calculateServerPreviewUnitPrice(coffee, 10, wrongUnitSnapshot), 90,
  'a rule for another unit remains inert');

const wrongPrecisionSnapshot = {
  ...baseSnapshot,
  volumeDiscountRules: [{
    ...baseSnapshot.volumeDiscountRules[0], quantityPrecision: 3,
  }],
};
assert.equal(calculateServerPreviewUnitPrice(coffee, 10, wrongPrecisionSnapshot), 90,
  'a rule with another quantity precision remains inert');

const disabledSnapshot = { ...baseSnapshot, volumeDiscountsEnabled: false };
assert.equal(calculateServerPreviewUnitPrice(coffee, 10, disabledSnapshot), 90,
  'disabled server volume pricing is not replaced by local volume discounts');

const wrongCurrencySnapshot = {
  ...baseSnapshot,
  customerProductRules: [{
    id: 'wrong-currency', productId: 'coffee', priceMinor: 1,
    currency: 'USD', status: 'active',
  }],
};
assert.equal(calculateServerPreviewUnitPrice(coffee, 1, wrongCurrencySnapshot), 90,
  'a customer price in another currency is not applied');

assert.equal(calculateServerPreviewUnitPrice(coffee, 1, {
  ...baseSnapshot, products: [],
}), null, 'missing snapshot Product leaves the caller on the explicit legacy fallback');

assert.match(pricing, /\/b2b\/pos-pricing\//);
assert.match(pricing, /product_ids=/);
assert.match(pricing, /pricingConfigRowVersion/);
assert.match(pricing, /cachedCurrency === expectedCurrency/,
  'snapshot coverage must invalidate when Catalog currency changes');
assert.match(pricing, /snapshotNeedsRefresh/,
  'expired snapshots must refresh during POS preview');
assert.match(pricing, /snapshotRefreshCooldown/,
  'Catalog drift must trigger a bounded background snapshot refresh');
assert.match(pricing, /snapshotMatchesProduct/);
assert.match(pricing, /customerProductRules/);
assert.match(pricing, /MAX_PRODUCTS_PER_SNAPSHOT = 100/);
assert.match(pricing, /offlineFallback/);
assert.doesNotMatch(pricing, /\/b2b\/pricing-preview\//,
  'the client must use the current scoped snapshot endpoint, not the superseded preview endpoint');
assert.match(ui, /refreshServerB2BPricingSnapshot/);
assert.match(ui, /b2bPricingSnapshotStatus/);
assert.match(html, /id="b2bPricingSnapshotStatus"/);
assert.match(workflow, /b2b-pos-pricing-client-cache-regression\.mjs/);

console.log('B2B POS server pricing snapshot client cache and calculation regression: PASS');
