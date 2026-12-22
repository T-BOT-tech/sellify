import './marketplace-buyer-session-cross-tab-regression.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer as createNetServer } from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const tempDir = await mkdtemp(path.join(os.tmpdir(), 'sellify-marketplace-buyer-principal-'));
process.env.SELLIFY_DATA_DIR = tempDir;
process.env.SELLIFY_DB_PATH = path.join(tempDir, 'sellify.sqlite');

let child;
let output = '';

async function freePort() {
  const server = createNetServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return port;
}

async function waitForHealth(baseUrl) {
  let lastError;
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (child?.exitCode !== null && child?.exitCode !== undefined) {
      throw new Error('Backend exited before health check: ' + output);
    }
    try {
      const response = await fetch(baseUrl + '/health');
      if (response.ok) return;
      lastError = new Error('health returned ' + response.status);
    } catch (error) { lastError = error; }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Backend did not become healthy: ' + lastError?.message + '\n' + output);
}

try {
  const store = await import('../backend/lib/store-sqlite.js');
  const suffix = Date.now().toString(36);
  const owner = await store.getOrCreateUserByTelegram('buyer-principal-owner-' + suffix, 'Buyer Principal Seller');
  const tenant = await store.createTenantForUser({
    userId: owner.id,
    sellerName: 'Buyer Principal Test Seller',
    businessType: 'retail',
    country: 'ET',
    currency: 'ETB',
    timezone: 'Africa/Addis_Ababa',
  });
  const sellerSession = await store.createSession({
    userId: owner.id,
    chatId: tenant.chatId,
    deviceName: 'Marketplace buyer principal regression seller session',
  });
  const locations = await store.listOrganizationLocations(tenant.chatId);
  let locationId = locations?.find(item => item.code === 'DEFAULT')?.id;
  if (!locationId) {
    const location = await store.createOrganizationLocation(tenant.chatId, {
      code: 'DEFAULT', name: 'Default Inventory Location', type: 'STORE',
    });
    locationId = location.id;
  }

  const port = await freePort();
  const baseUrl = 'http://127.0.0.1:' + port;
  child = spawn(process.execPath, ['backend/server.js'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: 'test',
      RATE_LIMIT_MAX_WRITES: '500',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', chunk => { output += chunk.toString(); });
  child.stderr.on('data', chunk => { output += chunk.toString(); });
  await waitForHealth(baseUrl);

  const sellerHeaders = {
    Authorization: 'Bearer ' + sellerSession.token,
    'Content-Type': 'application/json',
  };
  const catalogWrite = await fetch(baseUrl + '/catalog/' + encodeURIComponent(tenant.chatId), {
    method: 'POST',
    headers: sellerHeaders,
    body: JSON.stringify({
      products: [{
        id: 'buyer-principal-item',
        name: 'Buyer Principal Test Item',
        price: 2500,
        currency: 'ETB',
        stock: null,
        item_type: 'product',
        marketplace_listed: true,
      }],
    }),
  });
  assert.equal(catalogWrite.status, 200, 'seller must publish a canonical catalog item');
  await store.appendInventoryMovement(tenant.chatId, {
    productId: 'buyer-principal-item',
    locationId: String(locationId),
    quantity: 5,
    movementType: 'OPENING_BALANCE',
    referenceType: 'marketplace-buyer-principal-regression',
    referenceId: 'opening-' + suffix,
    eventId: 'opening-' + suffix,
    reason: 'Seed buyer principal checkout regression',
  });

  const issueA = await fetch(baseUrl + '/api/marketplace/buyer-session', { method: 'POST' });
  assert.equal(issueA.status, 201, 'public buyer must be able to obtain a guest principal session');
  const sessionA = await issueA.json();
  assert.ok(sessionA.buyer?.id, 'session response must identify the buyer principal');
  assert.ok(sessionA.session?.token, 'session response must return the opaque session token');
  assert.equal(sessionA.session.type, 'guest');

  const issueB = await fetch(baseUrl + '/api/marketplace/buyer-session', { method: 'POST' });
  assert.equal(issueB.status, 201);
  const sessionB = await issueB.json();
  assert.notEqual(sessionA.buyer.id, sessionB.buyer.id, 'independent guest visitors must receive separate principals');
  assert.notEqual(sessionA.session.token, sessionB.session.token, 'independent guest visitors must receive separate session tokens');

  const buyerHeaders = {
    'Content-Type': 'application/json',
    'X-Marketplace-Buyer-Session': sessionA.session.token,
    'Idempotency-Key': 'buyer-principal-checkout-' + suffix,
  };
  const checkoutPayload = {
    buyer_id: 'forged-client-buyer-id',
    buyer_identity: 'forged-client-buyer-identity',
    customer_name: 'Guest Buyer',
    customer_phone: '',
    items: [{ seller_id: tenant.chatId, item_id: 'buyer-principal-item', qty: 1 }],
  };
  const checkout = await fetch(baseUrl + '/api/marketplace/checkout', {
    method: 'POST',
    headers: buyerHeaders,
    body: JSON.stringify(checkoutPayload),
  });
  assert.equal(checkout.status, 200, 'guest checkout must succeed through canonical Marketplace checkout');
  const checkoutBody = await checkout.json();
  assert.ok(checkoutBody.marketplace_order_id);

  const db = store.getDatabaseForTests();
  const persisted = db.prepare('SELECT buyer_identity, buyer_principal_id FROM marketplace_orders WHERE id = ?')
    .get(checkoutBody.marketplace_order_id);
  assert.equal(persisted.buyer_principal_id, sessionA.buyer.id,
    'server-issued buyer principal, not client-supplied identity, must own the order');
  assert.equal(persisted.buyer_identity, 'marketplace_buyer:' + sessionA.buyer.id,
    'buyer rate-limit and idempotency identity must be derived from the server principal');
  assert.equal(db.prepare('SELECT token_hash FROM marketplace_buyer_sessions WHERE id = (SELECT id FROM marketplace_buyer_sessions WHERE buyer_principal_id = ?)').get(sessionA.buyer.id).token_hash,
    (await import('node:crypto')).createHash('sha256').update(sessionA.session.token).digest('hex'),
    'only the session token hash may be persisted');

  const replayPayload = { ...checkoutPayload, buyer_id: 'different-forged-id', buyer_identity: 'different-forged-identity' };
  const replay = await fetch(baseUrl + '/api/marketplace/checkout', {
    method: 'POST',
    headers: buyerHeaders,
    body: JSON.stringify(replayPayload),
  });
  assert.equal(replay.status, 200, 'same principal and idempotency key must replay safely');
  assert.equal((await replay.json()).marketplace_order_id, checkoutBody.marketplace_order_id,
    'checkout replay must return the original order without creating a duplicate');

  const crossPrincipalReplay = await fetch(baseUrl + '/api/marketplace/checkout', {
    method: 'POST',
    headers: {
      ...buyerHeaders,
      'X-Marketplace-Buyer-Session': sessionB.session.token,
    },
    body: JSON.stringify(checkoutPayload),
  });
  assert.equal(crossPrincipalReplay.status, 409,
    'a different guest principal must not replay or take over another principal\'s idempotency key');

  const legacyCheckout = await fetch(baseUrl + '/api/marketplace/checkout', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': 'buyer-principal-legacy-anonymous-' + suffix,
    },
    body: JSON.stringify({
      buyer_id: 'forged-legacy-client-id',
      buyer_identity: 'forged-legacy-client-identity',
      customer_name: 'Legacy Compatibility Buyer',
      items: [{ seller_id: tenant.chatId, item_id: 'buyer-principal-item', qty: 1 }],
    }),
  });
  assert.equal(legacyCheckout.status, 200, 'legacy clients may temporarily use the anonymous compatibility path');
  const legacyOrderId = (await legacyCheckout.json()).marketplace_order_id;
  const legacyPersisted = db.prepare('SELECT buyer_identity, buyer_principal_id FROM marketplace_orders WHERE id = ?')
    .get(legacyOrderId);
  assert.equal(legacyPersisted.buyer_identity, 'legacy-anonymous',
    'missing buyer sessions must not fall back to client-supplied buyer identifiers');
  assert.equal(legacyPersisted.buyer_principal_id, null,
    'legacy anonymous compatibility orders must not be falsely attached to a guest principal');

  const ownOrders = await fetch(baseUrl + '/api/marketplace/buyer/orders', {
    headers: { 'X-Marketplace-Buyer-Session': sessionA.session.token },
  });
  assert.equal(ownOrders.status, 200, 'buyer can retrieve their own Marketplace activity');
  const ownBody = await ownOrders.json();
  assert.equal(ownBody.orders.length, 1);
  assert.equal(ownBody.orders[0].marketplace_order_id, checkoutBody.marketplace_order_id);

  const otherOrders = await fetch(baseUrl + '/api/marketplace/buyer/orders', {
    headers: { 'X-Marketplace-Buyer-Session': sessionB.session.token },
  });
  assert.equal(otherOrders.status, 200);
  assert.equal((await otherOrders.json()).orders.length, 0,
    'another guest principal must not retrieve this buyer\'s orders');

  const revoke = await fetch(baseUrl + '/api/marketplace/buyer-session/revoke', {
    method: 'POST',
    headers: { 'X-Marketplace-Buyer-Session': sessionA.session.token },
  });
  assert.equal(revoke.status, 200, 'buyer must be able to revoke their own session');
  assert.equal((await revoke.json()).revoked, true);

  const revokedOrders = await fetch(baseUrl + '/api/marketplace/buyer/orders', {
    headers: { 'X-Marketplace-Buyer-Session': sessionA.session.token },
  });
  assert.equal(revokedOrders.status, 401, 'revoked buyer sessions must immediately lose My Activity access');

  const invalidSession = await fetch(baseUrl + '/api/marketplace/buyer/orders', {
    headers: { 'X-Marketplace-Buyer-Session': 'invalid-session-token' },
  });
  assert.equal(invalidSession.status, 401, 'invalid buyer sessions must fail closed');

  const expiring = await fetch(baseUrl + '/api/marketplace/buyer-session', { method: 'POST' });
  assert.equal(expiring.status, 201);
  const expiringBody = await expiring.json();
  db.prepare('UPDATE marketplace_buyer_sessions SET expires_at = ? WHERE buyer_principal_id = ?')
    .run(new Date(Date.now() - 1000).toISOString(), expiringBody.buyer.id);
  const expiredAccess = await fetch(baseUrl + '/api/marketplace/buyer/orders', {
    headers: { 'X-Marketplace-Buyer-Session': expiringBody.session.token },
  });
  assert.equal(expiredAccess.status, 401, 'expired buyer sessions must fail closed');

  console.log('Marketplace channel-neutral buyer principal HTTP regression: PASS');
  console.log('Guest session issuance → server-owned checkout identity → idempotent replay → buyer-scoped My Activity isolation: PASS');
} catch (error) {
  console.error(error);
  if (output) console.error('Backend output:\n' + output);
  process.exitCode = 1;
} finally {
  if (child && child.exitCode === null) {
    child.kill('SIGTERM');
    await Promise.race([
      new Promise(resolve => child.once('exit', resolve)),
      new Promise(resolve => setTimeout(resolve, 3000)),
    ]);
    if (child.exitCode === null) child.kill('SIGKILL');
  }
  await rm(tempDir, { recursive: true, force: true });
}
