import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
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

const delivery = {
  listing_id: 'parcel-service',
  item_type: 'service',
  service_profile: 'B2C_DELIVERY',
  price: 2500,
  currency: 'ETB',
  unit: 'shipment',
  quantity_precision: 2,
};
const oneDelivery = parseMarketplaceCartQuantity('1', delivery);
assert.equal(formatMarketplaceCartEntryQuantity(oneDelivery), '1');
assert.equal(marketplaceCartEntryStepperUnits(delivery), 100,
  'delivery service cart control must step by exactly one');
const unitlessDelivery = {
  ...delivery, unit: null, quantity_precision: 0,
};
assert.equal(marketplaceCartEntryStepperUnits(unitlessDelivery), 1);
assert.match(
  (await readFile(new URL('../app/src/marketplace/checkout.js', import.meta.url), 'utf8')),
  /contract\.precision > 0 \|\| Boolean\(contract\.unit\) \|\| contract\.singleUnitOnly/,
  'unitless fixed-delivery services must still use the canonical checkout API',
);
assert.throws(() => parseMarketplaceCartQuantity('0.5', delivery),
  /quantity must be exactly one/,
  'delivery services must not allow fractional quantity');
assert.throws(() => parseMarketplaceCartQuantity('2', delivery),
  /quantity must be exactly one/,
  'delivery services must not allow multiple units');
const formerProduct = parseMarketplaceCartQuantity('2', {
  ...delivery, item_type: 'product', service_profile: null,
});
assert.throws(() => rebaseMarketplaceCartEntry(formerProduct, delivery),
  /quantity must be exactly one/,
  'a listing changed to delivery must not retain a multi-unit stale cart');

for (const invalid of ['0', '-1', '1.2345', '1e-2', 'NaN']) {
  assert.throws(() => parseMarketplaceCartQuantity(invalid, kg),
    /positive|decimal|precision/i, 'invalid UI quantity must fail closed: ' + invalid);
}
assert.throws(() => parseMarketplaceCartQuantity('0.5', { ...kg, unit: '', quantity_precision: 3 }),
  /positive decimal|precision/i);
assert.throws(() => parseMarketplaceCartQuantity('100000.001', kg),
  /100,000-unit limit/,
  'the client must not create a cart quantity the server will reject for the per-line ceiling');

const [checkoutSource, listingsSource, windowBridgeSource, cartSource] = await Promise.all([
  readFile(new URL('../app/src/marketplace/checkout.js', import.meta.url), 'utf8'),
  readFile(new URL('../app/src/marketplace/listings.js', import.meta.url), 'utf8'),
  readFile(new URL('../app/src/window-bridge.js', import.meta.url), 'utf8'),
  readFile(new URL('../app/src/marketplace/cart.js', import.meta.url), 'utf8'),
]);
assert.match(checkoutSource, /qty: formatMarketplaceCartEntryQuantity\(entry\)/,
  'checkout must persist canonical decimal text rather than floating-point quantity values');
assert.match(checkoutSource, /!requiresCanonicalQuantityApi/,
  'unit-aware and fractional carts must bypass the legacy Telegram handoff');
assert.match(checkoutSource, /contract\.precision > 0 \|\| Boolean\(contract\.unit\) \|\| contract\.singleUnitOnly/,
  'unit-aware quantities and fixed-unit delivery services must use the canonical API');
assert.match(checkoutSource, /writePendingMarketplaceIntent\(intent\)/,
  'fractional API checkout must retain the existing durable idempotent intent queue');
assert.match(checkoutSource, /errorBody\?\.error\?\.message/,
  'API price/currency precondition errors must preserve their actionable server message');
assert.match(checkoutSource, /MARKETPLACE_PRICE_CHANGED/);
assert.match(checkoutSource, /MARKETPLACE_CURRENCY_CHANGED/);
assert.match(checkoutSource, /Refresh the listing and review the updated total/,
  'stale commercial snapshots must prompt buyer review rather than silent repricing');
assert.match(checkoutSource, /Saved checkout was rejected/,
  'offline pending-intent recovery must surface definitive stale-price rejection instead of silently logging it');
assert.match(checkoutSource, /String\(item\.qty\) === formatMarketplaceCartEntryQuantity\(entry\)/,
  'pending checkout recovery must compare exact canonical quantity text');
assert.match(checkoutSource, /String\(item\.seller_id \|\| ''\) === String\(listing\.seller_id \|\| ''\)/,
  'pending checkout recovery must not clear a different seller cart selection');
assert.match(checkoutSource, /Number\(item\.price\) === Number\(listing\.price\)/,
  'pending checkout recovery must not clear a cart whose commercial price snapshot changed');
assert.match(checkoutSource, /requestedCurrency === currentCurrency/,
  'pending checkout recovery must not clear a cart whose currency snapshot changed');
assert.doesNotMatch(checkoutSource, /item\.qty\s*\*\s*item\.price|e\.qty\s*\*\s*e\.listing\.price/,
  'Marketplace checkout must not calculate money with floating-point quantity multiplication');
assert.match(listingsSource, /type="number"[\s\S]*?step="\$\{step\}"[\s\S]*?updateMarketCartQuantity\(this\.dataset\.listingId, this\.value\)/,
  'listing cards must expose unit-aware decimal quantity input');
assert.match(listingsSource, /rebaseMarketplaceCartEntry\(entry, currentListing\)/,
  'listing refresh must update compatible cart price snapshots without changing quantity semantics');
assert.match(listingsSource, /const unitChanged = Boolean\(inCart\)/,
  'unit drift must be visible before checkout');
assert.match(listingsSource, /const precisionChanged = Boolean\(inCart\)/,
  'precision drift must be visible before checkout');
assert.match(listingsSource, /quantityContract\.singleUnitOnly/,
  'B2C/P2P delivery services must render a fixed one-unit buyer selection');
assert.match(listingsSource, /deliveryRuleChanged/,
  'delivery rule changes must be visible before checkout');
assert.match(cartSource, /existing && currentContract\.singleUnitOnly && change < 0/,
  'a stale multi-unit cart must remain removable if a listing becomes single-unit delivery');
assert.match(windowBridgeSource, /updateMarketCartQuantity/,
  'the decimal input handler must be exposed to the PWA inline event bridge');

console.log('Marketplace fractional cart UI regression: PASS');
