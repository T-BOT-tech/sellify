import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer as createNetServer } from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const tempDir = await mkdtemp(path.join(os.tmpdir(), 'sellify-fulfillment-batch-http-'));
const dbPath = path.join(tempDir, 'sellify.sqlite');
process.env.SELLIFY_DATA_DIR = tempDir;
process.env.SELLIFY_DB_PATH = dbPath;

let child = null;
let childOutput = '';
let storeDb = null;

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
      throw new Error('Backend exited before becoming healthy (exit ' + child.exitCode + ')\n' + childOutput);
    }
    try {
      const response = await fetch(baseUrl + '/health');
      if (response.ok) return;
      lastError = new Error('Health endpoint returned ' + response.status);
    } catch (error) {
      lastError = error;
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Backend did not become healthy: ' + (lastError?.message || 'unknown error') + '\n' + childOutput);
}

try {
  const store = await import('../backend/lib/store-sqlite.js');
  const user = await store.getOrCreateUserByTelegram(
    'fulfillment-batch-http-' + Date.now(), 'Fulfillment Batch HTTP Regression',
  );
  const tenant = await store.createTenantForUser({
    userId: user.id,
    sellerName: 'Fulfillment Batch HTTP Store',
    businessType: 'retail',
    country: 'ET',
    currency: 'ETB',
    timezone: 'Africa/Addis_Ababa',
  });
  const session = await store.createSession({
    userId: user.id,
    chatId: tenant.chatId,
    deviceName: 'Fulfillment batch HTTP regression',
  });
  await store.saveCatalog(tenant.chatId, [{
    id: 'batch-http-product',
    name: 'HTTP Batch Product',
    price: 125,
    stock: 20,
    item_type: 'product',
  }]);
  const sync = await store.saveQueuedOrders(tenant.chatId, [{
    id: 'local-http-batch-order',
    currency: 'ETB',
    fulfillment_type: 'delivery',
    delivery_address: 'Bishoftu',
    items: [{ item_id: 'batch-http-product', name: 'HTTP Batch Product', qty: 4, price: 125 }],
  }]);
  assert.equal(sync[0].status, 'synced');
  const orderId = sync[0].order_id;
  const order = (await store.getOrders(tenant.chatId)).find(item => item.server_order_id === orderId);
  const line = order.items[0];
  assert.ok(line.order_line_id);
  storeDb = store.getDatabaseForTests();

  const port = await freePort();
  const baseUrl = 'http://127.0.0.1:' + port;
  child = spawn(process.execPath, ['backend/server.js'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(port),
      SELLIFY_DATA_DIR: tempDir,
      SELLIFY_DB_PATH: dbPath,
      NODE_ENV: 'test',
      RATE_LIMIT_MAX_WRITES: '100',
      SERVE_STATIC: 'false',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', chunk => { childOutput += chunk.toString(); });
  child.stderr.on('data', chunk => { childOutput += chunk.toString(); });
  await waitForHealth(baseUrl);

  const endpoint = baseUrl + '/tenants/' + encodeURIComponent(tenant.chatId)
    + '/orders/' + encodeURIComponent(orderId) + '/fulfillment/batches';
  const authHeaders = {
    Authorization: 'Bearer ' + session.token,
    'Content-Type': 'application/json',
  };

  const unauthenticatedRead = await fetch(endpoint);
  assert.equal(unauthenticatedRead.status, 401,
    'Fulfillment batch reads must require an authenticated tenant session');

  const emptyRead = await fetch(endpoint, { headers: authHeaders });
  assert.equal(emptyRead.status, 200);
  assert.deepEqual((await emptyRead.json()).batches, []);

  const createBody = {
    allocations: [{ order_line_id: line.order_line_id, quantity: '2' }],
  };
  const created = await fetch(endpoint, {
    method: 'POST',
    headers: { ...authHeaders, 'Idempotency-Key': 'http-create-batch-1' },
    body: JSON.stringify(createBody),
  });
  assert.equal(created.status, 200, 'authorized batch creation should succeed');
  const createdBody = await created.json();
  assert.equal(createdBody.replayed, false);
  assert.equal(createdBody.batch.status, 'OPEN');
  assert.equal(createdBody.batch.lines[0].orderLineId, line.order_line_id);

  const replay = await fetch(endpoint, {
    method: 'POST',
    headers: { ...authHeaders, 'Idempotency-Key': 'http-create-batch-1' },
    body: JSON.stringify(createBody),
  });
  assert.equal(replay.status, 200);
  const replayBody = await replay.json();
  assert.equal(replayBody.replayed, true);
  assert.equal(replayBody.batch.id, createdBody.batch.id,
    'HTTP retry must recover the same durable batch');

  const listed = await fetch(endpoint, { headers: authHeaders });
  assert.equal(listed.status, 200);
  const listedBatches = (await listed.json()).batches;
  assert.equal(listedBatches.length, 1);
  assert.equal(listedBatches[0].id, createdBody.batch.id);

  const cancelUrl = endpoint + '/' + encodeURIComponent(createdBody.batch.id) + '/cancel';
  const cancelled = await fetch(cancelUrl, {
    method: 'POST',
    headers: { ...authHeaders, 'Idempotency-Key': 'http-cancel-batch-1' },
    body: JSON.stringify({ expectedVersion: 1 }),
  });
  assert.equal(cancelled.status, 200);
  const cancelledBody = await cancelled.json();
  assert.equal(cancelledBody.batch.status, 'CANCELLED');
  assert.equal(cancelledBody.batch.version, 2);

  const finalRead = await fetch(endpoint, { headers: authHeaders });
  assert.equal(finalRead.status, 200);
  const finalBatches = (await finalRead.json()).batches;
  assert.equal(finalBatches[0].status, 'CANCELLED');

  console.log('C2.2 authenticated Fulfillment batch HTTP read/create/cancel and durable retry regression: PASS');
} finally {
  if (child && child.exitCode === null) {
    child.kill('SIGTERM');
    await new Promise(resolve => child.once('exit', resolve));
  }
  if (storeDb) storeDb.close();
  await rm(tempDir, { recursive: true, force: true });
}
