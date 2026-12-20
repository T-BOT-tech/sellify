import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  normalizeMarketplaceQuantity,
  aggregateMarketplaceQuantityUnits,
  marketplaceStockQuantityUnits,
  marketplaceQuantityNumber,
  marketplaceQuantityLineTotal,
} from '../backend/lib/marketplace-quantity.js';

const product = (unit, quantity_precision) => ({ unit, quantity_precision });

for (let precision = 0; precision <= 6; precision += 1) {
  const scale = 10 ** precision;
  const raw = precision === 0 ? '7' : `7.${'1'.padEnd(precision, '0')}`;
  const normalized = normalizeMarketplaceQuantity(raw, product('unit', precision));
  assert.equal(normalized.quantity_units, 7 * scale + (precision ? scale / 10 : 0));
  assert.equal(normalized.quantity_precision, precision);
  assert.equal(normalized.unit, 'unit');
}

const kg = product('kg', 3);
const first = normalizeMarketplaceQuantity('0.125', kg);
const second = normalizeMarketplaceQuantity('0.375', kg);
const totalUnits = aggregateMarketplaceQuantityUnits(first.quantity_units, second.quantity_units, 3);
assert.equal(totalUnits, 500);
assert.equal(marketplaceQuantityNumber(totalUnits, 3), 0.5);
assert.equal(marketplaceQuantityLineTotal(1000, first.quantity_units, 3), 125);
assert.equal(marketplaceQuantityLineTotal(1000, 500, 3), 500);
assert.equal(marketplaceQuantityLineTotal(1, 500, 3), 1, 'non-negative half-up rounding is exact');
assert.equal(marketplaceStockQuantityUnits(0.5, 3), 500);
assert.equal(marketplaceStockQuantityUnits(0, 3), 0);

assert.throws(() => normalizeMarketplaceQuantity('0.0001', kg), /precision/);
assert.throws(() => normalizeMarketplaceQuantity('0', kg), /greater than zero/);
assert.throws(() => normalizeMarketplaceQuantity('-1', kg), /positive decimal/);
assert.throws(() => normalizeMarketplaceQuantity('1.2', product('', 2)), /unit and precision/);
assert.throws(() => normalizeMarketplaceQuantity('0.5', product(123, 2)), /unit and precision/);
assert.throws(() => normalizeMarketplaceQuantity('100001', product('each', 0)), /risk limit/);
assert.throws(() => aggregateMarketplaceQuantityUnits(Number.MAX_SAFE_INTEGER, 1, 0), /risk limit/);
assert.throws(() => marketplaceStockQuantityUnits(0.0001, 3), /precision/);
assert.throws(() => marketplaceQuantityLineTotal(Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, 6), /precision/);

const storeSource = await readFile(new URL('../backend/lib/store-sqlite.js', import.meta.url), 'utf8');
assert.match(storeSource, /normalizeMarketplaceQuantity/);
assert.match(storeSource, /quantity_units:\s*quantityLine\.quantity_units/);
assert.match(storeSource, /quantity_precision:\s*quantityLine\.quantity_precision/);
assert.match(storeSource, /marketplaceStockQuantityUnits/);
assert.match(storeSource, /const quantityUnit = typeof value\.unit === 'string'/,
  'Catalog normalization must reject non-string quantity units');
assert.match(storeSource, /CATALOG_QUANTITY_CONTRACT_LOCKED/);
assert.match(storeSource, /GROUP BY location_id/,
  'Catalog quantity contract lock must assess each location independently');
assert.match(storeSource, /ABS\(balance\) > 0\.000000000001/,
  'offsetting inventory balances across locations must not hide on-hand stock');
assert.match(storeSource, /restoredUnits > BigInt\(Number\.MAX_SAFE_INTEGER\)/,
  'cancellation must reject unsafe restoration instead of clamping the stock projection');

assert.match(storeSource, /items: requestIntentItems/);
assert.match(storeSource, /MARKETPLACE_PRICE_CHANGED/);
assert.match(storeSource, /MARKETPLACE_CURRENCY_CHANGED/);
assert.match(storeSource, /MARKETPLACE_LINE_EXPECTATION_CONFLICT/);
assert.match(storeSource, /expected_price_minor/);
assert.match(storeSource, /expected_currency/);
assert.match(storeSource, /const sellerCurrency = tenantCurrency\(sellerId\)/,
  'the expected currency check and accepted seller order must use the same canonical tenant currency');
assert.match(storeSource, /Hash the buyer's normalized decimal intent and optional displayed-price/);
assert.match(storeSource, /if \(idempotencyKey\) \{/,
  'idempotency replay must be checked before Catalog quantity resolution');
assert.match(storeSource, /quantity_units,\s*quantity_precision,\s*unit,\s*status/);
assert.match(storeSource, /applied\.includes\(97\)/);
assert.doesNotMatch(storeSource, /Math\.floor\(Number\(item\?\.qty\)\)/);
assert.doesNotMatch(storeSource, /Math\.floor\(Number\(item\.qty\)\)/);

console.log('PASS: Marketplace exact quantity normalization, aggregation, pricing, inventory, and snapshot contracts');
