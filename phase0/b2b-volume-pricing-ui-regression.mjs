import assert from 'node:assert/strict';
import { calculateServerPreviewUnitPrice } from '../app/src/b2b/server-pricing-preview.js';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const ui = read('app/src/b2b/volume-pricing.js');
const b2bUi = read('app/src/b2b/ui.js');
const html = read('app/index.html');
const store = read('backend/lib/store-sqlite.js');
const evaluator = read('backend/lib/pricing-evaluator.js');
const pricing = read('app/src/b2b/pricing.js');
const constants = read('app/src/constants.js');
const server = read('backend/server.js');
const authorization = read('backend/lib/authorization.js');
const previewMath = read('app/src/b2b/server-pricing-preview.js');

assert.match(ui, /\/catalog\/.*encodeURIComponent\(tenantId\)/);
assert.match(ui, /\/b2b\/pricing-config/);
assert.match(ui, /expectedVersion:\s*serverConfig\.rowVersion/);
assert.match(ui, /volumeDiscountsEnabled:\s*Boolean\(serverConfig\.volumeDiscountsEnabled\)/);
assert.match(ui, /POS and Quote activation remain a separate integration step/);
assert.doesNotMatch(ui, /serverVolumeEnabled/);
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
assert.doesNotMatch(html, /id="serverVolumeEnabled"/);
assert.match(html, /id="serverVolumeSave"/);

assert.match(store, /productId, unitCode: canonicalUnit, minQty, minQtyUnits, quantityPrecision/);
assert.match(store, /ruleType, discountPct/);
assert.match(store, /fixedUnitPriceMinor/);
assert.match(store, /PRICING_CONFIG_VERSION_CONFLICT/);
assert.match(store, /LEGACY_VOLUME_RULES_REQUIRE_REVIEW/);
assert.match(evaluator, /VOLUME_FIXED_UNIT_PRICE/);
assert.match(evaluator, /rule\.productId === productId && rule\.unitCode === unitCode/);

assert.match(server, /handleB2BPricingPreview/);
assert.match(server, /b2b:pricing:preview/);
assert.match(server, /B2B_CUSTOMER_BINDING_INVALID/);
assert.match(authorization, /b2b:pricing:preview/);
assert.match(pricing, /refreshServerB2BPricingPreview/);
assert.match(pricing, /serverPreviewUnitPrice/);
assert.match(pricing, /customerPricingRules/);
assert.match(pricing, /FIXED_UNIT_PRICE/);
assert.match(pricing, /offlineFallback/);
assert.match(pricing, /serverB2BPricingPreviews/);
assert.match(constants, /serverB2BPricingPreviews: 'ledger_server_b2b_pricing_previews'/);
assert.match(b2bUi, /b2bPricingPreviewStatus/);
assert.match(b2bUi, /refreshServerB2BPricingPreview/);
assert.match(html, /id="b2bPricingPreviewStatus"/);

assert.match(pricing, /calculateServerPreviewUnitPrice/);
assert.match(previewMath, /quantityToUnits/);
assert.equal(calculateServerPreviewUnitPrice(
  { id: 'coffee', price: 100, unit: 'kg', quantity_precision: 2, currency: 'ETB' },
  10,
  { customerTier: { discountPct: 10 }, volumeDiscountsEnabled: true, customerPricingRules: [],
    volumeDiscountRules: [{ productId: 'coffee', unitCode: 'kg', quantityPrecision: 2, minQtyUnits: '1000', ruleType: 'PERCENT_DISCOUNT', discountPct: 5, status: 'active' }] },
), 86, 'server preview applies tier then exact Product/unit percentage volume pricing');
assert.equal(calculateServerPreviewUnitPrice(
  { id: 'coffee', price: 15000, unit: 'kg', quantity_precision: 2, currency: 'ETB' },
  5,
  { customerTier: { discountPct: 10 }, volumeDiscountsEnabled: true, customerPricingRules: [],
    volumeDiscountRules: [{ productId: 'coffee', unitCode: 'kg', quantityPrecision: 2, minQtyUnits: '500', ruleType: 'FIXED_UNIT_PRICE', fixedUnitPriceMinor: 9000, status: 'active' }] },
), 9000, 'fixed Product/unit volume price overrides tier preview');
assert.equal(calculateServerPreviewUnitPrice(
  { id: 'coffee', price: 15000, unit: 'kg', quantity_precision: 2, currency: 'ETB' },
  1,
  { customerTier: { discountPct: 10 }, volumeDiscountsEnabled: true,
    customerPricingRules: [{ productId: 'coffee', priceMinor: 7000, currency: 'ETB', status: 'active' }],
    volumeDiscountRules: [{ productId: 'coffee', unitCode: 'kg', quantityPrecision: 2, minQtyUnits: '100', ruleType: 'FIXED_UNIT_PRICE', fixedUnitPriceMinor: 9000, status: 'active' }] },
), 7000, 'customer/Product contract price takes precedence over tier and volume rules');
assert.equal(calculateServerPreviewUnitPrice(
  { id: 'coffee', price: 100, unit: 'kg', quantity_precision: 2, currency: 'ETB' },
  1,
  { customerTier: { discountPct: 10 }, volumeDiscountsEnabled: true, customerPricingRules: [],
    volumeDiscountRules: [{ productId: 'coffee', unitCode: 'each', quantityPrecision: 2, minQtyUnits: '100', ruleType: 'FIXED_UNIT_PRICE', fixedUnitPriceMinor: 1, status: 'active' }] },
), 90, 'non-matching unit rules remain inert');



console.log('B2B Product/unit volume pricing UI regression passed.');
