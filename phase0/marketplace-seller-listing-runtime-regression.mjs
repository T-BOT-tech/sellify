import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

// Migration 106 is validated here, alongside the runtime slice that owns it.
// Keep the historical GAP-2 source-hash-pinned regression unchanged.
const migrationSource = fs.readFileSync(new URL('../backend/lib/store-sqlite.js', import.meta.url), 'utf8');
const migrationVersions = [...migrationSource.matchAll(/if \\(!applied\\.includes\\((\\d+)\\)\\)/g)].map(match => Number(match[1]));
const migrationPosition = version => migrationSource.indexOf(`if (!applied.includes(${version}))`);
assert.ok(migrationVersions.includes(105), 'channel-neutral buyer principal migration 105 must remain explicit');
assert.ok(migrationVersions.includes(106), 'Marketplace seller participation and Listing migration 106 must remain explicit');
assert.ok(migrationPosition(106) > migrationPosition(105), 'Listing migration 106 must follow buyer principal migration 105');
assert.match(migrationSource, /CREATE TABLE IF NOT EXISTS marketplace_seller_participations/);
assert.match(migrationSource, /CREATE TABLE IF NOT EXISTS marketplace_listings/);
assert.match(migrationSource, /CREATE TABLE IF NOT EXISTS marketplace_listing_commands/);

const dataDir = await mkdtemp(path.join(tmpdir(), 'sellify-marketplace-listing-runtime-'));
const port = 22000 + Math.floor(Math.random() * 1000);
const env = {
  ...process.env,
  PORT: String(port),
  NODE_ENV: 'test',
  SELLIFY_DATA_DIR: dataDir,
  SELLIFY_BACKUP_DIR: path.join(dataDir, 'backups'),
  CORS_ALLOWED_ORIGINS: 'http://localhost:3000',
  RATE_LIMIT_MAX_WRITES: '1000',
  RATE_LIMIT_MAX_READS: '1000',
};
process.env.SELLIFY_DATA_DIR = dataDir;
process.env.SELLIFY_BACKUP_DIR = path.join(dataDir, 'backups');
process.env.NODE_ENV = 'test';

