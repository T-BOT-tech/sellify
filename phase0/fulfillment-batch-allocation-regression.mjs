import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sellify-fulfillment-batches-'));
process.env.SELLIFY_DATA_DIR = dataDir;
process.env.SELLIFY_DB_PATH = path.join(dataDir, 'sellify.sqlite');
let testDb;

const {
  getOrCreateTenant,
  saveCatalog,
  saveQueuedOrders,
  getOrders,
  getOrderFulfillment,
  getOrderFulfillmentBatches,
  createFulfillmentBatch,
  cancelFulfillmentBatch,
  transitionOrderFulfillment,
  getInventoryBalances,
  getDatabaseForTests,
} = await import('../backend/lib/store-sqlite.js');

try {
  const chatId = 'fulfillment-batches-c22';
  const tenant = await getOrCreateTenant(chatId);
  await saveCatalog(chatId, [
    { id: 'batch-product-kg', name: 'Bulk Product', price: 100, stock: 50, unit: 'kg', quantity_precision: 2, item_type: 'product' },
    { id: 'batch-included-product', name: 'Included Accessory', price: 25, stock: 10, item_type: 'product' },
    { id: 'batch-display-product', name: 'Display Sample', price: 10, stock: 10, item_type: 'product' },
    { id: 'batch-service', name: 'Installation Service', price: 200, item_type: 'service' },
  ]);
  const synced = await saveQueuedOrders(chatId, [{
    id: 'local-batch-order',
    currency: tenant.currency || 'ETB',
    fulfillment_type: 'delivery',
    delivery_address: 'Bishoftu',
    items: [
      { item_id: 'batch-product-kg', name: 'Bulk Product', qty: '5.25', price: 100, unit: 'kg', quantity_precision: 2 },
      { item_id: 'batch-included-product', name: 'Included Accessory', qty: 2, price: 25 },
      { item_id: 'batch-display-product', name: 'Display Sample', qty: 1, price: 10 },
      { item_id: 'batch-service', name: 'Installation Service', qty: 1, price: 200 },
    ],
  }]);
  assert.equal(synced[0].status, 'synced');
  const orderId = synced[0].order_id;
  const db = getDatabaseForTests();
  testDb = db;
  const orderRow = db.prepare('SELECT order_json FROM orders WHERE chat_id = ? AND server_order_id = ?')
    .get(chatId, orderId);
  const orderJson = JSON.parse(orderRow.order_json);
  const productLine = orderJson.items.find(item => item.item_id === 'batch-product-kg');
  const includedLine = orderJson.items.find(item => item.item_id === 'batch-included-product');
  const displayLine = orderJson.items.find(item => item.item_id === 'batch-display-product');
  const serviceLine = orderJson.items.find(item => item.item_id === 'batch-service');
  assert.ok(productLine.order_line_id && includedLine.order_line_id && displayLine.order_line_id && serviceLine.order_line_id);
  assert.equal(productLine.catalog_item_type, 'product');
  assert.equal(serviceLine.catalog_item_type, 'service');
  // Model an accepted Offering snapshot: INCLUDED remains operationally
  // fulfillable; DISPLAY_ONLY remains descriptive and cannot be allocated.
  includedLine.price_treatment = 'INCLUDED';
  displayLine.price_treatment = 'DISPLAY_ONLY';
  db.prepare('UPDATE orders SET order_json = ? WHERE chat_id = ? AND server_order_id = ?')
    .run(JSON.stringify(orderJson), chatId, orderId);

  assert.equal(await getOrderFulfillment(chatId, orderId), null);
  const firstInput = {
    idempotencyKey: 'c22-create-batch-a',
    allocations: [
      { order_line_id: productLine.order_line_id, quantity: '2.25' },
      { order_line_id: includedLine.order_line_id, quantity: '2' },
    ],
  };
  const first = await createFulfillmentBatch(chatId, orderId, firstInput);
  assert.equal(first.replayed, false);
  assert.equal(first.batch.status, 'OPEN');
  assert.equal(first.batch.lines.length, 2);
  assert.equal(first.batch.lines.find(line => line.orderLineId === productLine.order_line_id).allocatedQuantity, '2.25');
  assert.equal(first.batch.lines.find(line => line.orderLineId === productLine.order_line_id).unitCode, 'kg',
    'batch allocation must preserve the accepted unit alongside integer quantity units');
  assert.equal(first.batch.lines.find(line => line.orderLineId === includedLine.order_line_id).allocatedQuantity, '2');
  const parent = await getOrderFulfillment(chatId, orderId);
  assert.equal(parent.status, 'pending', 'creating the first batch initializes but does not advance parent Fulfillment');
  assert.equal(parent.organizationId, tenant.organizationId);

  const second = await createFulfillmentBatch(chatId, orderId, {
    idempotencyKey: 'c22-create-batch-b',
    allocations: [{ order_line_id: productLine.order_line_id, quantity: '3.00' }],
  });
  assert.equal(second.batch.status, 'OPEN');
  assert.notEqual(second.batch.id, first.batch.id,
    'one accepted Order line may be split across multiple batches');

  await assert.rejects(
    createFulfillmentBatch(chatId, orderId, {
      idempotencyKey: 'c22-overallocate',
      allocations: [{ order_line_id: productLine.order_line_id, quantity: '0.01' }],
    }),
    error => error.code === 'FULFILLMENT_BATCH_ALLOCATION_EXCEEDS_ORDER_LINE'
      && error.remainingQuantity === '0',
    'aggregate allocations across open batches must not exceed accepted quantity',
  );
  await assert.rejects(
    createFulfillmentBatch(chatId, orderId, {
      idempotencyKey: 'c22-display-only',
      allocations: [{ order_line_id: displayLine.order_line_id, quantity: '1' }],
    }),
    error => error.code === 'FULFILLMENT_BATCH_DISPLAY_ONLY_LINE',
    'DISPLAY_ONLY Product lines cannot enter physical fulfillment',
  );
  await assert.rejects(
    createFulfillmentBatch(chatId, orderId, {
      idempotencyKey: 'c22-service-line',
      allocations: [{ order_line_id: serviceLine.order_line_id, quantity: '1' }],
    }),
    error => error.code === 'FULFILLMENT_BATCH_SERVICE_LINE_NOT_ALLOWED',
    'Service lines remain owned by Service Booking',
  );

  const replay = await createFulfillmentBatch(chatId, orderId, firstInput);
  assert.equal(replay.replayed, true);
  assert.equal(replay.batch.id, first.batch.id,
    'retry must replay the original batch without allocating a duplicate');
  await assert.rejects(
    createFulfillmentBatch(chatId, orderId, {
      idempotencyKey: 'c22-create-batch-a',
      allocations: [{ order_line_id: productLine.order_line_id, quantity: '1' }],
    }),
    error => error.code === 'IDEMPOTENCY_KEY_REUSE_CONFLICT',
  );

  const cancelled = await cancelFulfillmentBatch(chatId, orderId, first.batch.id, {
    idempotencyKey: 'c22-cancel-batch-a',
    expectedVersion: 1,
  });
  assert.equal(cancelled.batch.status, 'CANCELLED');
  assert.equal(cancelled.batch.version, 2);
  const cancelReplay = await cancelFulfillmentBatch(chatId, orderId, first.batch.id, {
    idempotencyKey: 'c22-cancel-batch-a',
    expectedVersion: 1,
  });
  assert.equal(cancelReplay.replayed, true);
  assert.equal(cancelReplay.batch.status, 'CANCELLED');
  await assert.rejects(
    cancelFulfillmentBatch(chatId, orderId, first.batch.id, {
      idempotencyKey: 'c22-cancel-stale-version',
      expectedVersion: 1,
    }),
    error => error.code === 'FULFILLMENT_BATCH_VERSION_CONFLICT',
  );

  const third = await createFulfillmentBatch(chatId, orderId, {
    idempotencyKey: 'c22-create-batch-c',
    allocations: [{ order_line_id: productLine.order_line_id, quantity: '2.25' }],
  });
  assert.equal(third.batch.status, 'OPEN',
    'cancelling an unexecuted batch releases its allocation for a new batch');
  const batches = await getOrderFulfillmentBatches(chatId, orderId);
  assert.equal(batches.length, 3);
  assert.deepEqual(batches.map(batch => batch.status).sort(), ['CANCELLED', 'OPEN', 'OPEN']);

  await assert.rejects(
    transitionOrderFulfillment(chatId, orderId, 'out_for_delivery', null, {
      idempotencyKey: 'c22-parent-bypass',
    }),
    error => error.code === 'FULFILLMENT_BATCH_LIFECYCLE_REQUIRED',
    'parent Fulfillment cannot bypass active child allocations',
  );
  const fulfillment = await getOrderFulfillment(chatId, orderId);
  const saleMovements = db.prepare(`
    SELECT COUNT(*) AS count FROM inventory_movements
    WHERE reference_type = 'fulfillment' AND reference_id = ?
  `).get(fulfillment.id).count;
  assert.equal(saleMovements, 0,
    'batch creation/cancellation must not reserve or move Inventory');

  const balances = await getInventoryBalances(chatId);
  assert.equal(balances.find(row => row.productId === 'batch-product-kg')?.quantity, 50,
    'allocation alone must not change canonical Inventory balances');

  const otherTenant = await getOrCreateTenant('fulfillment-batches-c22-other');
  await assert.rejects(
    getOrderFulfillmentBatches(otherTenant.chatId, orderId),
    error => error.code === 'ORDER_NOT_FOUND',
    'batch reads must remain tenant scoped',
  );
  assert.ok(tenant.organizationId !== otherTenant.organizationId);

  // Legacy parent-only Fulfillment remains supported, but its Inventory
  // consequence must honor the accepted line snapshots too: DISPLAY_ONLY is
  // excluded while INCLUDED physical Product lines still consume stock.
  const parentOnlySync = await saveQueuedOrders(chatId, [{
    id: 'local-parent-only-order',
    currency: tenant.currency || 'ETB',
    fulfillment_type: 'delivery',
    delivery_address: 'Bishoftu',
    items: [
      { item_id: 'batch-product-kg', name: 'Bulk Product', qty: '2.00', price: 100, unit: 'kg', quantity_precision: 2 },
      { item_id: 'batch-included-product', name: 'Included Accessory', qty: 1, price: 25 },
      { item_id: 'batch-display-product', name: 'Display Sample', qty: 3, price: 10 },
    ],
  }]);
  assert.equal(parentOnlySync[0].status, 'synced');
  const parentOnlyOrderId = parentOnlySync[0].order_id;
  const parentOnlyRow = db.prepare('SELECT order_json FROM orders WHERE chat_id = ? AND server_order_id = ?')
    .get(chatId, parentOnlyOrderId);
  const parentOnlyJson = JSON.parse(parentOnlyRow.order_json);
  parentOnlyJson.items.find(item => item.item_id === 'batch-included-product').price_treatment = 'INCLUDED';
  parentOnlyJson.items.find(item => item.item_id === 'batch-display-product').price_treatment = 'DISPLAY_ONLY';
  db.prepare('UPDATE orders SET order_json = ? WHERE chat_id = ? AND server_order_id = ?')
    .run(JSON.stringify(parentOnlyJson), chatId, parentOnlyOrderId);

  await transitionOrderFulfillment(chatId, parentOnlyOrderId, 'out_for_delivery', null, {
    idempotencyKey: 'c22-parent-only-start',
  });
  await transitionOrderFulfillment(chatId, parentOnlyOrderId, 'delivered', null, {
    idempotencyKey: 'c22-parent-only-delivered',
    proof: { type: 'photo', reference: 'test-proof://c22-parent-only-delivery' },
  });
  const parentOnlyFulfillment = await getOrderFulfillment(chatId, parentOnlyOrderId);
  const parentMovements = db.prepare(`
    SELECT product_id, quantity FROM inventory_movements
    WHERE reference_type = 'fulfillment' AND reference_id = ?
    ORDER BY product_id
  `).all(parentOnlyFulfillment.id);
  assert.deepEqual(parentMovements.map(row => [row.product_id, Number(row.quantity)]).sort(),
    [['batch-included-product', -1], ['batch-product-kg', -2]],
    'parent-only Inventory consequence must deduct chargeable and INCLUDED Products but not DISPLAY_ONLY Products');
  const parentOnlyBalances = await getInventoryBalances(chatId);
  assert.equal(parentOnlyBalances.find(row => row.productId === 'batch-product-kg')?.quantity, 48);
  assert.equal(parentOnlyBalances.find(row => row.productId === 'batch-included-product')?.quantity, 9);
  assert.equal(parentOnlyBalances.find(row => row.productId === 'batch-display-product')?.quantity, 10);

  console.log('C2.2 Fulfillment batch allocation, split quantity, retry, cancellation, parent DISPLAY_ONLY safety, domain boundaries and tenant isolation: PASS');
} finally {
  if (testDb) testDb.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
}
