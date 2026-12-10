import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer as createNetServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { once } from 'node:events';

const dataDir = await mkdtemp(path.join(tmpdir(), 'sellify-pos-pricing-snapshot-'));
process.env.SELLIFY_DATA_DIR = dataDir;
process.env.SELLIFY_DB_PATH = path.join(dataDir, 'test.sqlite');
process.env.SELLIFY_BACKUP_DIR = path.join(dataDir, 'backups');
const port = await new Promise((resolve, reject) => {
  const probe = createNetServer();
  probe.once('error', reject);
  probe.listen(0, '127.0.0.1', () => {
    const value = probe.address().port;
    probe.close(error => error ? reject(error) : resolve(value));
  });
});
const env = {
  ...process.env,
  PORT: String(port),
  NODE_ENV: 'test',
  SELLIFY_DATA_DIR: dataDir,
  SELLIFY_DB_PATH: path.join(dataDir, 'test.sqlite'),
  SELLIFY_BACKUP_DIR: path.join(dataDir, 'backups'),
};
const child = spawn(process.execPath, [path.resolve('backend/server.js')], {
  cwd: path.resolve('.'),
  env,
  stdio: ['ignore', 'ignore', 'pipe'],
});
let stderr = '';
child.stderr.setEncoding('utf8');
child.stderr.on('data', chunk => { stderr += chunk; });

async function request(url, token = null) {
  const response = await fetch('http://127.0.0.1:' + port + url, {
    headers: token ? { Authorization: 'Bearer ' + token } : {},
  });
  const json = await response.json().catch(() => ({}));
  return { response, json };
}

