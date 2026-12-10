import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const ui = read('app/src/b2b/volume-pricing.js');
const b2bUi = read('app/src/b2b/ui.js');
const html = read('app/index.html');
const store = read('backend/lib/store-sqlite.js');
const evaluator = read('backend/lib/pricing-evaluator.js');

assert.match(ui, /\/catalog\/.*encodeURIComponent\(tenantId\)/);
assert.match(ui, /\/b2b\/pricing-config/);
assert.match(ui, /expectedVersion:\s*serverConfig\.rowVersion/);
assert.match(ui, /volumeDiscountsEnabled:\s*Boolean\(document\.getElementById\('serverVolumeEnabled'\)\?\.checked\)/);
assert.match(ui, /verifies B2B POS prices at order sync/);
assert.match(ui, /Offline POS amounts are not silently rewritten/);
assert.match(ui, /renderActivationStatus\(true\)/);
assert.match(ui, /getElementById\('serverVolumeEnabled'\)/);
assert.match(ui, /pricingTiers:\s*serverConfig\.pricingTiers/);
assert.match(ui, /customerTierAssignments:\s*serverConfig\.customerTierAssignments/);
assert.match(ui, /productId:\s*String\(product\.id\)/);
assert.match(ui, /unitCode:\s*String\(product\.unit\)/);
assert.match(ui, /quantityFitsProduct\(threshold, product\)/);
assert.match(ui, /ruleType:\s*type/);
assert.match(ui, /fixedUnitPriceMinor:\s*type === 'FIXED_UNIT_PRICE'/);
assert.match(ui, /legacyServerRuleCount/);
assert.match(ui, /acknowledgeLegacyVolumeRuleRetirement:\s*true/);
assert.match(ui, /Remove all legacy unscoped server rules from the draft/);
assert.match(ui, /b2b:pricing:manage/);
assert.match(ui, /Server configuration version/);
assert.doesNotMatch(ui, /volumeDiscountTiers/);

assert.match(b2bUi, /bindServerVolumePricingUI/);
assert.match(html, /id="serverVolumePricingEditor"/);
assert.match(html, /id="serverVolumeProduct"/);
assert.match(html, /id="serverVolumeThreshold"/);
assert.match(html, /id="serverVolumeType"/);
assert.match(html, /id="serverVolumeLegacyReview"/);
assert.match(html, /id="serverVolumeActivationStatus"/);
assert.match(html, /id="serverVolumeEnabled"/);
assert.match(html, /id="serverVolumeSave"/);

assert.match(store, /productId, unitCode: canonicalUnit, minQty, minQtyUnits, quantityPrecision/);
assert.match(store, /ruleType, discountPct/);
assert.match(store, /fixedUnitPriceMinor/);
assert.match(store, /PRICING_CONFIG_VERSION_CONFLICT/);
assert.match(store, /LEGACY_VOLUME_RULES_REQUIRE_REVIEW/);
assert.match(evaluator, /VOLUME_FIXED_UNIT_PRICE/);
assert.match(evaluator, /rule\.productId === productId && rule\.unitCode === unitCode/);

console.log('B2B Product/unit volume pricing UI regression passed.');
