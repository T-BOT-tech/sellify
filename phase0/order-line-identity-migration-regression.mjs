import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import crypto from 'node:crypto';

const tempDir = await mkdtemp(join(tmpdir(), 'sellify-order-line-identity-migration-'));
process.env.SELLIFY_DATA_DIR = tempDir;
process.env.SELLIFY_DB_PATH = join(tempDir, 'sellify.sqlite');
let inspectDb;

try {
  const seed = await import('../backend/lib/store-sqlite.js?order-line-identity-seed');
  const user = await seed.getOrCreateUserByTelegram(
    'order-line-identity-' + crypto.randomUUID(),
    'Order Line Identity Migration',
  );
  const tenant = await seed.createTenantForUser({
    userId: user.id,
    sellerName: 'Order Line Identity Migration',
    country: 'ET',
    currency: 'ETB',
    timezone: 'Africa/Addis_Ababa',
  });
  await seed.saveCatalog(tenant.chatId, [{
    id: 'legacy-line-product',
    name: 'Legacy Line Product',
    price: 100,
    stock: 10,
    item_type: 'product',
  }], 0);
  const [synced] = await seed.saveQueuedOrders(tenant.chatId, [{
    id: 'legacy-order-local',
    currency: 'ETB',
    items: [{ item_id: 'legacy-line-product', name: 'Legacy Line Product', price: 100, qty: 1, currency: 'ETB' }],
  }]);
  assert.equal(synced.status, 'synced');
  const seededDb = seed.getDatabaseForTests();
  inspectDb = seededDb;
  const orderRow = seededDb.prepare('SELECT * FROM orders WHERE chat_id = ? AND server_order_id = ?')
    .get(tenant.chatId, synced.order_id);
  assert.ok(orderRow);

  // Simulate a pre-C2 accepted Order: two indistinguishable lines, no embedded
  // line IDs and no sidecar. The original Order JSON must remain byte-for-byte
  // unchanged when the migration later attaches read-time identities.
  const legacyOrder = JSON.parse(orderRow.order_json);
  const legacyLine = { ...legacyOrder.items[0] };
  delete legacyLine.order_line_id;
  delete legacyLine.catalog_item_type;
  legacyOrder.items = [{ ...legacyLine }, { ...legacyLine }];
  const legacyJson = JSON.stringify(legacyOrder);
  seededDb.prepare('UPDATE orders SET order_json = ? WHERE chat_id = ? AND server_order_id = ?')
    .run(legacyJson, tenant.chatId, synced.order_id);
  seededDb.exec('DROP TABLE order_line_identity_map');
  seededDb.prepare('DELETE FROM schema_migrations WHERE version IN (99, 100)').run();
  seededDb.close();
  inspectDb = null;

  const firstPass = await import('../backend/lib/store-sqlite.js?order-line-identity-first-pass');
  inspectDb = firstPass.getDatabaseForTests();
  const firstOrders = await firstPass.getOrders(tenant.chatId);
  const firstOrder = firstOrders.find(order => order.server_order_id === synced.order_id || order.order_id === synced.order_id || order.id === 'legacy-order-local');
  assert.ok(firstOrder, 'legacy Order must remain readable after sidecar migration');
  assert.equal(firstOrder.items.length, 2);
  const firstIds = firstOrder.items.map(item => item.order_line_id);
  assert.ok(firstIds.every(Boolean), 'every legacy line must receive a read-time identity');
  assert.equal(new Set(firstIds).size, 2, 'identical Catalog lines must receive distinct Order-line IDs');

  const firstMappings = inspectDb.prepare(`
    SELECT line_index, order_line_id, item_signature
    FROM order_line_identity_map
    WHERE chat_id = ? AND server_order_id = ?
    ORDER BY line_index
  `).all(tenant.chatId, synced.order_id);
  assert.equal(firstMappings.length, 2);
  assert.equal(inspectDb.prepare('SELECT COUNT(*) AS count FROM schema_migrations WHERE version = 99').get().count, 1);
  assert.equal(inspectDb.prepare('SELECT COUNT(*) AS count FROM schema_migrations WHERE version = 100').get().count, 1);
  assert.equal(
    inspectDb.prepare('SELECT order_json FROM orders WHERE chat_id = ? AND server_order_id = ?').get(tenant.chatId, synced.order_id).order_json,
    legacyJson,
    'migration must not rewrite historical accepted Order JSON',
  );

  // Simulate interruption after one sidecar row was committed but before the
  // backfill marker. Retry must retain that identity and fill only the gap.
  inspectDb.prepare('DELETE FROM order_line_identity_map WHERE chat_id = ? AND server_order_id = ? AND line_index = 1')
    .run(tenant.chatId, synced.order_id);
  inspectDb.prepare('DELETE FROM schema_migrations WHERE version = 100').run();
  inspectDb.close();
  inspectDb = null;

  const retried = await import('../backend/lib/store-sqlite.js?order-line-identity-retry');
  inspectDb = retried.getDatabaseForTests();
  const retriedOrder = (await retried.getOrders(tenant.chatId))
    .find(order => order.server_order_id === synced.order_id || order.order_id === synced.order_id || order.id === 'legacy-order-local');
  const retriedIds = retriedOrder.items.map(item => item.order_line_id);
  assert.equal(retriedIds[0], firstIds[0], 'backfill retry must preserve identities already committed');
  assert.ok(retriedIds[1] && retriedIds[1] !== firstIds[0], 'backfill retry must generate a distinct identity for the missing sidecar row');
  assert.equal(new Set(retriedIds).size, 2, 'retry must leave all legacy Order lines with distinct identities');
  assert.equal(inspectDb.prepare('SELECT COUNT(*) AS count FROM order_line_identity_map WHERE chat_id = ? AND server_order_id = ?')
    .get(tenant.chatId, synced.order_id).count, 2);
  assert.equal(inspectDb.prepare('SELECT COUNT(*) AS count FROM schema_migrations WHERE version = 100').get().count, 1);
  assert.equal(
    inspectDb.prepare('SELECT order_json FROM orders WHERE chat_id = ? AND server_order_id = ?').get(tenant.chatId, synced.order_id).order_json,
    legacyJson,
    'retry must also leave historical Order JSON untouched',
  );

  // A sidecar identity must not attach if the historical line signature later
  // changes unexpectedly; read projection fails closed instead of mislinking.
  const changedOrder = JSON.parse(legacyJson);
  changedOrder.items[1].qty = 2;
  inspectDb.prepare('UPDATE orders SET order_json = ? WHERE chat_id = ? AND server_order_id = ?')
    .run(JSON.stringify(changedOrder), tenant.chatId, synced.order_id);
  const changedProjection = (await retried.getOrders(tenant.chatId))
    .find(order => order.server_order_id === synced.order_id || order.order_id === synced.order_id || order.id === 'legacy-order-local');
  assert.ok(changedProjection.items[0].order_line_id);
  assert.equal(changedProjection.items[1].order_line_id, undefined,
    'a changed line signature must not inherit the old sidecar identity');

  console.log('Legacy Order-line identity migration 99/100, immutable JSON, retry and signature fail-closed regression: PASS');
} finally {
  if (inspectDb) inspectDb.close();
  await rm(tempDir, { recursive: true, force: true });
}
