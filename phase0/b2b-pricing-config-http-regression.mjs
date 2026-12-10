import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer as createNetServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { once } from 'node:events';

const dataDir = await mkdtemp(path.join(tmpdir(), 'sellify-pricing-config-http-'));
const port = await new Promise((resolve, reject) => {
  const probe = createNetServer();
  probe.once('error', reject);
  probe.listen(0, '127.0.0.1', () => {
    const value = probe.address().port;
    probe.close(error => error ? reject(error) : resolve(value));
  });
});
process.env.SELLIFY_DATA_DIR = dataDir;
process.env.SELLIFY_DB_PATH = path.join(dataDir, 'test.sqlite');
process.env.SELLIFY_BACKUP_DIR = path.join(dataDir, 'backups');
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

async function request(url, options = {}) {
  const response = await fetch('http://127.0.0.1:' + port + url, options);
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
  const owner = await store.getOrCreateUserByTelegram('pricing-config-http-owner-' + suffix, 'Pricing Config HTTP Owner');
  const tenant = await store.createTenantForUser({
    userId: owner.id, sellerName: 'Pricing Config HTTP Tenant ' + suffix,
    businessType: 'retail', country: 'ET', currency: 'ETB', timezone: 'Africa/Addis_Ababa',
  });
  const pricingProductId = 'pricing-http-coffee-' + suffix;
  store.getDatabaseForTests().prepare(`INSERT INTO catalog_products
    (chat_id, product_id, product_json, price_minor, stock, marketplace_listed, updated_at, stock_revision, currency)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    tenant.chatId, pricingProductId,
    JSON.stringify({ id: pricingProductId, name: 'Coffee', unit: 'kg', quantity_precision: 3 }),
    100, 100, 0, new Date().toISOString(), 0, 'ETB'
  );
  const businessCustomer = await store.upsertCustomer(tenant.chatId, {
    id: 'pricing-preview-business-' + suffix, customerType: 'business', name: 'Pricing Preview Business ' + suffix,
  });
  const staff = await store.getOrCreateUserByTelegram('pricing-config-http-staff-' + suffix, 'Pricing Config HTTP Staff');
  await store.ensureMembership(staff.id, tenant.chatId, 'staff');
  const cashier = await store.getOrCreateUserByTelegram('pricing-config-http-cashier-' + suffix, 'Pricing Config HTTP Cashier');
  await store.ensureMembership(cashier.id, tenant.chatId, 'cashier');
  const otherOwner = await store.getOrCreateUserByTelegram('pricing-config-http-other-' + suffix, 'Pricing Config HTTP Other');
  const otherTenant = await store.createTenantForUser({
    userId: otherOwner.id, sellerName: 'Pricing Config HTTP Other Tenant ' + suffix,
    businessType: 'retail', country: 'ET', currency: 'ETB', timezone: 'Africa/Addis_Ababa',
  });
  const ownerSession = await store.createSession({
    userId: owner.id, chatId: tenant.chatId, deviceName: 'Pricing config owner',
  });
  const staffSession = await store.createSession({
    userId: staff.id, chatId: tenant.chatId, deviceName: 'Pricing config staff',
  });
  const cashierSession = await store.createSession({
    userId: cashier.id, chatId: tenant.chatId, deviceName: 'Pricing preview cashier',
  });
  const otherSession = await store.createSession({
    userId: otherOwner.id, chatId: otherTenant.chatId, deviceName: 'Pricing config other owner',
  });

  const endpoint = '/tenants/' + encodeURIComponent(tenant.chatId) + '/b2b/pricing-config';
  const otherEndpoint = '/tenants/' + encodeURIComponent(otherTenant.chatId) + '/b2b/pricing-config';
  const auth = token => ({ Authorization: 'Bearer ' + token });
  const jsonAuth = token => ({ ...auth(token), 'Content-Type': 'application/json' });

  const unauthenticated = await request(endpoint);
  assert.equal(unauthenticated.response.status, 401);

  const initial = await request(endpoint, { headers: auth(ownerSession.token) });
  assert.equal(initial.response.status, 200);
  assert.equal(initial.json.pricingConfiguration.rowVersion, 0);

  const forbiddenWrite = await request(endpoint, {
    method: 'PUT',
    headers: jsonAuth(staffSession.token),
    body: JSON.stringify({
      expectedVersion: 0,
      volumeDiscountsEnabled: false,
      pricingTiers: [],
      volumeDiscountRules: [],
      customerTierAssignments: [],
    }),
  });
  assert.equal(forbiddenWrite.response.status, 403,
    'staff without B2B pricing management permission cannot change organization pricing');

  const saved = await request(endpoint, {
    method: 'PUT',
    headers: jsonAuth(ownerSession.token),
    body: JSON.stringify({
      expectedVersion: 0,
      volumeDiscountsEnabled: true,
      pricingTiers: [{ id: 'wholesale', name: 'Wholesale', discountPct: 10 }],
      volumeDiscountRules: [
        { id: 'volume-10', productId: pricingProductId, unitCode: 'kg', minQty: 10, discountPct: 5 },
        { id: 'volume-fixed', productId: pricingProductId, unitCode: 'kg', minQty: '100.5',
          ruleType: 'FIXED_UNIT_PRICE', fixedUnitPriceMinor: 85 },
      ],
      customerTierAssignments: [{ customerId: businessCustomer.id, pricingTierId: 'wholesale' }],
    }),
  });
  assert.equal(saved.response.status, 200);
  assert.equal(saved.json.pricingConfiguration.rowVersion, 1);
  assert.equal(saved.json.pricingConfiguration.pricingTiers[0].id, 'wholesale');
  await store.upsertCustomerPricing(tenant.chatId, {
    customerId: businessCustomer.id, productId: pricingProductId, priceMinor: 90, currency: 'ETB',
  }, { userId: owner.id });

  const previewEndpoint = '/tenants/' + encodeURIComponent(tenant.chatId)
    + '/b2b/pricing-preview/' + encodeURIComponent(businessCustomer.id);
  const cashierPreview = await request(previewEndpoint, { headers: auth(cashierSession.token) });
  assert.equal(cashierPreview.response.status, 200,
    'cashier can read only the selected active business customer pricing preview');
  assert.equal(cashierPreview.json.pricingPreview.customerId, businessCustomer.id);
  assert.equal(cashierPreview.json.pricingPreview.rowVersion, 1);
  assert.equal(cashierPreview.json.pricingPreview.customerTier.id, 'wholesale');
  assert.equal(cashierPreview.json.pricingPreview.customerTier.discountPct, 10);
  assert.equal(cashierPreview.json.pricingPreview.volumeDiscountRules.length, 2);
  assert.equal(cashierPreview.json.pricingPreview.customerPricingRules[0].priceMinor, 90);

  const cashierFullConfig = await request(endpoint, { headers: auth(cashierSession.token) });
  assert.equal(cashierFullConfig.response.status, 403,
    'POS cashier cannot read the full organization pricing configuration');
  const staffPreview = await request(previewEndpoint, { headers: auth(staffSession.token) });
  assert.equal(staffPreview.response.status, 403,
    'staff without POS pricing preview permission cannot read B2B prices');

  const inactiveCustomer = await store.upsertCustomer(tenant.chatId, {
    id: 'pricing-preview-inactive-' + suffix, customerType: 'business',
    name: 'Inactive Pricing Preview Customer', status: 'inactive',
  });
  const inactivePreview = await request('/tenants/' + encodeURIComponent(tenant.chatId)
    + '/b2b/pricing-preview/' + encodeURIComponent(inactiveCustomer.id), {
    headers: auth(cashierSession.token),
  });
  assert.equal(inactivePreview.response.status, 409);
  assert.equal(inactivePreview.json.error?.code, 'B2B_CUSTOMER_BINDING_INVALID');

  const crossTenantPreview = await request('/tenants/' + encodeURIComponent(otherTenant.chatId)
    + '/b2b/pricing-preview/' + encodeURIComponent(businessCustomer.id), {
    headers: auth(ownerSession.token),
  });
  assert.equal(crossTenantPreview.response.status, 403,
    'POS pricing preview is isolated to the authenticated tenant');

  const fixedVolumeRule = saved.json.pricingConfiguration.volumeDiscountRules.find(rule => rule.id === 'volume-fixed');
  assert.equal(fixedVolumeRule.ruleType, 'FIXED_UNIT_PRICE');
  assert.equal(fixedVolumeRule.minQty, '100.5');
  assert.equal(fixedVolumeRule.fixedUnitPriceMinor, 85);

  const staleWrite = await request(endpoint, {
    method: 'PUT',
    headers: jsonAuth(ownerSession.token),
    body: JSON.stringify({
      expectedVersion: 0,
      volumeDiscountsEnabled: false,
      pricingTiers: [],
      volumeDiscountRules: [],
      customerTierAssignments: [],
    }),
  });
  assert.equal(staleWrite.response.status, 409);
  assert.equal(staleWrite.json.error?.code, 'PRICING_CONFIG_VERSION_CONFLICT');

  const crossTenant = await request(otherEndpoint, {
    headers: auth(ownerSession.token),
  });
  assert.equal(crossTenant.response.status, 403,
    'a session for one tenant cannot read another tenant pricing configuration');

  const otherRead = await request(otherEndpoint, {
    headers: auth(otherSession.token),
  });
  assert.equal(otherRead.response.status, 200);
  assert.equal(otherRead.json.pricingConfiguration.rowVersion, 0,
    'a second organization starts with its own empty pricing configuration');

  console.log('B2B Pricing Configuration HTTP authorization and tenant isolation regression: PASS');
} finally {
  if (child.exitCode === null) {
    const exited = once(child, 'exit');
    child.kill('SIGTERM');
    await exited;
  }
  await rm(dataDir, { recursive: true, force: true });
}
