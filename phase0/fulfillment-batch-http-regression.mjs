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

  // C2.3 batch-scoped Logistics assignment and Inventory execution over HTTP.
  const executionCreated = await fetch(endpoint, {
    method: 'POST',
    headers: { ...authHeaders, 'Idempotency-Key': 'http-create-batch-execution' },
    body: JSON.stringify({ allocations: [{ order_line_id: line.order_line_id, quantity: '2' }] }),
  });
  assert.equal(executionCreated.status, 200);
  const executionBatch = (await executionCreated.json()).batch;
  assert.ok(executionBatch.locationId, 'authenticated batch creation must capture the session default location');

  const canonicalTenant = await store.getTenant(tenant.chatId);
  const organizationId = String(canonicalTenant.organizationId);
  const packNow = new Date().toISOString();
  storeDb.prepare(`
    INSERT INTO pack_lifecycle (
      id, organization_id, pack_id, pack_version, state, installed_at, activated_at,
      created_by_user_id, updated_by_user_id, created_at, updated_at, version
    ) VALUES (?, ?, 'logistics', '1.0.0', 'ACTIVE', ?, ?, ?, ?, ?, ?, 1)
    ON CONFLICT(organization_id, pack_id) DO UPDATE SET
      state = 'ACTIVE', updated_at = excluded.updated_at, version = pack_lifecycle.version + 1
  `).run('http-c23-logistics-pack-' + organizationId, organizationId,
    packNow, packNow, user.id, user.id, packNow, packNow);
  const courier = await store.getOrCreateUserByTelegram('fulfillment-batch-http-courier-' + Date.now(), 'Fulfillment Batch HTTP Courier');
  const courierMembership = await store.ensureMembership(courier.id, tenant.chatId, 'staff');
  await store.assignMembershipContextualRole({
    actorUserId: user.id,
    chatId: tenant.chatId,
    membershipId: courierMembership.id,
    role: 'logistics_courier',
    scopeType: 'LOCATION',
    scopeId: String(executionBatch.locationId),
  });
  const logisticsOwnerSession = await store.createSession({
    userId: user.id, chatId: tenant.chatId, deviceName: 'Fulfillment batch HTTP Logistics owner',
  });
  const logisticsOwnerHeaders = {
    Authorization: 'Bearer ' + logisticsOwnerSession.token,
    'Content-Type': 'application/json',
  };
  const workspaceBatchCollectionEndpoint = baseUrl + '/tenants/' + encodeURIComponent(tenant.chatId)
    + '/fulfillment-batches?locationId=' + encodeURIComponent(executionBatch.locationId);
  const unassignedWorkspaceResponse = await fetch(workspaceBatchCollectionEndpoint, { headers: logisticsOwnerHeaders });
  assert.equal(unassignedWorkspaceResponse.status, 200, 'tenant Logistics batch collection must be readable by authorized dispatchers');
  const unassignedWorkspaceBatch = (await unassignedWorkspaceResponse.json()).batches
    .find(batch => batch.id === executionBatch.id);
  assert.equal(unassignedWorkspaceBatch.executionStatus, 'UNASSIGNED',
    'collection projection must expose allocated but unassigned delivery batches');
  const courierSession = await store.createSession({
    userId: courier.id, chatId: tenant.chatId, deviceName: 'Fulfillment batch HTTP courier',
  });
  const courierHeaders = {
    Authorization: 'Bearer ' + courierSession.token,
    'Content-Type': 'application/json',
  };
  const assignmentEndpoint = endpoint + '/' + encodeURIComponent(executionBatch.id) + '/delivery-assignment';
  const assigned = await fetch(assignmentEndpoint, {
    method: 'POST',
    headers: logisticsOwnerHeaders,
    body: JSON.stringify({ courierUserId: courier.id }),
  });
  assert.equal(assigned.status, 200, 'batch-specific courier assignment route must create a scoped Logistics assignment');
  const assignedBody = await assigned.json();
  assert.equal(assignedBody.assignment.batch_id, executionBatch.id);
  assert.equal(assignedBody.assignment.status, 'ASSIGNED');
  const assignedWorkspaceResponse = await fetch(workspaceBatchCollectionEndpoint, { headers: logisticsOwnerHeaders });
  assert.equal(assignedWorkspaceResponse.status, 200);
  const assignedWorkspaceBatch = (await assignedWorkspaceResponse.json()).batches
    .find(batch => batch.id === executionBatch.id);
  assert.equal(assignedWorkspaceBatch.executionStatus, 'ASSIGNED');
  assert.equal(assignedWorkspaceBatch.lines[0].itemName, 'HTTP Batch Product',
    'workspace line labels must come from the accepted Order-line snapshot');
  const courierWorkspaceResponse = await fetch(workspaceBatchCollectionEndpoint, { headers: courierHeaders });
  assert.equal(courierWorkspaceResponse.status, 200);
  assert.deepEqual((await courierWorkspaceResponse.json()).batches.map(batch => batch.id), [executionBatch.id],
    'courier collection must be scoped to the current courier assignment');
  const assignedBatchList = await fetch(endpoint, { headers: authHeaders });
  assert.equal(assignedBatchList.status, 200);
  const assignedBatchProjection = (await assignedBatchList.json()).batches
    .find(batch => batch.id === executionBatch.id);
  assert.equal(assignedBatchProjection.logisticsAssignment.status, 'ASSIGNED');

  const scopedAssignmentRead = await fetch(assignmentEndpoint, { headers: courierHeaders });
  assert.equal(scopedAssignmentRead.status, 200);
  assert.equal((await scopedAssignmentRead.json()).assignment.batch_id, executionBatch.id);
  const parentAssignmentRead = await fetch(baseUrl + '/tenants/' + encodeURIComponent(tenant.chatId)
    + '/orders/' + encodeURIComponent(orderId) + '/delivery-assignment', { headers: courierHeaders });
  assert.equal(parentAssignmentRead.status, 200);
  assert.equal((await parentAssignmentRead.json()).assignment, null,
    'legacy parent assignment read must not leak a batch-scoped courier');

  const accepted = await fetch(assignmentEndpoint, {
    method: 'PATCH',
    headers: { ...courierHeaders, 'Idempotency-Key': 'http-c23-accept' },
    body: JSON.stringify({ action: 'ACCEPTED', expectedVersion: 1 }),
  });
  assert.equal(accepted.status, 200);
  assert.equal((await accepted.json()).assignment.status, 'ACCEPTED');
  const outbound = await fetch(assignmentEndpoint, {
    method: 'PATCH',
    headers: { ...courierHeaders, 'Idempotency-Key': 'http-c23-outbound' },
    body: JSON.stringify({ action: 'OUT_FOR_DELIVERY', expectedVersion: 2 }),
  });
  assert.equal(outbound.status, 200);
  assert.equal((await outbound.json()).assignment.status, 'OUT_FOR_DELIVERY');
  const delivered = await fetch(assignmentEndpoint, {
    method: 'PATCH',
    headers: { ...courierHeaders, 'Idempotency-Key': 'http-c23-delivered' },
    body: JSON.stringify({
      action: 'DELIVERED',
      expectedVersion: 3,
      proof: { type: 'photo', reference: 'test-proof://http-c23-batch-delivery' },
    }),
  });
  assert.equal(delivered.status, 200);
  assert.equal((await delivered.json()).assignment.status, 'DELIVERED');
  const terminalRead = await fetch(assignmentEndpoint, { headers: courierHeaders });
  assert.equal(terminalRead.status, 200);
  assert.equal((await terminalRead.json()).assignment.status, 'DELIVERED',
    'batch assignment GET must retain terminal Logistics state');
  const deliveredBatchList = await fetch(endpoint, { headers: authHeaders });
  assert.equal(deliveredBatchList.status, 200);
  const deliveredBatchProjection = (await deliveredBatchList.json()).batches
    .find(batch => batch.id === executionBatch.id);
  assert.equal(deliveredBatchProjection.status, 'OPEN');
  assert.equal(deliveredBatchProjection.logisticsAssignment.status, 'DELIVERED',
    'batch list projects terminal Logistics state without duplicating batch lifecycle');
  assert.equal(deliveredBatchProjection.lines[0].inventoryMovements.length, 1,
    'batch list must attach canonical Inventory ledger evidence to its exact batch line');
  assert.equal(deliveredBatchProjection.lines[0].inventoryMovements[0].eventId,
    'fulfillment-batch-sale:' + executionBatch.id + ':' + deliveredBatchProjection.lines[0].id);
  assert.equal(deliveredBatchProjection.lines[0].inventoryMovements[0].quantity, -2);
  assert.equal(deliveredBatchProjection.lines[0].inventoryMovements[0].metadata.logisticsAssignmentId,
    assignedBody.assignment.id);

  const workspaceCollectionEndpoint = baseUrl + '/tenants/' + encodeURIComponent(tenant.chatId)
    + '/fulfillment-batches';
  const unauthenticatedWorkspaceRead = await fetch(workspaceCollectionEndpoint);
  assert.equal(unauthenticatedWorkspaceRead.status, 401,
    'tenant batch workspace collection must require an authenticated tenant session');
  const workspaceCollectionRead = await fetch(workspaceCollectionEndpoint, { headers: authHeaders });
  assert.equal(workspaceCollectionRead.status, 200);
  const workspaceBatches = (await workspaceCollectionRead.json()).batches;
  const workspaceDeliveredBatch = workspaceBatches.find(batch => batch.id === executionBatch.id);
  assert.ok(workspaceDeliveredBatch, 'workspace collection must include the delivered batch');
  assert.equal(workspaceDeliveredBatch.lines[0].inventoryMovements.length, 1,
    'workspace collection must carry the same canonical Inventory evidence as per-Order reads');
  const batchSale = storeDb.prepare(`
    SELECT COUNT(*) AS count, SUM(quantity) AS quantity
    FROM inventory_movements
    WHERE reference_type = 'fulfillment_batch' AND reference_id = ?
  `).get(executionBatch.id);
  assert.equal(batchSale.count, 1);
  assert.equal(Number(batchSale.quantity), -2,
    'batch HTTP delivery must append only its exact allocated Inventory quantity');
  const parentFulfillment = storeDb.prepare('SELECT status, proof_json FROM fulfillments WHERE server_order_id = ?')
    .get(orderId);
  assert.equal(parentFulfillment.status, 'pending');
  assert.ok(parentFulfillment.proof_json == null || parentFulfillment.proof_json === 'null',
    'batch HTTP delivery must not mutate parent Fulfillment status or proof');

  const blockedCancel = await fetch(endpoint + '/' + encodeURIComponent(executionBatch.id) + '/cancel', {
    method: 'POST',
    headers: { ...authHeaders, 'Idempotency-Key': 'http-c23-cancel-after-assignment' },
    body: JSON.stringify({ expectedVersion: 1 }),
  });
  assert.equal(blockedCancel.status, 409);
  assert.equal((await blockedCancel.json()).error.code, 'FULFILLMENT_BATCH_LOGISTICS_COMMITTED');

  console.log('C2.2/C2.3 authenticated Fulfillment batch allocation, scoped Logistics execution, Inventory delivery and durable retry regression: PASS');
} finally {
  if (child && child.exitCode === null) {
    child.kill('SIGTERM');
    await new Promise(resolve => child.once('exit', resolve));
  }
  if (storeDb) storeDb.close();
  await rm(tempDir, { recursive: true, force: true });
}
