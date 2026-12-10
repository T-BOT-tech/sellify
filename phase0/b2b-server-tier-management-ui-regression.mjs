import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const ui = read('app/src/b2b/server-tier-management.js');
const html = read('app/index.html');
const storeRegression = read('phase0/b2b-pricing-config-regression.mjs');
const httpRegression = read('phase0/b2b-pricing-config-http-regression.mjs');

assert.match(ui, /b2b:pricing:manage/);
assert.match(ui, /\/b2b\/pricing-config/);
assert.match(ui, /\/customers\?status=active&limit=200/);
assert.match(ui, /customerType\s*\|\|\s*customer\?\.customer_type/);
assert.match(ui, /expectedVersion:\s*serverConfig\.rowVersion/);
assert.match(ui, /volumeDiscountRules:\s*Array\.isArray\(serverConfig\.volumeDiscountRules\)/);
assert.match(ui, /volumeDiscountsEnabled:\s*Boolean\(serverConfig\.volumeDiscountsEnabled\)/);
assert.match(ui, /customerTierAssignments:/);
assert.match(ui, /customerId:\s*String\(item\.customerId\)/);
assert.match(ui, /pricingTierId:\s*String\(item\.pricingTierId\)/);
assert.match(ui, /PRICING_CONFIG_VERSION_CONFLICT/);
assert.match(ui, /Reload and reconcile the latest configuration/);
assert.match(ui, /Reassign or remove every Customer assignment before removing this tier/);
assert.match(ui, /draftAssignments\.findIndex/);
assert.match(ui, /Existing assignments are preserved/);
assert.match(ui, /legacyRules\.length/);
assert.match(ui, /No existing rules will be retired here/);
assert.match(ui, /status: String\(tier\.status \|\| 'active'\)/);
assert.match(ui, /not in active Customer list/);
assert.match(ui, /No overwrite was made/);
assert.match(ui, /Server pricing changed since it was loaded/);

for (const id of [
  'serverPricingTierManager',
  'serverPricingTierName',
  'serverPricingTierDiscount',
  'serverPricingTierAdd',
  'serverPricingTiers',
  'serverPricingAssignmentCustomer',
  'serverPricingAssignmentTier',
  'serverPricingAssign',
  'serverPricingAssignments',
  'serverPricingConfigVersion',
  'serverPricingSave',
  'serverPricingReload',
]) assert.match(html, new RegExp('id="' + id + '"'));

assert.match(html, /src="src\/b2b\/server-tier-management\.js"/);
assert.match(storeRegression, /customerTierAssignments:/);
assert.match(storeRegression, /CUSTOMER_PRICING_TIER_ASSIGNMENT_INVALID/);
assert.match(storeRegression, /PRICING_CONFIG_VERSION_CONFLICT/);
assert.match(httpRegression, /b2b\/pricing-config/);
assert.match(httpRegression, /forbiddenWrite\.response\.status, 403/);
assert.match(httpRegression, /staleWrite\.response\.status, 409/);
assert.match(httpRegression, /crossTenant\.response\.status, 403/);

console.log('B2B server pricing tier and canonical Customer assignment UI regression passed.');
