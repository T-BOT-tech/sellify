import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const dataDir = await mkdtemp(path.join(os.tmpdir(), 'sellify-pricing-config-store-'));
process.env.SELLIFY_DATA_DIR = dataDir;
process.env.SELLIFY_DB_PATH = path.join(dataDir, 'test.sqlite');
process.env.SELLIFY_BACKUP_DIR = path.join(dataDir, 'backups');

const store = await import('../backend/lib/store-sqlite.js');
const {
  getDatabaseForTests, getOrCreateUserByTelegram, createTenantForUser,
  upsertCustomer, getB2BPricingConfiguration, upsertB2BPricingConfiguration,
} = store;

const db = getDatabaseForTests();
const suffix = String(Date.now());
const owner = await getOrCreateUserByTelegram('pricing-config-owner-' + suffix, 'Pricing Config Owner');
const tenant = await createTenantForUser({
  userId: owner.id,
  sellerName: 'Pricing Config Tenant ' + suffix,
  businessType: 'retail',
  country: 'ET',
  currency: 'ETB',
  timezone: 'Africa/Addis_Ababa',
});
const tenantRow = db.prepare('SELECT organization_id FROM tenants WHERE chat_id = ?').get(tenant.chatId);
const actor = { userId: owner.id };
const business = await upsertCustomer(tenant.chatId, {
  id: 'pricing-business-' + suffix,
  name: 'Business Customer',
  customerType: 'business',
});
const retail = await upsertCustomer(tenant.chatId, {
  id: 'pricing-retail-' + suffix,
  name: 'Retail Customer',
  customerType: 'retail',
});

