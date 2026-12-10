import assert from 'node:assert/strict';
import { evaluatePrice } from '../backend/lib/pricing-evaluator.js';

const base = evaluatePrice({
  profile: 'QUOTE',
  catalogPriceMinor: 12500,
  currency: 'ETB',
  quantity: 3,
  evaluatedAt: '2026-12-09T12:00:00.000Z',
});
assert.equal(base.status, 'EVALUATED');
assert.equal(base.source, 'CATALOG_BASE');
assert.equal(base.unitPriceMinor, 12500);
assert.equal(base.lineTotalMinor, 37500);
assert.equal(base.appliedRules.length, 0);

const fixed = evaluatePrice({
  profile: 'QUOTE',
  catalogPriceMinor: 12500,
  currency: 'ETB',
  quantity: 3,
  evaluatedAt: '2026-12-09T12:00:00.000Z',
  customerPriceRule: {
    id: 'contract-cement',
    status: 'active',
    priceMinor: 11000,
    currency: 'ETB',
    effectiveFrom: '2026-12-09T12:00:00.000Z',
    effectiveTo: '2026-12-09T12:00:00.000Z',
  },
});
assert.equal(fixed.source, 'CUSTOMER_PRODUCT_FIXED');
assert.equal(fixed.unitPriceMinor, 11000);
assert.equal(fixed.lineTotalMinor, 33000);
assert.equal(fixed.appliedRules[0].id, 'contract-cement');

const quoteTierVolume = evaluatePrice({
  profile: 'QUOTE', catalogPriceMinor: 12500, currency: 'ETB', quantity: 10,
  productId: 'coffee', unitCode: 'kg', evaluatedAt: '2026-12-09T12:00:00.000Z',
  customerTier: { id: 'tier-a', name: 'Wholesale A', discountPct: 10 },
  volumeDiscountsEnabled: true,
  volumeDiscountRules: [{ id: 'quote-vol-10', productId: 'coffee', unitCode: 'kg', minQty: 10, discountPct: 5 }],
});
assert.equal(quoteTierVolume.source, 'B2B_TIER_AND_VOLUME');
assert.equal(quoteTierVolume.unitPriceMinor, 10688);
assert.deepEqual(quoteTierVolume.appliedRules.map(rule => rule.type), ['B2B_TIER', 'VOLUME_DISCOUNT']);

const pos = evaluatePrice({
  profile: 'POS',
  catalogPriceMinor: 12500,
  currency: 'ETB',
  quantity: 10,
  productId: 'coffee',
  unitCode: 'kg',
  evaluatedAt: '2026-12-09T12:00:00.000Z',
  customerTier: { id: 'tier-a', name: 'Wholesale A', discountPct: 10 },
  volumeDiscountsEnabled: true,
  volumeDiscountRules: [
    { id: 'vol-5', productId: 'coffee', unitCode: 'kg', minQty: 5, discountPct: 2 },
    { id: 'vol-10', productId: 'coffee', unitCode: 'kg', minQty: 10, discountPct: 5 },
    { id: 'vol-50', productId: 'coffee', unitCode: 'kg', minQty: 50, discountPct: 8 },
  ],
});
assert.equal(pos.source, 'B2B_TIER_AND_VOLUME');
assert.equal(pos.unitPriceMinor, 10688,
  'POS preserves tier-then-volume discount ordering and minor-unit rounding');
assert.equal(pos.lineTotalMinor, 106880);
assert.deepEqual(pos.appliedRules.map(rule => rule.type), ['B2B_TIER', 'VOLUME_DISCOUNT']);
assert.equal(pos.appliedRules[1].id, 'vol-10',
  'the highest eligible quantity break wins');

const mismatchedUnit = evaluatePrice({
  profile: 'POS', catalogPriceMinor: 12500, currency: 'ETB', quantity: 10,
  productId: 'coffee', unitCode: 'liter', evaluatedAt: '2026-12-09T12:00:00.000Z',
  volumeDiscountsEnabled: true,
  volumeDiscountRules: [{ id: 'kg-only', productId: 'coffee', unitCode: 'kg', minQty: 10, discountPct: 5 }],
});
assert.equal(mismatchedUnit.source, 'CATALOG_BASE',
  'a volume rule for kilograms must never discount litres');

const legacyUnscoped = evaluatePrice({
  profile: 'POS', catalogPriceMinor: 12500, currency: 'ETB', quantity: 10,
  productId: 'coffee', unitCode: 'kg', evaluatedAt: '2026-12-09T12:00:00.000Z',
  volumeDiscountsEnabled: true,
  volumeDiscountRules: [{ id: 'legacy-global', minQty: 10, discountPct: 5 }],
});
assert.equal(legacyUnscoped.source, 'CATALOG_BASE',
  'legacy unscoped global rules are inert');

const fixedVolumeOverridesTier = evaluatePrice({
  profile: 'POS', catalogPriceMinor: 12500, currency: 'ETB',
  quantity: '1.50', quantityPrecision: 2,
  productId: 'coffee', unitCode: 'kg',
  evaluatedAt: '2026-12-09T12:00:00.000Z',
  customerTier: { id: 'tier-a', discountPct: 10 },
  volumeDiscountsEnabled: true,
  volumeDiscountRules: [{
    id: 'fixed-125', productId: 'coffee', unitCode: 'kg',
    minQty: '1.25', quantityPrecision: 2,
    ruleType: 'FIXED_UNIT_PRICE', fixedUnitPriceMinor: 8500,
  }],
});
assert.equal(fixedVolumeOverridesTier.source, 'VOLUME_FIXED_UNIT_PRICE');
assert.equal(fixedVolumeOverridesTier.unitPriceMinor, 8500,
  'a fixed quantity unit price overrides generic tier discounts rather than stacking accidentally');
