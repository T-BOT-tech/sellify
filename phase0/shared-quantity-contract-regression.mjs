import assert from 'node:assert/strict';
import {
  parseQuantityUnits,
  formatQuantityUnits,
  quantityUnitsToNumber,
  multiplyMinorByQuantityUnits,
} from '../backend/lib/quantity.js';
import * as sharedQuantity from '../shared/quantity.js';
import { BROWSER_SHARED_MODULES } from '../app/browser-backend-modules.mjs';

assert.ok(BROWSER_SHARED_MODULES.includes('quantity.js'),
  'the exact quantity contract must be explicitly exposed to browser-safe modules');
assert.equal(parseQuantityUnits, sharedQuantity.parseQuantityUnits,
  'backend and browser must use the same canonical quantity implementation');

assert.equal(parseQuantityUnits('1.25', 2), 125);
assert.equal(parseQuantityUnits('1.000', 2), 100, 'excess trailing zeroes do not change the exact quantity');
assert.equal(parseQuantityUnits('1.0', 0), 1, 'integer quantities may be represented with trailing zeroes');
assert.equal(parseQuantityUnits(0.30000000000000004, 1), 3,
  'harmless browser floating-point representation noise is normalized to the configured step');
assert.equal(formatQuantityUnits(125, 2), '1.25');
assert.equal(formatQuantityUnits(100, 2), '1');
assert.equal(quantityUnitsToNumber(125, 2), 1.25);
assert.equal(multiplyMinorByQuantityUnits(200, 125, 2), 250);
assert.equal(multiplyMinorByQuantityUnits(5, 1, 1), 1, 'half minor unit rounds half-up');
assert.equal(multiplyMinorByQuantityUnits(5, 3, 1), 2, '1.5 minor units rounds half-up');
assert.equal(multiplyMinorByQuantityUnits(4, 1, 1), 0, '0.4 minor units rounds down');

for (const [value, precision] of [
  ['0', 2],
  ['-1', 2],
  ['1.234', 2],
  ['1.001', 2],
  ['1e-2', 2],
  [0.00000000000000001, 6],
  ['1', 7],
]) {
  assert.throws(() => parseQuantityUnits(value, precision), error => error.code === 'QUANTITY_INVALID',
    'invalid quantity/precision pair must be rejected: ' + String(value) + ' / ' + precision);
}
assert.throws(() => multiplyMinorByQuantityUnits(1.5, 1, 2));
assert.throws(() => multiplyMinorByQuantityUnits(Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, 6));

console.log('Shared exact quantity contract regression: PASS');