function request(method, url, body, headers = {}) {
  return fetch(`http://127.0.0.1:${port}${url}`, {
    method,
    headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then(async response => {
    const text = await response.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch {}
    return { response, json, text };
  });
}

async function waitForHealth(child) {
  for (let i = 0; i < 100; i += 1) {
    try {
      const result = await request('GET', '/health');
      if (result.response.ok) return;
    } catch {}
    if (child.exitCode !== null) throw new Error(`server exited with ${child.exitCode}`);
    await sleep(50);
  }
  throw new Error('Marketplace Listing backend did not become healthy');
}

const child = spawn(process.execPath, ['backend/server.js'], { cwd: process.cwd(), env, stdio: ['ignore', 'pipe', 'pipe'] });
let output = '';
child.stdout.on('data', chunk => { output += chunk.toString(); });
child.stderr.on('data', chunk => { output += chunk.toString(); });

try {
  await waitForHealth(child);
  const store = await import('../backend/lib/store-sqlite.js');
  const sellerUser = await store.getOrCreateUserByTelegram('marketplace-listing-seller-' + Date.now(), 'Marketplace Listing Seller');
  const seller = await store.createTenantForUser({
    userId: sellerUser.id,
    sellerName: 'Marketplace Listing Seller',
    businessType: 'retail',
    country: 'ET',
    currency: 'ETB',
    timezone: 'Africa/Addis_Ababa',
  });
  const session = await store.createSession({ userId: sellerUser.id, chatId: seller.chatId, deviceName: 'Marketplace Listing Regression' });
  const auth = { Authorization: `Bearer ${session.token}` };
  const secondUser = await store.getOrCreateUserByTelegram('marketplace-listing-other-' + Date.now(), 'Other Seller');
  const other = await store.createTenantForUser({
    userId: secondUser.id,
    sellerName: 'Other Seller',
    businessType: 'retail',
    country: 'ET',
    currency: 'ETB',
    timezone: 'Africa/Addis_Ababa',
  });

  await store.saveCatalog(seller.chatId, [
    { id: 'listing-product', name: 'Coffee Beans', price: 2500, stock: 10, item_type: 'product', marketplace_listed: false },
    { id: 'listing-service', name: 'Drying Service', price: 4000, item_type: 'service', marketplace_listed: false },
  ]);
  await store.saveCatalog(other.chatId, [
    { id: 'foreign-product', name: 'Foreign Product', price: 1000, stock: 2, marketplace_listed: false },
  ]);

  const participationUrl = `/tenants/${encodeURIComponent(seller.chatId)}/marketplace/seller-participation`;
  const requested = await request('POST', participationUrl, {}, auth);
  assert.equal(requested.response.status, 201, requested.text);
  assert.equal(requested.json.participation.status, 'PENDING_REVIEW');
  assert.equal(requested.json.participation.version, 1);

  const participationReplay = await request('POST', participationUrl, {}, auth);
  assert.equal(participationReplay.response.status, 200);
  assert.equal(participationReplay.json.participation.id, requested.json.participation.id);

  const createUrl = `/tenants/${encodeURIComponent(seller.chatId)}/marketplace/listings`;
  const createPayload = { targetType: 'CATALOG_PRODUCT', targetId: 'listing-product' };
  const created = await request('POST', createUrl, createPayload, { ...auth, 'Idempotency-Key': 'listing-create-product-1' });
  assert.equal(created.response.status, 201, created.text);
  assert.equal(created.json.listing.status, 'DRAFT');
  assert.equal(created.json.listing.version, 1);

  const replay = await request('POST', createUrl, createPayload, { ...auth, 'Idempotency-Key': 'listing-create-product-1' });
  assert.equal(replay.response.status, 200);
  assert.equal(replay.json.listing.id, created.json.listing.id);
  assert.equal(replay.json.duplicate, true);

  const conflict = await request('POST', createUrl, { targetType: 'CATALOG_SERVICE', targetId: 'listing-service' }, { ...auth, 'Idempotency-Key': 'listing-create-product-1' });
  assert.equal(conflict.response.status, 409);
  assert.equal(conflict.json?.error?.code, 'MARKETPLACE_LISTING_IDEMPOTENCY_CONFLICT');

  const wrongType = await request('POST', createUrl, { targetType: 'CATALOG_PRODUCT', targetId: 'listing-service' }, { ...auth, 'Idempotency-Key': 'listing-wrong-type' });
  assert.equal(wrongType.response.status, 409);
  assert.equal(wrongType.json?.error?.code, 'MARKETPLACE_LISTING_TARGET_TYPE_MISMATCH');

  const foreign = await request('POST', createUrl, { targetType: 'CATALOG_PRODUCT', targetId: 'foreign-product' }, { ...auth, 'Idempotency-Key': 'listing-foreign-target' });
  assert.equal(foreign.response.status, 404);
  assert.equal(foreign.json?.error?.code, 'MARKETPLACE_LISTING_TARGET_NOT_FOUND');

  const submitUrl = `${createUrl}/${encodeURIComponent(created.json.listing.id)}/submit`;
  const db = store.getDatabaseForTests();
  const catalogRow = db.prepare('SELECT product_json FROM catalog_products WHERE chat_id = ? AND product_id = ?').get(seller.chatId, 'listing-product');
  const originalProduct = JSON.parse(catalogRow.product_json);
  db.prepare('UPDATE catalog_products SET product_json = ? WHERE chat_id = ? AND product_id = ?')
    .run(JSON.stringify({ ...originalProduct, item_type: 'service' }), seller.chatId, 'listing-product');
  const staleTarget = await request('POST', submitUrl, { expectedVersion: 1 }, { ...auth, 'Idempotency-Key': 'listing-submit-stale-target' });
  assert.equal(staleTarget.response.status, 409);
  assert.equal(staleTarget.json?.error?.code, 'MARKETPLACE_LISTING_TARGET_STALE');
  db.prepare('UPDATE catalog_products SET product_json = ? WHERE chat_id = ? AND product_id = ?')
    .run(JSON.stringify(originalProduct), seller.chatId, 'listing-product');

  const submitted = await request('POST', submitUrl, { expectedVersion: 1 }, { ...auth, 'Idempotency-Key': 'listing-submit-1' });
  assert.equal(submitted.response.status, 200, submitted.text);
  assert.equal(submitted.json.listing.status, 'PENDING_REVIEW');
  assert.equal(submitted.json.listing.version, 2);

  const submitReplay = await request('POST', submitUrl, { expectedVersion: 1 }, { ...auth, 'Idempotency-Key': 'listing-submit-1' });
  assert.equal(submitReplay.response.status, 200);
  assert.equal(submitReplay.json.duplicate, true);
  assert.equal(submitReplay.json.listing.version, 2);

  const stale = await request('POST', submitUrl, { expectedVersion: 1 }, { ...auth, 'Idempotency-Key': 'listing-submit-stale' });
  assert.equal(stale.response.status, 409);
  assert.equal(stale.json?.error?.code, 'MARKETPLACE_LISTING_VERSION_CONFLICT');

  const listingList = await request('GET', createUrl, undefined, auth);
  assert.equal(listingList.response.status, 200);
  assert.equal(listingList.json.listings.length, 1);
  assert.equal(listingList.json.listings[0].id, created.json.listing.id);

  const otherSession = await store.createSession({ userId: secondUser.id, chatId: other.chatId, deviceName: 'Other Seller' });
  const otherList = await request('GET', `/tenants/${encodeURIComponent(other.chatId)}/marketplace/listings`, undefined, { Authorization: `Bearer ${otherSession.token}` });
  assert.equal(otherList.response.status, 200);
  assert.equal(otherList.json.listings.length, 0, 'a different seller organization must not see this Listing');

  const product = (await store.getCatalog(seller.chatId)).products.find(item => item.id === 'listing-product');
  assert.equal(product.marketplace_listed, false, 'creating a Listing draft must not silently mutate the legacy Catalog publication flag');

  console.log('Marketplace seller participation and Listing runtime regression: PASS');
} catch (error) {
  console.error(output);
  throw error;
} finally {
  child.kill('SIGTERM');
  await new Promise(resolve => {
    if (child.exitCode !== null) return resolve();
    const timeout = setTimeout(resolve, 1500);
    child.once('exit', () => { clearTimeout(timeout); resolve(); });
  });
  await rm(dataDir, { recursive: true, force: true });
}
