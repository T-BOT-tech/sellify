import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const tempDir = await mkdtemp(join(tmpdir(), 'sellify-fulfillment-batch-logistics-'));
process.env.SELLIFY_DATA_DIR = tempDir;
process.env.SELLIFY_DB_PATH = join(tempDir, 'sellify.sqlite');
let db;

try {
  const store = await import('../backend/lib/store-sqlite.js');
  const ownerUser = await store.getOrCreateUserByTelegram(
    'batch-logistics-owner-' + crypto.randomUUID(), 'Batch Logistics Owner',
  );
  const tenant = await store.createTenantForUser({
    userId: ownerUser.id,
    sellerName: 'Batch Logistics Store',
    businessType: 'retail',
    country: 'ET',
    currency: 'ETB',
    timezone: 'Africa/Addis_Ababa',
  });
  const ownerCreatedSession = await store.createSession({
    userId: ownerUser.id, chatId: tenant.chatId, deviceName: 'Batch Logistics Owner',
  });
  const owner = await store.authenticateSessionToken(ownerCreatedSession.token);
  assert.ok(owner?.userId);

  let logisticsPack = store.getPackLifecycle(tenant.organizationId, 'logistics');
  if (!logisticsPack) {
    await store.transitionPackLifecycle(tenant.chatId, 'logistics', 'INSTALLED', owner, { packVersion: '1.0.0' });
    logisticsPack = store.getPackLifecycle(tenant.organizationId, 'logistics');
  }
  if (logisticsPack.state === 'INSTALLED') {
    await store.transitionPackLifecycle(tenant.chatId, 'logistics', 'ELIGIBLE', owner);
    logisticsPack = store.getPackLifecycle(tenant.organizationId, 'logistics');
  }
  if (logisticsPack.state === 'ELIGIBLE') {
    await store.transitionPackLifecycle(tenant.chatId, 'logistics', 'ACTIVE', owner);
    logisticsPack = store.getPackLifecycle(tenant.organizationId, 'logistics');
  }
  assert.equal(logisticsPack.state, 'ACTIVE', 'Logistics Pack must be active for courier-role test setup');

  const courierUser = await store.getOrCreateUserByTelegram(
    'batch-logistics-courier-' + crypto.randomUUID(), 'Batch Logistics Courier',
  );
  const courierMembership = await store.ensureMembership(courierUser.id, tenant.chatId, 'staff');
  await store.assignMembershipContextualRole({
    actorUserId: ownerUser.id,
    chatId: tenant.chatId,
    membershipId: courierMembership.id,
    role: 'logistics_courier',
    scopeType: 'ORGANIZATION',
  });
  const courierCreatedSession = await store.createSession({
    userId: courierUser.id, chatId: tenant.chatId, deviceName: 'Batch Logistics Courier',
  });
  const courier = await store.authenticateSessionToken(courierCreatedSession.token);
  assert.ok(courier?.userId);
  assert.ok(courier.roles.includes('logistics_courier'));

  db = store.getDatabaseForTests();
  const location = db.prepare("SELECT id FROM locations WHERE organization_id = ? AND code = 'DEFAULT' LIMIT 1")
    .get(tenant.organizationId);
  assert.ok(location?.id, 'tenant default Inventory/dispatch location must exist');

  await store.saveCatalog(tenant.chatId, [{
    id: 'batch-logistics-product',
    name: 'Batch Logistics Product',
    price: 100,
    stock: 10,
    unit: 'kg',
    quantity_precision: 2,
    item_type: 'product',
  }]);
  const sync = await store.saveQueuedOrders(tenant.chatId, [{
    id: 'local-batch-logistics-order',
    currency: 'ETB',
    fulfillment_type: 'delivery',
    delivery_address: 'Bishoftu - Customer Destination',
    items: [{
      item_id: 'batch-logistics-product',
      name: 'Batch Logistics Product',
      qty: '5.00',
      price: 100,
      unit: 'kg',
      quantity_precision: 2,
    }],
  }]);
  assert.equal(sync[0].status, 'synced');
  const orderId = sync[0].order_id;
  const order = (await store.getOrders(tenant.chatId)).find(item => item.server_order_id === orderId);
  const orderLine = order.items[0];
  assert.ok(orderLine.order_line_id);

  const firstCreated = await store.createFulfillmentBatch(tenant.chatId, orderId, {
    idempotencyKey: 'c23-batch-a-create',
    locationId: location.id,
    destination: { address: 'Bishoftu - Destination A' },
    scheduledAt: '2026-12-20T09:00:00.000Z',
    allocations: [{ order_line_id: orderLine.order_line_id, quantity: '2.00' }],
  }, owner);
  const secondCreated = await store.createFulfillmentBatch(tenant.chatId, orderId, {
    idempotencyKey: 'c23-batch-b-create',
    locationId: location.id,
    destination: { address: 'Bishoftu - Destination B' },
    scheduledAt: '2026-12-20T11:00:00.000Z',
    allocations: [{ order_line_id: orderLine.order_line_id, quantity: '3.00' }],
  }, owner);
  const firstBatchId = firstCreated.batch.id;
  const secondBatchId = secondCreated.batch.id;
  assert.notEqual(firstBatchId, secondBatchId);
  assert.equal(firstCreated.batch.destination.address, 'Bishoftu - Destination A');
  assert.equal(secondCreated.batch.destination.address, 'Bishoftu - Destination B');

  await assert.rejects(
    store.assignDeliveryCourier(tenant.chatId, orderId, courierUser.id, owner, {
      assignmentKey: 'c23-parent-assignment-bypass',
    }),
    error => error.code === 'FULFILLMENT_BATCH_LOGISTICS_HANDOFF_REQUIRED',
    'parent-level courier assignment must not bypass child shipment batches',
  );
  await assert.rejects(
    store.transitionOrderFulfillment(tenant.chatId, orderId, 'out_for_delivery', owner, {
      idempotencyKey: 'c23-parent-transition-bypass',
    }),
    error => error.code === 'FULFILLMENT_BATCH_LOGISTICS_HANDOFF_REQUIRED',
    'parent-level Fulfillment transition must not bypass child shipment batches',
  );

  const firstAssignment = await store.assignDeliveryCourier(tenant.chatId, orderId, courierUser.id, owner, {
    fulfillmentBatchId: firstBatchId,
    locationId: location.id,
    assignmentKey: 'c23-batch-a-assignment',
  });
  const secondAssignment = await store.assignDeliveryCourier(tenant.chatId, orderId, courierUser.id, owner, {
    fulfillmentBatchId: secondBatchId,
    locationId: location.id,
    assignmentKey: 'c23-batch-b-assignment',
  });
  assert.notEqual(firstAssignment.id, secondAssignment.id,
    'the same courier may hold independent active assignments for separate batches');
  assert.equal(firstAssignment.fulfillment_batch_id, firstBatchId);
  assert.equal(secondAssignment.fulfillment_batch_id, secondBatchId);

  const activeBatches = await store.getOrderFulfillmentBatches(tenant.chatId, orderId);
  const firstActiveBatch = activeBatches.find(batch => batch.id === firstBatchId);
  await assert.rejects(
    store.cancelFulfillmentBatch(tenant.chatId, orderId, firstBatchId, {
      idempotencyKey: 'c23-cancel-assigned-batch',
      expectedVersion: firstActiveBatch.version,
    }, owner),
    error => error.code === 'FULFILLMENT_BATCH_LOGISTICS_ACTIVITY_EXISTS',
    'a batch with an active courier assignment cannot be cancelled',
  );

  await store.transitionDeliveryAssignment(tenant.chatId, orderId, 'ACCEPTED', courier, {
    fulfillmentBatchId: firstBatchId,
    idempotencyKey: 'c23-batch-a-accepted',
  });
  await store.transitionDeliveryAssignment(tenant.chatId, orderId, 'OUT_FOR_DELIVERY', courier, {
    fulfillmentBatchId: firstBatchId,
    idempotencyKey: 'c23-batch-a-out-for-delivery',
    trackingReference: 'TRACK-BATCH-A',
  });
  const firstProof = { type: 'photo', reference: 'test-proof://batch-a-delivered' };
  const firstDelivered = await store.transitionDeliveryAssignment(tenant.chatId, orderId, 'DELIVERED', courier, {
    fulfillmentBatchId: firstBatchId,
    idempotencyKey: 'c23-batch-a-delivered',
    proof: firstProof,
  });
  const firstReplay = await store.transitionDeliveryAssignment(tenant.chatId, orderId, 'DELIVERED', courier, {
    fulfillmentBatchId: firstBatchId,
    idempotencyKey: 'c23-batch-a-delivered',
    proof: firstProof,
  });
  assert.equal(firstReplay.id, firstDelivered.id, 'delivered batch command must replay the original assignment');
  assert.equal((await store.getOrderFulfillment(tenant.chatId, orderId)).status, 'pending',
    'one delivered split shipment must not mark the whole Order Fulfillment complete');
  assert.equal((await store.getInventoryBalances(tenant.chatId)).find(item => item.productId === 'batch-logistics-product').quantity, 8,
    'first batch delivery must deduct only its allocated quantity');

  const firstAfterDelivery = (await store.getOrderFulfillmentBatches(tenant.chatId, orderId))
    .find(batch => batch.id === firstBatchId);
  assert.equal(firstAfterDelivery.executionStatus, 'DELIVERED');
  assert.deepEqual(firstAfterDelivery.proof, firstProof);
  assert.equal(firstAfterDelivery.trackingReference, 'TRACK-BATCH-A');
  assert.equal(firstAfterDelivery.destination.address, 'Bishoftu - Destination A');

  await store.transitionDeliveryAssignment(tenant.chatId, orderId, 'ACCEPTED', courier, {
    fulfillmentBatchId: secondBatchId,
    idempotencyKey: 'c23-batch-b-accepted',
  });
  await store.transitionDeliveryAssignment(tenant.chatId, orderId, 'OUT_FOR_DELIVERY', courier, {
    fulfillmentBatchId: secondBatchId,
    idempotencyKey: 'c23-batch-b-out-for-delivery',
    trackingReference: 'TRACK-BATCH-B',
  });
  const secondProof = { type: 'photo', reference: 'test-proof://batch-b-delivered' };
  await store.transitionDeliveryAssignment(tenant.chatId, orderId, 'DELIVERED', courier, {
    fulfillmentBatchId: secondBatchId,
    idempotencyKey: 'c23-batch-b-delivered',
    proof: secondProof,
  });

  const finalParent = await store.getOrderFulfillment(tenant.chatId, orderId);
  assert.equal(finalParent.status, 'delivered',
    'parent Fulfillment completes only after all physical Order-line quantity units are delivered');
  const finalBatches = await store.getOrderFulfillmentBatches(tenant.chatId, orderId);
  const finalFirst = finalBatches.find(batch => batch.id === firstBatchId);
  const finalSecond = finalBatches.find(batch => batch.id === secondBatchId);
  assert.equal(finalFirst.executionStatus, 'DELIVERED');
  assert.equal(finalSecond.executionStatus, 'DELIVERED');
  assert.deepEqual(finalFirst.proof, firstProof);
  assert.deepEqual(finalSecond.proof, secondProof);
  assert.equal(finalFirst.proof.reference === finalSecond.proof.reference, false,
    'each split shipment must retain independent immutable delivery proof');
  const firstAssignmentRead = await store.getDeliveryAssignment(tenant.chatId, orderId, owner, {
    fulfillmentBatchId: firstBatchId,
  });
  assert.equal(firstAssignmentRead.status, 'DELIVERED');
  assert.deepEqual(firstAssignmentRead.proof, firstProof);
  assert.equal(firstAssignmentRead.dispatch.destination.address, 'Bishoftu - Destination A');
  assert.equal((await store.getInventoryBalances(tenant.chatId)).find(item => item.productId === 'batch-logistics-product').quantity, 5,
    'two delivered batches must deduct exactly the full accepted Order-line quantity');

  const batchMovements = db.prepare(`
    SELECT reference_id, quantity, event_id, metadata_json
    FROM inventory_movements
    WHERE organization_id = ? AND reference_type = 'fulfillment_batch'
    ORDER BY reference_id
  `).all(tenant.organizationId);
  assert.equal(batchMovements.length, 2, 'each batch line must create exactly one canonical Inventory SALE movement');
  assert.deepEqual(batchMovements.map(row => Number(row.quantity)).sort((a, b) => a - b), [-3, -2]);
  assert.ok(batchMovements.every(row => row.event_id.startsWith('fulfillment-batch-sale:')));
  assert.ok(batchMovements.every(row => JSON.parse(row.metadata_json).orderLineId === orderLine.order_line_id));

  await assert.rejects(
    store.cancelFulfillmentBatch(tenant.chatId, orderId, firstBatchId, {
      idempotencyKey: 'c23-cancel-delivered-batch',
      expectedVersion: finalFirst.version,
    }, owner),
    error => error.code === 'FULFILLMENT_BATCH_LOGISTICS_ACTIVITY_EXISTS',
    'a delivered batch cannot be cancelled or silently reverse its Inventory SALE',
  );

  // Preserve the exact historical parent-assignment fingerprint shape across
  // migration 102; adding a null batch field must not break durable replays.
  const parentOnlySync = await store.saveQueuedOrders(tenant.chatId, [{
    id: 'local-parent-assignment-order',
    currency: 'ETB',
    fulfillment_type: 'delivery',
    delivery_address: 'Bishoftu - Parent Assignment',
    items: [{ item_id: 'batch-logistics-product', name: 'Batch Logistics Product', qty: 1, price: 100, unit: 'kg', quantity_precision: 2 }],
  }]);
  assert.equal(parentOnlySync[0].status, 'synced');
  const parentOnlyOrderId = parentOnlySync[0].order_id;
  const parentAssignmentKey = 'c23-legacy-parent-assignment';
  const parentAssignment = await store.assignDeliveryCourier(tenant.chatId, parentOnlyOrderId, courierUser.id, owner, {
    assignmentKey: parentAssignmentKey,
  });
  const legacyAssignmentFingerprint = crypto.createHash('sha256').update(JSON.stringify({
    action: 'ASSIGN',
    requested_courier_user_id: courierUser.id,
  })).digest('hex');
  db.prepare('UPDATE delivery_assignment_commands SET command_fingerprint = ? WHERE organization_id = ? AND command_key = ?')
    .run(legacyAssignmentFingerprint, tenant.organizationId, parentAssignmentKey);
  const parentAssignmentReplay = await store.assignDeliveryCourier(tenant.chatId, parentOnlyOrderId, courierUser.id, owner, {
    assignmentKey: parentAssignmentKey,
  });
  assert.equal(parentAssignmentReplay.id, parentAssignment.id,
    'legacy parent assignment command fingerprint must remain byte-compatible after batch support');
  const parentAcceptKey = 'c23-legacy-parent-accept';
  const parentAccepted = await store.transitionDeliveryAssignment(
    tenant.chatId, parentOnlyOrderId, 'ACCEPTED', courier, { idempotencyKey: parentAcceptKey },
  );
  const legacyParentTransitionFingerprint = crypto.createHash('sha256').update(JSON.stringify({
    action: 'ACCEPTED',
    target_courier_id: null,
    reason: null,
    proof: null,
  })).digest('hex');
  db.prepare('UPDATE delivery_assignment_commands SET command_fingerprint = ? WHERE organization_id = ? AND command_key = ?')
    .run(legacyParentTransitionFingerprint, tenant.organizationId, parentAcceptKey);
  const parentAcceptedReplay = await store.transitionDeliveryAssignment(
    tenant.chatId, parentOnlyOrderId, 'ACCEPTED', courier, { idempotencyKey: parentAcceptKey },
  );
  assert.equal(parentAcceptedReplay.id, parentAccepted.id,
    'legacy parent assignment-transition fingerprint must remain byte-compatible after batch support');

  console.log('C2.3 batch-scoped Logistics assignments, per-batch proof/tracking, exact Inventory SALE, split progress and legacy replay regression: PASS');
} finally {
  if (db) db.close();
  await rm(tempDir, { recursive: true, force: true });
}