const productId = 'pricing-product-' + suffix;
db.prepare(`INSERT INTO catalog_products
  (chat_id, product_id, product_json, price_minor, stock, marketplace_listed, updated_at, stock_revision, currency)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
  tenant.chatId, productId, JSON.stringify({ id: productId, name: 'Coffee', unit: 'kg', quantity_precision: 3 }),
  100, 100, 0, new Date().toISOString(), 0, 'ETB'
);

const empty = await getB2BPricingConfiguration(tenant.chatId);
assert.equal(empty.organizationId, tenantRow.organization_id);
assert.equal(empty.rowVersion, 0);
assert.equal(empty.volumeDiscountsEnabled, false);
assert.deepEqual(empty.pricingTiers, []);
assert.deepEqual(empty.volumeDiscountRules, []);
assert.deepEqual(empty.customerTierAssignments, []);

const saved = await upsertB2BPricingConfiguration(tenant.chatId, {
  expectedVersion: 0,
  volumeDiscountsEnabled: true,
  pricingTiers: [
    { id: 'wholesale-a', name: 'Wholesale A', discountPct: 10, displayOrder: 0 },
    { id: 'wholesale-b', name: 'Wholesale B', discountPct: 20, displayOrder: 1 },
  ],
  volumeDiscountRules: [
    { id: 'volume-10', productId, unitCode: 'kg', minQty: 10, discountPct: 5, displayOrder: 0 },
    { id: 'volume-50', productId, unitCode: 'kg', minQty: 50, discountPct: 8, displayOrder: 1 },
    { id: 'volume-fixed-100', productId, unitCode: 'kg', minQty: '100.5', ruleType: 'FIXED_UNIT_PRICE', fixedUnitPriceMinor: 85, displayOrder: 2 },
  ],
  customerTierAssignments: [
    { customerId: business.id, pricingTierId: 'wholesale-a' },
  ],
}, actor);

assert.equal(saved.rowVersion, 1);
assert.equal(saved.volumeDiscountsEnabled, true);
assert.deepEqual(saved.pricingTiers.map(tier => tier.id), ['wholesale-a', 'wholesale-b']);
assert.deepEqual(saved.volumeDiscountRules.map(rule => rule.id), ['volume-fixed-100', 'volume-50', 'volume-10']);
assert.equal(saved.volumeDiscountRules[0].ruleType, 'FIXED_UNIT_PRICE');
assert.equal(saved.volumeDiscountRules[0].minQty, '100.5');
assert.equal(saved.volumeDiscountRules[0].minQtyUnits, 100500);
assert.equal(saved.volumeDiscountRules[0].quantityPrecision, 3);
assert.equal(saved.volumeDiscountRules[0].fixedUnitPriceMinor, 85);
assert.ok(saved.volumeDiscountRules.every(rule => rule.productId === productId && rule.unitCode === 'kg'));

await assert.rejects(
  () => upsertB2BPricingConfiguration(tenant.chatId, {
    expectedVersion: 1, volumeDiscountsEnabled: true,
    pricingTiers: saved.pricingTiers,
    volumeDiscountRules: [{ id: 'wrong-unit', productId, unitCode: 'liter', minQty: 10, discountPct: 5 }],
    customerTierAssignments: saved.customerTierAssignments,
  }, actor),
  error => error?.code === 'VOLUME_DISCOUNT_UNIT_MISMATCH' && error?.statusCode === 409
);
assert.deepEqual(saved.customerTierAssignments.map(item => [item.customerId, item.pricingTierId]), [
  [business.id, 'wholesale-a'],
]);

await assert.rejects(
  () => upsertB2BPricingConfiguration(tenant.chatId, {
    expectedVersion: 0,
    volumeDiscountsEnabled: true,
    pricingTiers: [],
    volumeDiscountRules: [],
    customerTierAssignments: [],
  }, actor),
  error => error?.code === 'PRICING_CONFIG_VERSION_CONFLICT' && error?.statusCode === 409
);

await assert.rejects(
  () => upsertB2BPricingConfiguration(tenant.chatId, {
    expectedVersion: 1,
    volumeDiscountsEnabled: true,
    pricingTiers: [{ id: 'tier', name: 'Tier', discountPct: 10 }],
    volumeDiscountRules: [],
    customerTierAssignments: [{ customerId: retail.id, pricingTierId: 'tier' }],
  }, actor),
  error => error?.code === 'B2B_CUSTOMER_REQUIRED' && error?.statusCode === 409
);

await assert.rejects(
  () => upsertB2BPricingConfiguration(tenant.chatId, {
    expectedVersion: 1,
    volumeDiscountsEnabled: true,
    pricingTiers: [{ id: 'tier', name: 'Tier', discountPct: 10 }],
    volumeDiscountRules: [],
    customerTierAssignments: [{ customerId: business.id, pricingTierId: 'missing-tier' }],
  }, actor),
  error => error?.code === 'CUSTOMER_PRICING_TIER_ASSIGNMENT_INVALID' && error?.statusCode === 400
);

await assert.rejects(
  () => upsertB2BPricingConfiguration(tenant.chatId, {
    expectedVersion: 1,
    volumeDiscountsEnabled: true,
    pricingTiers: [{ id: 'tier', name: 'Tier', discountPct: 101 }],
    volumeDiscountRules: [],
    customerTierAssignments: [],
  }, actor),
  error => error?.code === 'PRICING_TIER_INVALID' && error?.statusCode === 400
);

const otherOwner = await getOrCreateUserByTelegram('pricing-config-other-' + suffix, 'Other Pricing Owner');
const otherTenant = await createTenantForUser({
  userId: otherOwner.id,
  sellerName: 'Other Pricing Tenant ' + suffix,
  businessType: 'retail',
  country: 'ET',
  currency: 'ETB',
  timezone: 'Africa/Addis_Ababa',
});
const otherBusiness = await upsertCustomer(otherTenant.chatId, {
  id: 'pricing-other-business-' + suffix,
  name: 'Other Tenant Business',
  customerType: 'business',
});
await assert.rejects(
  () => upsertB2BPricingConfiguration(tenant.chatId, {
    expectedVersion: 1,
    volumeDiscountsEnabled: true,
    pricingTiers: [{ id: 'tier', name: 'Tier', discountPct: 10 }],
    volumeDiscountRules: [],
    customerTierAssignments: [{ customerId: otherBusiness.id, pricingTierId: 'tier' }],
  }, actor),
  error => error?.code === 'CUSTOMER_NOT_FOUND' && error?.statusCode === 404
);

db.exec(`
  CREATE TRIGGER fail_pricing_config_audit
  BEFORE INSERT ON audit_events
  WHEN NEW.action = 'b2b.pricing-config.updated'
  BEGIN SELECT RAISE(ABORT, 'injected pricing configuration audit failure'); END;
`);
await assert.rejects(
  () => upsertB2BPricingConfiguration(tenant.chatId, {
    expectedVersion: 1,
    volumeDiscountsEnabled: false,
    pricingTiers: [],
    volumeDiscountRules: [],
    customerTierAssignments: [],
  }, actor),
  /injected pricing configuration audit failure/
);
db.exec('DROP TRIGGER fail_pricing_config_audit');
const afterAuditFailure = await getB2BPricingConfiguration(tenant.chatId);
assert.equal(afterAuditFailure.rowVersion, 1,
  'pricing configuration and its version must roll back when the audit event fails');
assert.equal(afterAuditFailure.pricingTiers.length, 2);
assert.equal(afterAuditFailure.customerTierAssignments.length, 1);

console.log('Canonical B2B Pricing Configuration Regression: PASS');
await rm(dataDir, { recursive: true, force: true });
