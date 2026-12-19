import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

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
  listFulfillmentBatches,
  createFulfillmentBatch,
  cancelFulfillmentBatch,
  transitionOrderFulfillment,
  getInventoryBalances,
  getDatabaseForTests,
  applyDeliveryAssignmentBatchMigration,
  getOrCreateUserByTelegram,
  ensureMembership,
  createSession,
  assignDeliveryCourier,
  getDeliveryAssignment,
  listDeliveryAssignments,
  transitionDeliveryAssignment,
  appendInventoryMovement,
} = await import('../backend/lib/store-sqlite.js');


function createMigration102Fixture(stage = 'fresh', options = {}) {
  const fixture = new DatabaseSync(':memory:');
  fixture.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);
    CREATE TABLE fulfillment_batches (id TEXT PRIMARY KEY);
    CREATE TABLE delivery_assignments (
      id TEXT PRIMARY KEY,
      fulfillment_id TEXT NOT NULL,
      organization_id TEXT NOT NULL,
      status TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    INSERT INTO fulfillment_batches (id) VALUES ('batch-a'), ('batch-b');
    INSERT INTO delivery_assignments (id, fulfillment_id, organization_id, status, updated_at)
      VALUES
        ('legacy-active', 'fulfillment-1', 'org-1', 'ASSIGNED', '2026-12-19T00:00:00.000Z'),
        ('legacy-history', 'fulfillment-1', 'org-1', 'DELIVERED', '2026-12-18T00:00:00.000Z');
  `);

  if (!options.omitLegacyIndex) {
    fixture.exec(`
      CREATE UNIQUE INDEX idx_delivery_assignments_active_fulfillment
        ON delivery_assignments(fulfillment_id)
        WHERE status IN ('ASSIGNED','ACCEPTED','OUT_FOR_DELIVERY')
    `);
  }
  if (stage !== 'fresh') {
    const fk = options.wrongForeignKey
      ? 'REFERENCES wrong_batches(id) ON DELETE CASCADE'
      : 'REFERENCES fulfillment_batches(id) ON DELETE CASCADE';
    fixture.exec(`ALTER TABLE delivery_assignments ADD COLUMN batch_id TEXT ${fk}`);
  }
  if (['both-columns','parent-index','batch-index','all-indexes'].includes(stage)) {
    fixture.exec('ALTER TABLE delivery_assignments ADD COLUMN proof_json TEXT');
  }
  if (['parent-index','batch-index','all-indexes'].includes(stage)) {
    fixture.exec('DROP INDEX IF EXISTS idx_delivery_assignments_active_fulfillment');
    fixture.exec(`
      CREATE UNIQUE INDEX idx_delivery_assignments_active_parent
        ON delivery_assignments(fulfillment_id)
        WHERE batch_id IS NULL AND status IN ('ASSIGNED','ACCEPTED','OUT_FOR_DELIVERY')
    `);
  }
  if (['batch-index','all-indexes'].includes(stage)) {
    fixture.exec(`
      CREATE UNIQUE INDEX idx_delivery_assignments_active_batch
        ON delivery_assignments(batch_id)
        WHERE batch_id IS NOT NULL AND status IN ('ASSIGNED','ACCEPTED','OUT_FOR_DELIVERY')
    `);
  }
  if (stage === 'all-indexes') {
    fixture.exec(`
      CREATE INDEX idx_delivery_assignments_batch
        ON delivery_assignments(organization_id, batch_id, status, updated_at DESC)
    `);
  }
  return fixture;
}

function assertMigration102Complete(fixture) {
  const columns = fixture.prepare('PRAGMA table_info(delivery_assignments)').all()
    .map(column => column.name);
  assert.ok(columns.includes('batch_id'));
  assert.ok(columns.includes('proof_json'));
  const fk = fixture.prepare("PRAGMA foreign_key_list('delivery_assignments')").all()
    .find(key => key.from === 'batch_id');
  assert.equal(fk?.table, 'fulfillment_batches');
  assert.equal(fk?.to, 'id');
  assert.equal(String(fk?.on_delete).toUpperCase(), 'CASCADE');
  const indexes = new Set(fixture.prepare("PRAGMA index_list('delivery_assignments')").all()
    .map(index => index.name));
  assert.ok(!indexes.has('idx_delivery_assignments_active_fulfillment'));
  assert.ok(indexes.has('idx_delivery_assignments_active_parent'));
  assert.ok(indexes.has('idx_delivery_assignments_active_batch'));
  assert.ok(indexes.has('idx_delivery_assignments_batch'));
  assert.ok(fixture.prepare('SELECT 1 FROM schema_migrations WHERE version = 102').get());
  assert.equal(fixture.prepare('SELECT COUNT(*) AS count FROM delivery_assignments').get().count, 2,
    'migration must preserve legacy assignment history');
  assert.equal(fixture.prepare("SELECT COUNT(*) AS count FROM delivery_assignments WHERE batch_id IS NULL").get().count, 2,
    'legacy parent assignments must remain NULL-scoped');
  assert.deepEqual(fixture.prepare('PRAGMA foreign_key_check').all(), []);
}

function runMigration102RetryRegression() {
  for (const stage of ['fresh', 'batch-column', 'both-columns', 'parent-index', 'batch-index', 'all-indexes']) {
    const fixture = createMigration102Fixture(stage);
    try {
      assert.equal(applyDeliveryAssignmentBatchMigration(fixture, '2026-12-20T00:00:00.000Z'), true,
        `migration 102 should complete from interrupted state: ${stage}`);
      assertMigration102Complete(fixture);
      assert.equal(applyDeliveryAssignmentBatchMigration(fixture, '2026-12-20T00:01:00.000Z'), false,
        'a second migration run must be a harmless no-op');
      assert.equal(fixture.prepare('SELECT COUNT(*) AS count FROM schema_migrations WHERE version = 102').get().count, 1);
      fixture.prepare(`
        INSERT INTO delivery_assignments
          (id, fulfillment_id, organization_id, status, updated_at, batch_id)
        VALUES ('batch-assignment-a', 'fulfillment-1', 'org-1', 'ASSIGNED', '2026-12-20T00:00:00.000Z', 'batch-a')
      `).run();
      assert.throws(() => fixture.prepare(`
        INSERT INTO delivery_assignments
          (id, fulfillment_id, organization_id, status, updated_at, batch_id)
        VALUES ('batch-assignment-a-duplicate', 'fulfillment-1', 'org-1', 'ACCEPTED', '2026-12-20T00:00:01.000Z', 'batch-a')
      `).run(), /UNIQUE constraint failed/,
      'one active assignment per batch must remain enforced');
      assert.throws(() => fixture.prepare(`
        INSERT INTO delivery_assignments
          (id, fulfillment_id, organization_id, status, updated_at)
        VALUES ('parent-assignment-duplicate', 'fulfillment-1', 'org-1', 'ACCEPTED', '2026-12-20T00:00:02.000Z')
      `).run(), /UNIQUE constraint failed/,
      'one active parent assignment per Fulfillment must remain enforced');
      fixture.prepare(`
        INSERT INTO delivery_assignments
          (id, fulfillment_id, organization_id, status, updated_at, batch_id)
        VALUES ('batch-assignment-b', 'fulfillment-1', 'org-1', 'ASSIGNED', '2026-12-20T00:00:03.000Z', 'batch-b')
      `).run();
    } finally {
      fixture.close();
    }
  }

  const wrongForeignKey = createMigration102Fixture('batch-column', { wrongForeignKey: true });
  try {
    assert.throws(() => applyDeliveryAssignmentBatchMigration(wrongForeignKey), /requires batch_id to reference fulfillment_batches/);
    assert.equal(wrongForeignKey.prepare('SELECT 1 FROM schema_migrations WHERE version = 102').get(), undefined);
    assert.ok(wrongForeignKey.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='idx_delivery_assignments_active_fulfillment'").get(),
      'incompatible pre-existing FK must fail closed without dropping the legacy index');
    assert.equal(wrongForeignKey.prepare("PRAGMA table_info(delivery_assignments)").all().some(column => column.name === 'proof_json'), false);
  } finally {
    wrongForeignKey.close();
  }

  const legacyIndexCollision = createMigration102Fixture('fresh');
  try {
    legacyIndexCollision.exec(`
      DROP INDEX idx_delivery_assignments_active_fulfillment;
      CREATE INDEX idx_delivery_assignments_active_fulfillment
        ON delivery_assignments(organization_id)
    `);
    assert.throws(() => applyDeliveryAssignmentBatchMigration(legacyIndexCollision), /incompatible legacy active assignment index/);
    assert.equal(legacyIndexCollision.prepare("PRAGMA table_info(delivery_assignments)").all().some(column => column.name === 'batch_id'), false,
      'an incompatible legacy index must abort and roll back the migration');
    assert.ok(legacyIndexCollision.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='idx_delivery_assignments_active_fulfillment'").get(),
      'the incompatible legacy index must not be silently dropped');
  } finally {
    legacyIndexCollision.close();
  }

  const indexCollision = createMigration102Fixture('fresh');
  try {
    indexCollision.exec('CREATE INDEX idx_delivery_assignments_active_parent ON delivery_assignments(organization_id)');
    assert.throws(() => applyDeliveryAssignmentBatchMigration(indexCollision), /incompatible index definition/);
    assert.equal(indexCollision.prepare("PRAGMA table_info(delivery_assignments)").all().some(column => column.name === 'batch_id'), false,
      'DDL must roll back when an existing index name has an incompatible definition');
    assert.ok(indexCollision.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='idx_delivery_assignments_active_fulfillment'").get(),
      'failed migration must restore the legacy index through transaction rollback');
    assert.equal(indexCollision.prepare('SELECT 1 FROM schema_migrations WHERE version = 102').get(), undefined);
  } finally {
    indexCollision.close();
  }

  const uniquenessConflict = createMigration102Fixture('fresh', { omitLegacyIndex: true });
  try {
    uniquenessConflict.prepare(`
      INSERT INTO delivery_assignments (id, fulfillment_id, organization_id, status, updated_at)
      VALUES ('legacy-active-duplicate', 'fulfillment-1', 'org-1', 'OUT_FOR_DELIVERY', '2026-12-19T00:00:01.000Z')
    `).run();
    assert.throws(() => applyDeliveryAssignmentBatchMigration(uniquenessConflict), /UNIQUE constraint failed/);
    assert.equal(uniquenessConflict.prepare("PRAGMA table_info(delivery_assignments)").all().some(column => column.name === 'batch_id'), false,
      'conflicting active parent rows must abort and roll back the migration');
    assert.equal(uniquenessConflict.prepare('SELECT 1 FROM schema_migrations WHERE version = 102').get(), undefined,
      'migration marker must not be written after a failed uniqueness check');
  } finally {
    uniquenessConflict.close();
  }

  console.log('C2.3 migration 102 partial-state retry, atomic rollback, FK/index validation and legacy-data preservation: PASS');
}


try {
  runMigration102RetryRegression();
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
  const c23Migration = db.prepare('SELECT version FROM schema_migrations WHERE version = 102').get();
  assert.ok(c23Migration, 'C2.3 migration 102 must be applied');
  const assignmentColumns = db.prepare('PRAGMA table_info(delivery_assignments)').all().map(column => column.name);
  assert.ok(assignmentColumns.includes('batch_id'));
  assert.ok(assignmentColumns.includes('proof_json'));
  const assignmentIndexes = db.prepare("PRAGMA index_list('delivery_assignments')").all().map(index => index.name);
  assert.ok(assignmentIndexes.includes('idx_delivery_assignments_active_parent'));
  assert.ok(assignmentIndexes.includes('idx_delivery_assignments_active_batch'));
  const batchForeignKey = db.prepare("PRAGMA foreign_key_list('delivery_assignments')").all()
    .find(key => key.from === 'batch_id');
  assert.equal(batchForeignKey?.table, 'fulfillment_batches',
    'batch scope must reference the canonical Fulfillment batch table');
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
  const workspaceBatches = await listFulfillmentBatches(chatId, null, { fulfillmentType: 'delivery' });
  assert.equal(workspaceBatches.length, 2, 'tenant-wide workspace projection must include every open delivery batch');
  assert.deepEqual(workspaceBatches.map(batch => batch.executionStatus), ['UNASSIGNED', 'UNASSIGNED']);
  assert.equal(workspaceBatches.find(batch => batch.id === third.batch.id).lines[0].itemName, 'Bulk Product',
    'batch line labels must come from the accepted Order-line snapshot');
  assert.equal(workspaceBatches.find(batch => batch.id === third.batch.id).lines[0].orderedQuantity, '5.25');
  assert.equal((await listFulfillmentBatches(chatId, null, { executionStatus: 'UNASSIGNED' })).length, 2);
  assert.equal((await listFulfillmentBatches(chatId, null, { includeCancelled: true, executionStatus: 'CANCELLED' })).length, 1);
  assert.equal((await listFulfillmentBatches(chatId, null, { limit: 1 })).length, 1);
  await assert.rejects(
    listFulfillmentBatches(chatId, null, { locationId: 'foreign-location' }),
    error => error.code === 'LOCATION_SCOPE_DENIED',
    'batch workspace location filters must be tenant-scoped',
  );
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


  // C2.3 — the canonical Logistics assignment is scoped to one batch. Its
  // terminal delivery writes exact batch-line Inventory movements atomically
  // and leaves parent Fulfillment status/proof untouched.
  const defaultLocation = db.prepare("SELECT id FROM locations WHERE organization_id = ? AND code = 'DEFAULT' AND status = 'active' LIMIT 1")
    .get(String(tenant.organizationId));
  assert.ok(defaultLocation?.id, 'C2.3 requires the tenant default active Inventory location');
  const thirdParent = await getOrderFulfillment(chatId, orderId);
  db.prepare('UPDATE fulfillments SET location_id = ? WHERE id = ? AND organization_id = ?')
    .run(String(defaultLocation.id), String(thirdParent.id), String(tenant.organizationId));
  db.prepare('UPDATE fulfillment_batches SET location_id = ? WHERE id = ? AND organization_id = ?')
    .run(String(defaultLocation.id), String(third.batch.id), String(tenant.organizationId));
  db.prepare('UPDATE fulfillment_batches SET location_id = ? WHERE id = ? AND organization_id = ?')
    .run(String(defaultLocation.id), String(second.batch.id), String(tenant.organizationId));

  const dispatcher = await getOrCreateUserByTelegram('c23-dispatcher-' + Date.now(), 'C2.3 Dispatcher');
  await ensureMembership(dispatcher.id, chatId, 'owner');
  const dispatcherSession = await createSession({ userId: dispatcher.id, chatId, deviceName: 'C2.3 dispatcher regression' });
  const dispatcherActor = {
    ...dispatcherSession, userId: String(dispatcher.id), role: 'owner', roles: ['owner'],
    organizationId: String(tenant.organizationId), chatId, locationId: String(defaultLocation.id),
  };
  const courier = await getOrCreateUserByTelegram('c23-courier-' + Date.now(), 'C2.3 Courier');
  const courierMembership = await ensureMembership(courier.id, chatId, 'staff');
  const courierNow = new Date().toISOString();
  db.prepare(`
    INSERT INTO membership_roles (id,membership_id,role_id,status,scope_type,scope_id,source,created_at)
    VALUES (?,?,?,'active','LOCATION',?,'C2_3_BATCH_EXECUTION_REGRESSION',?)
  `).run('c23-courier-role-' + courier.id, courierMembership.id, 'logistics_courier',
    String(defaultLocation.id), courierNow);
  const courierSession = await createSession({ userId: courier.id, chatId, deviceName: 'C2.3 courier regression' });
  const courierActor = { ...courierSession, userId: String(courier.id), role: 'logistics_courier', roles: ['logistics_courier'], locationId: String(defaultLocation.id) };
  const secondCourier = await getOrCreateUserByTelegram('c23-second-courier-' + Date.now(), 'C2.3 Second Courier');
  const secondCourierMembership = await ensureMembership(secondCourier.id, chatId, 'staff');
  db.prepare(`
    INSERT INTO membership_roles (id,membership_id,role_id,status,scope_type,scope_id,source,created_at)
    VALUES (?,?,?,'active','LOCATION',?,'C2_3_BATCH_EXECUTION_REGRESSION',?)
  `).run('c23-second-courier-role-' + secondCourier.id, secondCourierMembership.id, 'logistics_courier',
    String(defaultLocation.id), courierNow);
  const secondCourierSession = await createSession({ userId: secondCourier.id, chatId, deviceName: 'C2.3 second courier regression' });
  const secondCourierActor = { ...secondCourierSession, userId: String(secondCourier.id), role: 'logistics_courier', roles: ['logistics_courier'], locationId: String(defaultLocation.id) };

  const batchAssignment = await assignDeliveryCourier(chatId, orderId, courier.id, dispatcherActor, {
    batchId: third.batch.id,
    locationId: String(defaultLocation.id),
    assignmentKey: 'c23-assign-third-batch',
  });
  assert.equal(batchAssignment.batch_id, third.batch.id);
  assert.equal(batchAssignment.status, 'ASSIGNED');
  const courierWorkspaceBatches = await listFulfillmentBatches(chatId, courierActor, { fulfillmentType: 'delivery' });
  assert.deepEqual(courierWorkspaceBatches.map(batch => batch.id), [third.batch.id],
    'courier workspace must include only the current courier assignment');
  const assignmentAudit = db.prepare(`
    SELECT metadata_json FROM audit_events
    WHERE action = 'delivery.assignment.created' AND entity_id = ?
  `).get(batchAssignment.id);
  assert.equal(JSON.parse(assignmentAudit.metadata_json).batchId, third.batch.id,
    'Logistics assignment audit must preserve batch lineage');
  const assignedBatchProjection = (await getOrderFulfillmentBatches(chatId, orderId))
    .find(batch => batch.id === third.batch.id);
  assert.equal(assignedBatchProjection.logisticsAssignment.status, 'ASSIGNED',
    'batch allocation reads must project the canonical Logistics state without duplicating it');
  const secondBatchAssignment = await assignDeliveryCourier(chatId, orderId, secondCourier.id, dispatcherActor, {
    batchId: second.batch.id,
    locationId: String(defaultLocation.id),
    assignmentKey: 'c23-assign-second-batch',
  });
  assert.equal(secondBatchAssignment.batch_id, second.batch.id);
  assert.notEqual(secondBatchAssignment.id, batchAssignment.id,
    'two batches under one parent Fulfillment must support independent courier assignments');
  const secondBatchRead = await getDeliveryAssignment(chatId, orderId, secondCourierActor, { batchId: second.batch.id });
  assert.equal(secondBatchRead.courier_user_id, String(secondCourier.id));
  const failedSecondBatch = await transitionDeliveryAssignment(chatId, orderId, 'FAILED', dispatcherActor, {
    batchId: second.batch.id, expectedVersion: 1, idempotencyKey: 'c23-fail-second-batch',
    reason: 'Courier vehicle unavailable',
  });
  assert.equal(failedSecondBatch.status, 'FAILED');
  const recoveryCourier = await getOrCreateUserByTelegram('c23-recovery-courier-' + Date.now(), 'C2.3 Recovery Courier');
  const recoveryMembership = await ensureMembership(recoveryCourier.id, chatId, 'staff');
  db.prepare(`
    INSERT INTO membership_roles (id,membership_id,role_id,status,scope_type,scope_id,source,created_at)
    VALUES (?,?,?,'active','LOCATION',?,'C2_3_BATCH_EXECUTION_REGRESSION',?)
  `).run('c23-recovery-courier-role-' + recoveryCourier.id, recoveryMembership.id, 'logistics_courier',
    String(defaultLocation.id), courierNow);
  const recoveryCourierSession = await createSession({ userId: recoveryCourier.id, chatId, deviceName: 'C2.4 recovery courier workspace regression' });
  const recoveryCourierActor = { ...recoveryCourierSession, userId: String(recoveryCourier.id), role: 'logistics_courier', roles: ['logistics_courier'], locationId: String(defaultLocation.id) };
  const recoveryAssignment = await transitionDeliveryAssignment(chatId, orderId, 'REASSIGN_EXCEPTION', dispatcherActor, {
    batchId: second.batch.id, expectedVersion: 2, courierUserId: recoveryCourier.id,
    idempotencyKey: 'c23-recover-second-batch', reason: 'Reassign after failed dispatch',
  });
  assert.equal(recoveryAssignment.status, 'ASSIGNED');
  assert.equal(recoveryAssignment.batch_id, second.batch.id);
  assert.equal(recoveryAssignment.courier_user_id, String(recoveryCourier.id));
  assert.equal((await listFulfillmentBatches(chatId, secondCourierActor, { fulfillmentType: 'delivery' }))
    .some(batch => batch.id === second.batch.id), false,
    'former courier must not see a batch after reassignment');
  assert.equal((await listFulfillmentBatches(chatId, recoveryCourierActor, { fulfillmentType: 'delivery' }))
    .some(batch => batch.id === second.batch.id), true,
    'new courier must see the current reassigned batch');
  const recoveryAudit = db.prepare(`
    SELECT metadata_json FROM audit_events
    WHERE action = 'delivery.assignment.exception_resolved' AND entity_id = ?
  `).get(recoveryAssignment.id);
  assert.equal(JSON.parse(recoveryAudit.metadata_json).batchId, second.batch.id,
    'Logistics exception audit must preserve batch lineage');
  assert.equal(await getDeliveryAssignment(chatId, orderId), null,
    'legacy parent read must not return a batch assignment');
  const scopedRead = await getDeliveryAssignment(chatId, orderId, courierActor, { batchId: third.batch.id });
  assert.equal(scopedRead.id, batchAssignment.id);
  assert.equal(scopedRead.batch_id, third.batch.id);
  assert.equal((await listDeliveryAssignments(chatId, courierActor)).length, 0,
    'legacy parent workload must not mix batch assignments');
  assert.equal((await listDeliveryAssignments(chatId, courierActor, { batchId: third.batch.id })).length, 1,
    'batch workload must be explicitly scoped to the requested batch');

  const acceptedBatch = await transitionDeliveryAssignment(chatId, orderId, 'ACCEPTED', courierActor, {
    batchId: third.batch.id, expectedVersion: 1, idempotencyKey: 'c23-accept-third-batch',
  });
  assert.equal(acceptedBatch.status, 'ACCEPTED');
  await assert.rejects(
    transitionDeliveryAssignment(chatId, orderId, 'OUT_FOR_DELIVERY', courierActor, {
      batchId: third.batch.id, expectedVersion: 1, idempotencyKey: 'c23-stale-third-batch',
    }),
    error => error.code === 'DELIVERY_ASSIGNMENT_VERSION_CONFLICT',
    'batch assignment transitions must reject stale expected versions',
  );
  const outboundBatch = await transitionDeliveryAssignment(chatId, orderId, 'OUT_FOR_DELIVERY', courierActor, {
    batchId: third.batch.id, expectedVersion: 2, idempotencyKey: 'c23-outbound-third-batch',
  });
  assert.equal(outboundBatch.status, 'OUT_FOR_DELIVERY');

  // Simulate a concurrent stock-consuming command. A failed delivery must
  // roll back its proof/status update and leave no partial batch movements.
  const batchLocationBalance = Number(db.prepare(`
    SELECT COALESCE(SUM(quantity), 0) AS quantity FROM inventory_movements
    WHERE organization_id = ? AND location_id = ? AND product_id = ?
  `).get(String(tenant.organizationId), String(defaultLocation.id), 'batch-product-kg')?.quantity || 0);
  assert.ok(batchLocationBalance > 2.25, 'batch Inventory location must initially cover the allocated quantity');
  const temporaryShortageQuantity = batchLocationBalance - 1;
  await appendInventoryMovement(chatId, {
    eventId: 'c23-temporary-stock-shortage',
    productId: 'batch-product-kg',
    quantity: -temporaryShortageQuantity,
    movementType: 'SALE',
    locationId: String(defaultLocation.id),
    referenceType: 'test',
    referenceId: 'c23-stock-shortage',
    reason: 'C2.3 shortage regression fixture',
  });
  await assert.rejects(
    transitionDeliveryAssignment(chatId, orderId, 'DELIVERED', courierActor, {
      batchId: third.batch.id, expectedVersion: 3, idempotencyKey: 'c23-deliver-third-batch',
      proof: { type: 'photo', reference: 'test-proof://c23-batch-delivery' },
    }),
    error => error.code === 'FULFILLMENT_BATCH_INVENTORY_INSUFFICIENT',
    'batch delivery must fail closed when canonical Inventory is insufficient',
  );
  const afterShortage = await getDeliveryAssignment(chatId, orderId, courierActor, { batchId: third.batch.id });
  assert.equal(afterShortage.status, 'OUT_FOR_DELIVERY',
    'failed Inventory consequence must roll back the Logistics terminal transition');
  assert.equal(afterShortage.proof_json, null,
    'failed Inventory consequence must not persist batch delivery proof');
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM inventory_movements WHERE reference_type = 'fulfillment_batch' AND reference_id = ?")
    .get(third.batch.id).count, 0,
  'failed batch delivery must not leave partial Inventory movements');

  await appendInventoryMovement(chatId, {
    eventId: 'c23-restore-stock-after-shortage',
    productId: 'batch-product-kg',
    quantity: temporaryShortageQuantity,
    movementType: 'RETURN',
    locationId: String(defaultLocation.id),
    referenceType: 'test',
    referenceId: 'c23-stock-shortage',
    reason: 'C2.3 shortage regression recovery',
  });
  const deliveredBatch = await transitionDeliveryAssignment(chatId, orderId, 'DELIVERED', courierActor, {
    batchId: third.batch.id, expectedVersion: 3, idempotencyKey: 'c23-deliver-third-batch',
    proof: { type: 'photo', reference: 'test-proof://c23-batch-delivery' },
  });
  assert.equal(deliveredBatch.status, 'DELIVERED');
  assert.ok(deliveredBatch.proof_json);
  assert.equal((await listFulfillmentBatches(chatId, courierActor, { executionStatus: 'DELIVERED' }))
    .some(batch => batch.id === third.batch.id), true,
    'courier workspace must retain its own delivered batch for proof and tracking');
  const deliveredAudit = db.prepare(`
    SELECT metadata_json FROM audit_events
    WHERE action = 'delivery.assignment.batch_delivered' AND entity_id = ?
  `).get(deliveredBatch.id);
  assert.equal(JSON.parse(deliveredAudit.metadata_json).batchId, third.batch.id,
    'Batch delivery audit must preserve the exact batch lineage');
  const deliveredBatchProjection = (await getOrderFulfillmentBatches(chatId, orderId))
    .find(batch => batch.id === third.batch.id);
  assert.equal(deliveredBatchProjection.status, 'OPEN',
    'allocation state remains owned by Fulfillment Batch and is not overwritten by Logistics');
  assert.equal(deliveredBatchProjection.logisticsAssignment.status, 'DELIVERED',
    'terminal delivery is projected from the canonical Logistics assignment');
  const batchMovements = db.prepare(`
    SELECT event_id, product_id, quantity, reference_type, reference_id, metadata_json
    FROM inventory_movements
    WHERE reference_type = 'fulfillment_batch' AND reference_id = ?
  `).all(third.batch.id);
  assert.equal(batchMovements.length, 1);
  assert.equal(batchMovements[0].event_id, `fulfillment-batch-sale:${third.batch.id}:${third.batch.lines[0].id}`);
  assert.equal(batchMovements[0].product_id, 'batch-product-kg');
  assert.equal(Number(batchMovements[0].quantity), -2.25);
  const movementMetadata = JSON.parse(batchMovements[0].metadata_json);
  assert.equal(movementMetadata.batchId, third.batch.id);
  assert.equal(movementMetadata.batchLineId, third.batch.lines[0].id);
  assert.equal(movementMetadata.orderLineId, productLine.order_line_id);
  assert.equal(movementMetadata.unitCode, 'kg',
    'Inventory movement metadata must preserve the verified Catalog unit');

  const deliveredReplay = await transitionDeliveryAssignment(chatId, orderId, 'DELIVERED', courierActor, {
    batchId: third.batch.id, expectedVersion: 3, idempotencyKey: 'c23-deliver-third-batch',
    proof: { type: 'photo', reference: 'test-proof://c23-batch-delivery' },
  });
  const terminalBatchRead = await getDeliveryAssignment(chatId, orderId, courierActor, {
    batchId: third.batch.id, includeTerminal: true,
  });
  assert.equal(terminalBatchRead.status, 'DELIVERED',
    'batch-scoped operator read must retain terminal Logistics state');
  assert.equal(deliveredReplay.id, deliveredBatch.id,
    'a lost delivery response must replay the original batch assignment');
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM inventory_movements WHERE reference_type = 'fulfillment_batch' AND reference_id = ?")
    .get(third.batch.id).count, 1,
  'delivery replay must not duplicate batch-line Inventory movements');
  const parentAfterBatchDelivery = await getOrderFulfillment(chatId, orderId);
  assert.equal(parentAfterBatchDelivery.status, 'pending',
    'batch delivery must not advance parent Fulfillment status');
  assert.equal(parentAfterBatchDelivery.proof, null,
    'batch proof must not be written into parent Fulfillment proof');
  await assert.rejects(
    cancelFulfillmentBatch(chatId, orderId, third.batch.id, {
      idempotencyKey: 'c23-cancel-after-logistics-commitment', expectedVersion: 1,
    }),
    error => error.code === 'FULFILLMENT_BATCH_LOGISTICS_COMMITTED',
    'a batch allocation cannot be released after Logistics has taken responsibility',
  );
  const c23Balances = await getInventoryBalances(chatId);
  assert.equal(c23Balances.find(row => row.productId === 'batch-product-kg')?.quantity, 45.75,
    'batch delivery deducts only the exact immutable batch allocation');

  console.log('C2.2/C2.3 Fulfillment batch allocation, scoped Logistics execution, Inventory atomicity, parent isolation and tenant boundaries: PASS');
} finally {
  if (testDb) testDb.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
}
