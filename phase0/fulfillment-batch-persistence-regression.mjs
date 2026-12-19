import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import crypto from 'node:crypto';

const tempDir = await mkdtemp(join(tmpdir(), 'sellify-fulfillment-batch-persistence-'));
process.env.SELLIFY_DATA_DIR = tempDir;
process.env.SELLIFY_DB_PATH = join(tempDir, 'sellify.sqlite');
let db;

try {
  const store = await import('../backend/lib/store-sqlite.js?fulfillment-batch-persistence');
  const user = await store.getOrCreateUserByTelegram(
    'fulfillment-batch-' + crypto.randomUUID(),
    'Fulfillment Batch Regression',
  );
  const tenant = await store.createTenantForUser({
    userId: user.id,
    sellerName: 'Fulfillment Batch Regression',
    country: 'ET',
    currency: 'ETB',
    timezone: 'Africa/Addis_Ababa',
  });
  db = store.getDatabaseForTests();
  const organizationId = String(db.prepare('SELECT organization_id FROM tenants WHERE chat_id = ?')
    .get(tenant.chatId).organization_id);
  const locationId = 'fulfillment-location-' + crypto.randomUUID();
  const inactiveLocationId = 'fulfillment-inactive-location-' + crypto.randomUUID();
  const now = new Date().toISOString();
  const insertLocation = db.prepare('INSERT INTO locations (id, organization_id, code, name, type, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
  insertLocation.run(locationId, organizationId, 'WH-' + crypto.randomUUID().slice(0, 8), 'Main warehouse', 'WAREHOUSE', 'active', now);
  insertLocation.run(inactiveLocationId, organizationId, 'WH-' + crypto.randomUUID().slice(0, 8), 'Inactive warehouse', 'WAREHOUSE', 'inactive', now);

  await store.saveCatalog(tenant.chatId, [{
    id: 'batch-product',
    name: 'Batch Product',
    price: 100,
    stock: 20,
    item_type: 'product',
    quantity_precision: 1,
    unit: 'kg',
  }], 0);
  const [saved] = await store.saveQueuedOrders(tenant.chatId, [{
    id: 'batch-order-local',
    currency: 'ETB',
    items: [{
      item_id: 'batch-product',
      name: 'Batch Product',
      price: 100,
      qty: 2.5,
      quantity_precision: 1,
      unit: 'kg',
      currency: 'ETB',
    }],
  }]);
  assert.equal(saved.status, 'synced');
  const order = (await store.getOrders(tenant.chatId))
    .find(item => item.server_order_id === saved.order_id);
  assert.ok(order, 'canonical Order must be readable');
  const orderLineId = order.items[0].order_line_id;
  assert.ok(orderLineId, 'server must assign an immutable Order-line identity');
  assert.equal(order.items[0].catalog_item_type, 'product');
  assert.equal(order.items[0].quantity_precision, 1);

  const actor = { userId: user.id, locationId, deviceId: 'fulfillment-batch-regression' };
  const firstInput = {
    idempotencyKey: 'batch-create-first',
    fulfillmentType: 'delivery',
    locationId,
    lines: [{ orderLineId, quantity: 1.5 }],
  };
  const first = await store.createFulfillmentBatch(tenant.chatId, saved.order_id, firstInput, actor);
  assert.equal(first.replayed, false);
  assert.equal(first.batch.batchNumber, 1);
  assert.equal(first.batch.status, 'pending');
  assert.equal(first.batch.lines.length, 1);
  assert.equal(first.batch.lines[0].quantityAllocated, 1.5);
  assert.equal(first.batch.lines[0].quantityFulfilled, 0);
  assert.equal(first.fulfillment.status, 'pending');
  assert.equal(first.fulfillment.version, 2, 'creating a child batch must advance the parent aggregate version');
  assert.equal(first.fulfillment.progress.lines[0].allocatedQuantity, 1.5);
  assert.equal(first.fulfillment.progress.lines[0].remainingQuantity, 1);
  assert.equal(first.fulfillment.progress.lines[0].unfulfilledQuantity, 2.5);

  const replay = await store.createFulfillmentBatch(tenant.chatId, saved.order_id, firstInput, actor);
  assert.equal(replay.replayed, true);
  assert.equal(replay.batch.id, first.batch.id, 'same idempotency key must replay the same batch');
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM fulfillment_batches WHERE fulfillment_id = ?')
    .get(first.fulfillment.id).count, 1, 'idempotent replay must not create a duplicate batch');

  await assert.rejects(
    () => store.createFulfillmentBatch(tenant.chatId, saved.order_id, {
      ...firstInput,
      lines: [{ orderLineId, quantity: 1 }],
    }, actor),
    error => error.code === 'IDEMPOTENCY_KEY_REUSE_CONFLICT',
  );

  const second = await store.createFulfillmentBatch(tenant.chatId, saved.order_id, {
    idempotencyKey: 'batch-create-second',
    fulfillmentType: 'pickup',
    locationId,
    lines: [{ orderLineId, quantity: 1 }],
  }, actor);
  assert.equal(second.batch.batchNumber, 2);
  assert.equal(second.batch.fulfillmentType, 'pickup');
  assert.equal(second.fulfillment.fulfillmentModeSummary, 'mixed');
  assert.equal(second.fulfillment.version, 3);
  assert.equal(second.fulfillment.progress.lines[0].allocatedQuantity, 2.5);
  assert.equal(second.fulfillment.progress.lines[0].remainingQuantity, 0);

  await assert.rejects(
    () => store.createFulfillmentBatch(tenant.chatId, saved.order_id, {
      idempotencyKey: 'batch-create-overallocate',
      locationId,
      lines: [{ orderLineId, quantity: 0.1 }],
    }, actor),
    error => error.code === 'FULFILLMENT_BATCH_OVERALLOCATION',
  );

  await assert.rejects(
    () => store.createFulfillmentBatch(tenant.chatId, saved.order_id, {
      idempotencyKey: 'batch-create-inactive-location',
      locationId: inactiveLocationId,
      lines: [{ orderLineId, quantity: 0.1 }],
    }, actor),
    error => error.code === 'LOCATION_SCOPE_DENIED',
  );

  await assert.rejects(
    () => store.transitionOrderFulfillment(tenant.chatId, saved.order_id, 'out_for_delivery', actor, {
      idempotencyKey: 'parent-transition-bypass',
      locationId,
    }),
    error => error.code === 'FULFILLMENT_BATCH_MODE_ACTIVE',
  );

  const secondUser = await store.getOrCreateUserByTelegram(
    'fulfillment-batch-other-' + crypto.randomUUID(),
    'Other Tenant',
  );
  const otherTenant = await store.createTenantForUser({
    userId: secondUser.id,
    sellerName: 'Other Tenant',
    country: 'ET',
    currency: 'ETB',
    timezone: 'Africa/Addis_Ababa',
  });
  await assert.rejects(
    () => store.createFulfillmentBatch(otherTenant.chatId, saved.order_id, {
      idempotencyKey: 'cross-tenant-batch',
      locationId,
      lines: [{ orderLineId, quantity: 0.1 }],
    }, { userId: secondUser.id, locationId }),
    error => error.code === 'ORDER_NOT_FOUND' || error.statusCode === 404,
  );

  const schema101 = db.prepare('SELECT COUNT(*) AS count FROM schema_migrations WHERE version = 101').get().count;
  assert.equal(schema101, 1, 'migration 101 must be recorded');
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM fulfillment_batch_lines WHERE organization_id = ?')
    .get(organizationId).count, 2);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM fulfillment_commands WHERE organization_id = ? AND command_key LIKE ?')
    .get(organizationId, 'batch-create-%').count, 2,
  'only the two successful batch creation commands should be recorded');

  console.log('Fulfillment batch persistence, scaled allocation, idempotency, tenant/location scope and parent-transition guard: PASS');
} finally {
  if (db) db.close();
  await rm(tempDir, { recursive: true, force: true });
}
