import assert from 'node:assert/strict';

const memory = new Map();
globalThis.window = { __APP_CONFIG__: {}, addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ addEventListener() {}, removeEventListener() {} }) };
globalThis.document = {
  addEventListener() {},
  removeEventListener() {},
  getElementById() { return null; },
  documentElement: { style: { removeProperty() {}, setProperty() {} }, setAttribute() {} },
  querySelector() { return null; },
  createElement() { return { setAttribute() {}, style: {}, name: '' }; },
  head: { appendChild() {} },
};
globalThis.getComputedStyle = () => ({ getPropertyValue: () => '#fff' });
globalThis.localStorage = {
  getItem(key) { return memory.has(key) ? memory.get(key) : null; },
  setItem(key, value) { memory.set(String(key), String(value)); },
  removeItem(key) { memory.delete(String(key)); },
  clear() { memory.clear(); },
};

const { config } = await import('../app/src/state.js');
const storage = await import('../app/src/storage/json.js');
const reconciliation = await import('../app/src/products/catalog-reconciliation-storage.js');

config.chatId = 'tenant-a';
const baseProducts = [{ id: 'p1', name: 'Original', price: 100 }];
assert.equal(await reconciliation.persistAcceptedCatalogBase('tenant-a', baseProducts, 4), true);
assert.equal(await reconciliation.captureCatalogConflict(
  'tenant-a',
  [{ id: 'p1', name: 'Local edit', price: 100 }],
  [{ id: 'p1', name: 'Original', price: 120 }],
  5
), true);

const base = await storage.loadJSONAsync('ledger_catalog_base_v1:tenant-a', null);
const session = await storage.loadJSONAsync('ledger_catalog_conflict_v1:tenant-a', null);
assert.equal(await reconciliation.restoreCatalogBaseSnapshotForTenant('tenant-a', {
  tenantId: 'tenant-a', products: [{ id: 'p1', name: 'Rollback base' }], version: 3, acceptedAt: 1,
}), true);
const restoredBase = await storage.loadJSONAsync('ledger_catalog_base_v1:tenant-a', null);
assert.equal(restoredBase.version, 3);
assert.equal(restoredBase.products[0].name, 'Rollback base');
assert.equal(await reconciliation.restoreCatalogBaseSnapshotForTenant('tenant-a', base), true);
assert.equal(base.version, 4);
assert.equal(base.products[0].name, 'Original');
assert.equal(session.baseVersion, 4);
assert.equal(session.remoteVersion, 5);
assert.equal(session.localProducts[0].name, 'Local edit');
assert.equal(session.remoteProducts[0].price, 120);

config.chatId = 'tenant-b';
assert.equal(await reconciliation.persistAcceptedCatalogBase('tenant-a', baseProducts, 6), false,
  'a different active tenant must not overwrite tenant-a base state');
assert.equal(await reconciliation.captureCatalogConflict('tenant-a', [], [], 6), false,
  'a different active tenant must not overwrite tenant-a conflict state');
const unchanged = await storage.loadJSONAsync('ledger_catalog_base_v1:tenant-a', null);
assert.equal(unchanged.version, 4);

console.log('PASS: tenant-scoped accepted Catalog base and conflict session persistence/isolation');