try {
  let ready = false;
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try {
      if ((await fetch('http://127.0.0.1:' + port + '/health')).ok) {
        ready = true;
        break;
      }
    } catch {}
    if (child.exitCode !== null) throw new Error('backend exited: ' + child.exitCode + ' ' + stderr);
    await sleep(50);
  }
  assert.equal(ready, true, 'backend did not become ready: ' + stderr);

  const store = await import('../backend/lib/store-sqlite.js');
  const suffix = String(Date.now());
  const owner = await store.getOrCreateUserByTelegram('pos-pricing-owner-' + suffix, 'POS Pricing Owner');
  const tenant = await store.createTenantForUser({
    userId: owner.id, sellerName: 'POS Pricing Tenant ' + suffix,
    businessType: 'retail', country: 'ET', currency: 'ETB', timezone: 'Africa/Addis_Ababa',
  });
  const tenantRecord = await store.getTenant(tenant.chatId);
  const db = store.getDatabaseForTests();
  const productA = 'pos-pricing-coffee-' + suffix;
  const productB = 'pos-pricing-oil-' + suffix;
  for (const [id, name, unit, precision, price] of [
    [productA, 'Coffee', 'kg', 3, 100],
    [productB, 'Oil', 'liter', 2, 200],
  ]) {
    db.prepare(`INSERT INTO catalog_products
      (chat_id, product_id, product_json, price_minor, stock, marketplace_listed, updated_at, stock_revision, currency)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      tenant.chatId, id,
      JSON.stringify({ id, name, unit, quantity_precision: precision }),
      price, 100, 0, new Date().toISOString(), 0, 'ETB',
    );
  }

  const business = await store.upsertCustomer(tenant.chatId, {
    id: 'pos-pricing-business-' + suffix, name: 'POS Pricing Business', customerType: 'business',
  });
  const otherBusiness = await store.upsertCustomer(tenant.chatId, {
    id: 'pos-pricing-other-business-' + suffix, name: 'Other Business', customerType: 'business',
  });
  const retail = await store.upsertCustomer(tenant.chatId, {
    id: 'pos-pricing-retail-' + suffix, name: 'Retail Customer', customerType: 'retail',
  });
  const inactive = await store.upsertCustomer(tenant.chatId, {
    id: 'pos-pricing-inactive-' + suffix, name: 'Inactive Business', customerType: 'business', status: 'inactive',
  });

  const initial = await store.getB2BPricingConfiguration(tenant.chatId);
  await store.upsertB2BPricingConfiguration(tenant.chatId, {
    expectedVersion: initial.rowVersion,
    volumeDiscountsEnabled: true,
    pricingTiers: [{ id: 'pos-wholesale', name: 'Wholesale', discountPct: 10, status: 'active', displayOrder: 0 }],
    volumeDiscountRules: [
      { id: 'pos-coffee-volume', productId: productA, unitCode: 'kg', minQty: '10', quantityPrecision: 3, ruleType: 'PERCENT_DISCOUNT', discountPct: 5, status: 'active', displayOrder: 0 },
      { id: 'pos-oil-volume', productId: productB, unitCode: 'liter', minQty: '20', quantityPrecision: 2, ruleType: 'FIXED_UNIT_PRICE', fixedUnitPriceMinor: 150, status: 'active', displayOrder: 0 },
    ],
    customerTierAssignments: [{ customerId: business.id, pricingTierId: 'pos-wholesale' }],
  }, { userId: owner.id });
  const customRule = await store.upsertCustomerPricing(tenant.chatId, {
    customerId: business.id, productId: productA, priceMinor: 90, currency: 'ETB', reason: 'POS snapshot regression',
  }, { userId: owner.id });
  await store.upsertCustomerPricing(tenant.chatId, {
    customerId: otherBusiness.id, productId: productA, priceMinor: 70, currency: 'ETB',
  }, { userId: owner.id });

  const cashier = await store.getOrCreateUserByTelegram('pos-pricing-cashier-' + suffix, 'POS Pricing Cashier');
  await store.ensureMembership(cashier.id, tenant.chatId, 'cashier');
  const staff = await store.getOrCreateUserByTelegram('pos-pricing-staff-' + suffix, 'POS Pricing Staff');
  await store.ensureMembership(staff.id, tenant.chatId, 'staff');
  const otherOwner = await store.getOrCreateUserByTelegram('pos-pricing-other-owner-' + suffix, 'POS Pricing Other Owner');
  const otherTenant = await store.createTenantForUser({
    userId: otherOwner.id, sellerName: 'POS Pricing Other Tenant ' + suffix,
    businessType: 'retail', country: 'ET', currency: 'ETB', timezone: 'Africa/Addis_Ababa',
  });

  const cashierSession = await store.createSession({ userId: cashier.id, chatId: tenant.chatId, deviceName: 'POS cashier' });
  const staffSession = await store.createSession({ userId: staff.id, chatId: tenant.chatId, deviceName: 'POS staff' });
  const ownerSession = await store.createSession({ userId: owner.id, chatId: tenant.chatId, deviceName: 'POS owner' });
  const otherSession = await store.createSession({ userId: otherOwner.id, chatId: otherTenant.chatId, deviceName: 'Other tenant owner' });
  const route = '/tenants/' + encodeURIComponent(tenant.chatId) + '/b2b/pos-pricing/' + encodeURIComponent(business.id);
  const productQuery = '?product_ids=' + encodeURIComponent(productA + ',' + productB);

  const unauthenticated = await request(route + productQuery);
  assert.equal(unauthenticated.response.status, 401);

  const forbidden = await request(route + productQuery, staffSession.token);
  assert.equal(forbidden.response.status, 403, 'staff without orders:create cannot read POS pricing');

  const response = await request(route + productQuery, cashierSession.token);
  assert.equal(response.response.status, 200);
  const snapshot = response.json.pricingSnapshot;
  assert.equal(snapshot.schemaVersion, 1);
  assert.equal(snapshot.organizationId, tenantRecord.organizationId);
  assert.equal(snapshot.customerId, business.id);
  assert.equal(snapshot.volumeDiscountsEnabled, true);
  assert.equal(snapshot.pricingConfigRowVersion, 1);
  assert.equal(snapshot.customerTier.id, 'pos-wholesale');
  assert.deepEqual(snapshot.customerProductRules.map(rule => rule.id), [customRule.id]);
  assert.deepEqual(snapshot.customerProductRules.map(rule => rule.customerId), [business.id]);
  assert.deepEqual(snapshot.volumeDiscountRules.map(rule => rule.id).sort(), ['pos-coffee-volume', 'pos-oil-volume']);
  assert.ok(snapshot.volumeDiscountRules.every(rule => typeof rule.minQtyUnits === 'string'),
    'exact Product/unit quantity thresholds remain lossless in the JSON snapshot');
  assert.deepEqual(snapshot.products.map(product => product.id), [productA, productB]);
  assert.equal(snapshot.products[0].unitCode, 'kg');
  assert.equal(snapshot.products[0].quantityPrecision, 3);
  assert.equal(snapshot.products[0].catalogPriceMinor, 100);
  assert.equal(snapshot.products[1].unitCode, 'liter');
  assert.equal(snapshot.products[1].quantityPrecision, 2);
  assert.ok(snapshot.fetchedAt);

  const oneProduct = await request(route + '?product_ids=' + encodeURIComponent(productA), ownerSession.token);
  assert.equal(oneProduct.response.status, 200);
  assert.deepEqual(oneProduct.json.pricingSnapshot.products.map(product => product.id), [productA]);
  assert.deepEqual(oneProduct.json.pricingSnapshot.volumeDiscountRules.map(rule => rule.id), ['pos-coffee-volume']);
  assert.equal(oneProduct.json.pricingSnapshot.customerProductRules[0].customerId, business.id);

  const retailRequest = await request(
    '/tenants/' + encodeURIComponent(tenant.chatId) + '/b2b/pos-pricing/' + encodeURIComponent(retail.id) + productQuery,
    cashierSession.token,
  );
  assert.equal(retailRequest.response.status, 409);
  assert.equal(retailRequest.json.error?.code, 'B2B_CUSTOMER_BINDING_INVALID');

  const inactiveRequest = await request(
    '/tenants/' + encodeURIComponent(tenant.chatId) + '/b2b/pos-pricing/' + encodeURIComponent(inactive.id) + productQuery,
    cashierSession.token,
  );
  assert.equal(inactiveRequest.response.status, 409);
  assert.equal(inactiveRequest.json.error?.code, 'B2B_CUSTOMER_BINDING_INVALID');

  const foreignCustomer = await request(
    '/tenants/' + encodeURIComponent(tenant.chatId) + '/b2b/pos-pricing/' + encodeURIComponent('foreign-customer') + productQuery,
    cashierSession.token,
  );
  assert.equal(foreignCustomer.response.status, 404);

  const foreignProduct = await request(route + '?product_ids=' + encodeURIComponent('not-in-this-catalog'), cashierSession.token);
  assert.equal(foreignProduct.response.status, 404);

  const missingProducts = await request(route, cashierSession.token);
  assert.equal(missingProducts.response.status, 400);
  assert.equal(missingProducts.json.error?.code, 'POS_PRICING_PRODUCT_IDS_INVALID');

  const crossTenant = await request(
    '/tenants/' + encodeURIComponent(otherTenant.chatId) + '/b2b/pos-pricing/' + encodeURIComponent(business.id) + productQuery,
    otherSession.token,
  );
  assert.equal(crossTenant.response.status, 404, 'a foreign customer id cannot be resolved in another tenant');

  console.log('B2B POS pricing snapshot authorization, tenant isolation, and scope regression: PASS');
} finally {
  if (child.exitCode === null) {
    const exited = once(child, 'exit');
    child.kill('SIGTERM');
    await exited;
  }
  await rm(dataDir, { recursive: true, force: true });
}
