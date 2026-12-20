import assert from 'node:assert/strict';
import {
  parseMarketplaceCartQuantity,
  formatMarketplaceCartEntryQuantity,
  marketplaceCartEntryQuantityUnits,
  marketplaceCartEntryIsFractional,
  marketplaceCartEntryLineTotal,
  marketplaceCartEntryStepperUnits,
  rebaseMarketplaceCartEntry,
} from '../app/src/marketplace/quantity.js';

const kg = {
  listing_id: 'seller_kg',
  seller_id: 'seller',
  item_id: 'coffee',
  title: 'Green coffee',
  price: 1250,
  currency: 'ETB',
  unit: 'kg',
  quantity_precision: 3,
};

const halfKg = parseMarketplaceCartQuantity('0.5', kg);
assert.equal(halfKg.quantity_units, 500);
assert.equal(halfKg.quantity_precision, 3);
assert.equal(halfKg.qty, 0.5);
assert.equal(halfKg.unit, 'kg');
assert.equal(formatMarketplaceCartEntryQuantity(halfKg), '0.5');
assert.equal(marketplaceCartEntryQuantityUnits(halfKg), 500);
assert.equal(marketplaceCartEntryIsFractional(halfKg), true);
assert.equal(marketplaceCartEntryLineTotal(halfKg), 625);
assert.equal(marketplaceCartEntryStepperUnits(kg), 100,
  'fractional listings use a practical 0.1-unit stepper while retaining exact typed precision');

const eighthKg = parseMarketplaceCartQuantity('0.125', kg);
assert.equal(eighthKg.quantity_units, 125);
assert.equal(formatMarketplaceCartEntryQuantity(eighthKg), '0.125');
assert.equal(marketplaceCartEntryLineTotal(eighthKg), 156,
  'line totals use exact half-up minor-unit rounding');

const finerPrecision = rebaseMarketplaceCartEntry(halfKg, { ...kg, quantity_precision: 4 });
assert.equal(finerPrecision.quantity_units, 5000);
assert.equal(finerPrecision.quantity_precision, 4);
assert.equal(formatMarketplaceCartEntryQuantity(finerPrecision), '0.5');

assert.throws(
  () => rebaseMarketplaceCartEntry(eighthKg, { ...kg, quantity_precision: 2 }),
  /exceeds its configured decimal precision/,
  'a cart quantity must not be silently rounded when the seller lowers precision',
);
assert.throws(
  () => rebaseMarketplaceCartEntry(halfKg, { ...kg, unit: 'each' }),
  /quantity unit changed/,
  'a cached cart must not silently reinterpret kilograms as eaches',
);

const whole = parseMarketplaceCartQuantity('2', {
  listing_id: 'seller_each',
  price: 300,
  currency: 'KES',
  unit: 'each',
  quantity_precision: 0,
});
assert.equal(whole.quantity_units, 2);
assert.equal(formatMarketplaceCartEntryQuantity(whole), '2');
assert.equal(marketplaceCartEntryIsFractional(whole), false);
assert.equal(marketplaceCartEntryStepperUnits(whole), 1);

for (const invalid of ['0', '-1', '1.2345', '1e-2', 'NaN']) {
  assert.throws(() => parseMarketplaceCartQuantity(invalid, kg),
    /positive|decimal|precision/i, 'invalid UI quantity must fail closed: ' + invalid);
}
assert.throws(() => parseMarketplaceCartQuantity('0.5', { ...kg, unit: '', quantity_precision: 3 }),
  /positive decimal|precision/i);
assert.throws(() => parseMarketplaceCartQuantity('100000.001', kg),
  /100,000-unit limit/,
  'the client must not create a cart quantity the server will reject for the per-line ceiling');

console.log('Marketplace fractional cart UI regression: PASS');
