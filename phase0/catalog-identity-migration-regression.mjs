import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import crypto from 'node:crypto';

const tempDir = await mkdtemp(join(tmpdir(), 'sellify-catalog-identity-migration-'));
const dbPath = join(tempDir, 'sellify.sqlite');
process.env.SELLIFY_DATA_DIR = tempDir;
process.env.SELLIFY_DB_PATH = dbPath;
let inspectDb;

try {
  const store = await import('../backend/lib/store-sqlite.js?catalog-identity-migration-seed');
  async function createLegacyTenant(label) {
    const user = await store.getOrCreateUserByTelegram(
      `catalog-identity-migration-${label}-${crypto.randomUUID()}`,
      `Catalog Identity Migration ${label}`,
    );
    const tenant = await store.createTenantForUser({
      userId: user.id,
      sellerName: `Legacy ${label}`,
      country: 'ET',
      currency: 'ETB',
      timezone: 'Africa/Addis_Ababa',
    });
    await store.saveCatalog(tenant.chatId, [{
      id: 'same-legacy-product-id',
      name: `Legacy Product ${label}`,
      price: 125,
      stock: 8,
      item_type: 'product',
    }], 0);
    return tenant;
  }

  const tenantA = await createLegacyTenant('A');
  const tenantB = await createLegacyTenant('B');
  const seededDb = store.getDatabaseForTests();
  const beforeA = seededDb.prepare('SELECT product_id FROM catalog_products WHERE chat_id = ?').get(tenantA.chatId);
  const beforeB = seededDb.prepare('SELECT product_id FROM catalog_products WHERE chat_id = ?').get(tenantB.chatId);
  assert.equal(beforeA.product_id, 'same-legacy-product-id');
  assert.equal(beforeB.product_id, 'same-legacy-product-id');

  // Rewind only migration 97's artifacts. This leaves a realistic schema-96
  // database with populated legacy Catalog rows for the actual migration runner.
  seededDb.exec(`
    DROP TABLE catalog_sync_state;
    DROP TABLE catalog_product_identities;
    DELETE FROM schema_migrations WHERE version = 97;
  `);
  seededDb.close();

  const recovered = await import('../backend/lib/store-sqlite.js?catalog-identity-migration-first-pass');
  inspectDb = recovered.getDatabaseForTests();
  const identities = inspectDb.prepare(`
    SELECT id, organization_id, chat_id, legacy_product_id, status
    FROM catalog_product_identities
    WHERE legacy_product_id = 'same-legacy-product-id'
    ORDER BY chat_id
  `).all();
  assert.equal(identities.length, 2, 'migration must backfill every existing tenant Catalog identity');
  assert.notEqual(identities[0].id, identities[1].id, 'equal legacy IDs in different tenants must not be merged');
  assert.equal(new Set(identities.map(row => row.organization_id)).size, 2, 'each identity must retain its canonical organization owner');
  assert.ok(identities.every(row => row.status === 'ACTIVE'));
  assert.equal(inspectDb.prepare('SELECT COUNT(*) AS count FROM catalog_products').get().count, 2,
    'migration must preserve legacy Catalog rows');
  assert.equal(inspectDb.prepare('SELECT COUNT(*) AS count FROM schema_migrations WHERE version = 97').get().count, 1);
  for (const tenant of [tenantA, tenantB]) {
    assert.equal(inspectDb.prepare('SELECT version FROM catalog_sync_state WHERE chat_id = ?').get(tenant.chatId).version, 1,
      'existing non-empty Catalogs must be initialized at version 1');
  }

  const identityB = identities.find(row => row.chat_id === tenantB.chatId);
  // Simulate interruption after table creation/backfill began but before the
  // migration version was recorded. A retry must fill a missing identity and
  // sync-state row without replacing already-backfilled identities.
  inspectDb.prepare('DELETE FROM catalog_product_identities WHERE chat_id = ? AND legacy_product_id = ?')
    .run(tenantA.chatId, 'same-legacy-product-id');
  inspectDb.prepare('DELETE FROM catalog_sync_state WHERE chat_id = ?').run(tenantA.chatId);
  inspectDb.prepare('DELETE FROM schema_migrations WHERE version = 97').run();
  inspectDb.close();
  inspectDb = null;

  const retried = await import('../backend/lib/store-sqlite.js?catalog-identity-migration-retry');
  inspectDb = retried.getDatabaseForTests();
  const identityAAfterRetry = inspectDb.prepare('SELECT * FROM catalog_product_identities WHERE chat_id = ? AND legacy_product_id = ?')
    .get(tenantA.chatId, 'same-legacy-product-id');
  const identityBAfterRetry = inspectDb.prepare('SELECT * FROM catalog_product_identities WHERE chat_id = ? AND legacy_product_id = ?')
    .get(tenantB.chatId, 'same-legacy-product-id');
  assert.ok(identityAAfterRetry, 'migration retry must backfill an identity row missing after partial progress');
  assert.equal(identityBAfterRetry.id, identityB.id, 'migration retry must preserve identities already backfilled');
  assert.equal(inspectDb.prepare('SELECT version FROM catalog_sync_state WHERE chat_id = ?').get(tenantA.chatId).version, 1,
    'migration retry must restore missing Catalog sync state');
  assert.equal(inspectDb.prepare('SELECT COUNT(*) AS count FROM schema_migrations WHERE version = 97').get().count, 1);
  assert.equal(inspectDb.prepare('SELECT COUNT(*) AS count FROM catalog_products').get().count, 2);
  console.log('Catalog identity migration 97 backfill, tenant separation and partial-retry regression: PASS');
} finally {
  if (inspectDb) inspectDb.close();
  await rm(tempDir, { recursive: true, force: true });
}