assert.equal(fixedVolumeOverridesTier.lineTotalMinor, 12750);
assert.equal(fixedVolumeOverridesTier.appliedRules.length, 1,
  'a fixed volume price supersedes the tier instead of recording it as applied');
assert.equal(fixedVolumeOverridesTier.appliedRules[0].type, 'VOLUME_FIXED_UNIT_PRICE');
assert.equal(fixedVolumeOverridesTier.appliedRules[0].minQty, '1.25');

const precisionMismatchRule = evaluatePrice({
  profile: 'POS', catalogPriceMinor: 12500, currency: 'ETB',
  quantity: '1.50', quantityPrecision: 2,
  productId: 'coffee', unitCode: 'kg',
  volumeDiscountsEnabled: true,
  volumeDiscountRules: [{
    id: 'wrong-precision', productId: 'coffee', unitCode: 'kg',
    minQty: '1.2', quantityPrecision: 1, discountPct: 50,
  }],
});
assert.equal(precisionMismatchRule.source, 'CATALOG_BASE',
  'a rule threshold stored at a different Catalog precision is not evaluated');

const posBelowBreak = evaluatePrice({
  profile: 'POS',
  catalogPriceMinor: 12500,
  currency: 'ETB',
  quantity: 9,
  productId: 'coffee',
  unitCode: 'kg',
  evaluatedAt: '2026-12-09T12:00:00.000Z',
  volumeDiscountsEnabled: true,
  volumeDiscountRules: [
    { id: 'vol-5', productId: 'coffee', unitCode: 'kg', minQty: 5, discountPct: 2 },
    { id: 'vol-10', productId: 'coffee', unitCode: 'kg', minQty: 10, discountPct: 5 },
  ],
});
assert.equal(posBelowBreak.unitPriceMinor, 12250);
assert.equal(posBelowBreak.source, 'VOLUME_DISCOUNT');

const fixedOverridesPosDiscounts = evaluatePrice({
  profile: 'POS',
  catalogPriceMinor: 12500,
  currency: 'ETB',
  quantity: 10,
  productId: 'coffee',
  unitCode: 'kg',
  evaluatedAt: '2026-12-09T12:00:00.000Z',
  customerPriceRule: { id: 'fixed', status: 'active', priceMinor: 10000, currency: 'ETB' },
  customerTier: { id: 'tier-a', discountPct: 10 },
  volumeDiscountsEnabled: true,
  volumeDiscountRules: [{ id: 'vol-10', productId: 'coffee', unitCode: 'kg', minQty: 10, discountPct: 5 }],
});
assert.equal(fixedOverridesPosDiscounts.unitPriceMinor, 10000);
assert.deepEqual(fixedOverridesPosDiscounts.appliedRules.map(rule => rule.type), ['CUSTOMER_PRODUCT_FIXED'],
  'an explicit negotiated customer/product price is not silently discounted again');

const fractional = evaluatePrice({
  profile: 'STANDARD',
  catalogPriceMinor: 10001,
  currency: 'ETB',
  quantity: '1.5',
  quantityPrecision: 1,
  evaluatedAt: '2026-12-09T12:00:00.000Z',
});
assert.equal(fractional.quantity, '1.5');
assert.equal(fractional.lineTotalMinor, 15002,
  'fractional quantities are multiplied using integer units and rounded once to minor units');

const inactive = evaluatePrice({
  profile: 'QUOTE',
  catalogPriceMinor: 12500,
  currency: 'ETB',
  quantity: 1,
  evaluatedAt: '2026-12-09T12:00:00.000Z',
  customerPriceRule: {
    id: 'expired',
    status: 'active',
    priceMinor: 9000,
    currency: 'ETB',
    effectiveTo: '2026-12-08T23:59:59.999Z',
  },
});
assert.equal(inactive.source, 'CATALOG_BASE');
assert.equal(inactive.unitPriceMinor, 12500);

assert.throws(
  () => evaluatePrice({ catalogPriceMinor: 12500, currency: 'ETB', quantity: '1.25', quantityPrecision: 1 }),
  error => error?.code === 'PRICING_QUANTITY_PRECISION_EXCEEDED'
);
assert.throws(
  () => evaluatePrice({ catalogPriceMinor: 12500, currency: 'USD', quantity: 1,
    customerPriceRule: { status: 'active', priceMinor: 10000, currency: 'ETB' } }),
  error => error?.code === 'PRICING_CURRENCY_MISMATCH'
);
assert.throws(
  () => evaluatePrice({ catalogPriceMinor: -1, currency: 'ETB', quantity: 1 }),
  error => error?.code === 'PRICING_CATALOG_PRICE_INVALID'
);
assert.throws(
  () => evaluatePrice({ catalogPriceMinor: 12500, currency: 'ETB', quantity: 1,
    customerTier: { discountPct: 101 }, profile: 'POS' }),
  error => error?.code === 'PRICING_DISCOUNT_INVALID'
);

console.log('Canonical contextual Pricing Evaluator regression: PASS');
