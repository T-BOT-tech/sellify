import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { chromium } from 'playwright';

const HOST = '127.0.0.1';
async function reservePort() {
  const server = createServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, HOST, resolve); });
  const port = server.address().port;
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return port;
}
async function waitForServer(url, child) {
  for (let i = 0; i < 100; i += 1) {
    if (child.exitCode !== null) throw new Error('Sellify dev server exited before browser test');
    try { if ((await fetch(url)).status === 200) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Sellify dev server did not become ready');
}

const port = await reservePort();
const baseUrl = `http://${HOST}:${port}`;
const child = spawn(process.execPath, ['app/dev-server.mjs'], {
  cwd: process.cwd(), env: { ...process.env, HOST, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'],
});
let browser;
try {
  await waitForServer(baseUrl, child);
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.stack || error.message));
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.readyState === 'complete');

  const first = await page.evaluate(async () => {
    const state = await import('/src/state.js');
    const storage = await import('/src/storage/json.js');
    const constants = await import('/src/constants.js');
    const reconciliationStorage = await import('/src/products/catalog-reconciliation-storage.js');
    const reconciliationUi = await import('/src/products/catalog-reconciliation-ui.js');
    const catalog = await import('/src/products/catalog.js');
    const tenantId = 'browser-reconcile-tenant-a';
    state.setConfig({ ...state.config, chatId: tenantId, syncUrl: 'http://127.0.0.1:9' });
    await storage.saveJSONAsync(constants.STORAGE_KEYS.config, state.config);
    const base = [{ id: 'p-1', name: 'Coffee', category: 'Beans', price: 100, stock: 10 }];
    const local = [{ id: 'p-1', name: 'Coffee', category: 'Specialty beans', price: 100, stock: 10 }];
    const remote = [{ id: 'p-1', name: 'Coffee', category: 'Roasted beans', price: 100, stock: 10 }];
    state.setProducts(local);
    await storage.saveJSONAsync(constants.STORAGE_KEYS.products, local);
    await reconciliationStorage.persistAcceptedCatalogBase(tenantId, base, 4);
    await reconciliationStorage.captureCatalogConflict(tenantId, local, remote, 5);
    const opened = await reconciliationUi.openCatalogReconciliationForTenant(tenantId);
    return { opened, tenantId, version: catalog.getCatalogVersion() };
  });
  assert.equal(first.opened, true, 'durable conflict session must open in the real browser UI');
  await page.getByRole('dialog', { name: 'Resolve Catalog changes' }).waitFor({ state: 'visible' });
  await page.getByText('Specialty beans', { exact: true }).waitFor();
  await page.getByText('Roasted beans', { exact: true }).waitFor();
  assert.equal(await page.locator('#catalogReconciliationApply').isDisabled(), true,
    'Apply must remain disabled until an explicit choice is made');

  await page.getByLabel('Keep my device value').check();
  assert.equal(await page.locator('#catalogReconciliationApply').isDisabled(), false,
    'an explicit field choice must enable Apply');
  await page.getByRole('button', { name: 'Close — keep pending edits' }).click();
  assert.equal(await page.getByRole('dialog', { name: 'Resolve Catalog changes' }).isVisible(), false,
    'closing the dialog must not apply or discard pending edits');

  // Reload the actual browser page, then reopen from the durable IndexedDB
  // conflict record under the restored tenant context.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.evaluate(async () => {
    const state = await import('/src/state.js');
    const ui = await import('/src/products/catalog-reconciliation-ui.js');
    state.setConfig({ ...state.config, chatId: 'browser-reconcile-tenant-a', syncUrl: 'http://127.0.0.1:9' });
    await ui.openCatalogReconciliationForTenant('browser-reconcile-tenant-a');
  });
  await page.getByRole('dialog', { name: 'Resolve Catalog changes' }).waitFor({ state: 'visible' });
  await page.getByLabel('Keep my device value').check();
  await page.getByRole('button', { name: 'Apply resolved changes' }).click();
  await page.getByText('Catalog conflicts resolved and saved locally. Sync the merged changes when ready.').waitFor().catch(() => {});
  const applied = await page.evaluate(async () => {
    const state = await import('/src/state.js');
    const storage = await import('/src/storage/json.js');
    const constants = await import('/src/constants.js');
    const catalog = await import('/src/products/catalog.js');
    const records = await storage.loadJSONAsync(constants.STORAGE_KEYS.products, []);
    return { products: records, version: catalog.getCatalogVersion(), dirty: catalog.isCatalogDirty(), memory: state.products };
  });
  assert.equal(applied.products[0].category, 'Specialty beans', 'explicit local choice must be durably applied');
  assert.equal(applied.version, 5, 'resolved local Catalog must carry the current remote version');
  assert.equal(applied.dirty, true, 'resolved changes must remain pending for separately initiated sync');
  assert.equal(applied.memory[0].category, 'Specialty beans', 'memory and durable Catalog must agree');

  // Exercise the actual syncCatalog() 409 branch, including its follow-up
  // remote GET and durable conflict capture, through browser HTTP responses.
  await page.evaluate(async () => {
    const state = await import('/src/state.js');
    const storage = await import('/src/storage/json.js');
    const constants = await import('/src/constants.js');
    const reconciliationStorage = await import('/src/products/catalog-reconciliation-storage.js');
    const sync = await import('/src/sync/catalog.js');
    const tenantId = 'browser-reconcile-tenant-a';
    const base = [{ id: 'p-1', name: 'Coffee', category: 'Specialty beans', price: 100, stock: 10 }];
    const local = [{ ...base[0], category: 'Single-origin coffee' }];
    state.setConfig({ ...state.config, chatId: tenantId, syncUrl: 'http://catalog.test' });
    state.setProducts(local);
    await storage.saveJSONAsync(constants.STORAGE_KEYS.products, local);
    await reconciliationStorage.persistAcceptedCatalogBase(tenantId, base, 5);
    window.fetch = async (url, options = {}) => {
      if (options.method === 'POST') {
        return new Response(JSON.stringify({ code: 'CATALOG_VERSION_CONFLICT' }), {
          status: 409, headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({
        products: [{ id: 'p-1', name: 'Coffee', category: 'Roasted specialty beans', price: 100, stock: 10 }],
        catalogVersion: 6,
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    await sync.syncCatalog();
  });
  await page.getByRole('dialog', { name: 'Resolve Catalog changes' }).waitFor({ state: 'visible' });
  await page.getByText('Single-origin coffee', { exact: true }).waitFor();
  await page.getByText('Roasted specialty beans', { exact: true }).waitFor();
  const capturedConflict = await page.evaluate(async () => {
    const storage = await import('/src/products/catalog-reconciliation-storage.js');
    return storage.loadCatalogConflictSessionForTenant('browser-reconcile-tenant-a');
  });
  assert.equal(capturedConflict.remoteVersion, 6,
    'a real sync 409 must fetch and durably capture the current server Catalog version');
  await page.getByRole('button', { name: 'Close — keep pending edits' }).click();

  // Unknown outcome recovery: the first POST commits remotely but its
  // response is lost. A retry with the old version receives 409, fetches the
  // committed snapshot, and lets the user accept it without a duplicate POST.
  const retryJourney = await page.evaluate(async () => {
    const state = await import('/src/state.js');
    const storage = await import('/src/storage/json.js');
    const constants = await import('/src/constants.js');
    const reconciliationStorage = await import('/src/products/catalog-reconciliation-storage.js');
    const catalog = await import('/src/products/catalog.js');
    const sync = await import('/src/sync/catalog.js');
    const tenantId = 'browser-reconcile-tenant-a';
    const base = [{ id: 'p-1', name: 'Coffee', category: 'Roasted specialty beans', price: 100, stock: 10 }];
    const committed = [{ ...base[0], category: 'Single-origin roasted coffee' }];
    state.setConfig({ ...state.config, chatId: tenantId, syncUrl: 'http://catalog.test' });
    state.setProducts(committed);
    await storage.saveJSONAsync(constants.STORAGE_KEYS.products, committed);
    await reconciliationStorage.persistAcceptedCatalogBase(tenantId, base, 6);
    await catalog.persistCatalogVersionForTenant(tenantId, 6);
    catalog.setCatalogVersion(6);
    await catalog.markCatalogDirty();
    let postCount = 0;
    window.fetch = async (url, options = {}) => {
      if (options.method === 'POST') {
        postCount += 1;
        if (postCount === 1) throw new TypeError('response lost after server commit');
        return new Response(JSON.stringify({ code: 'CATALOG_VERSION_CONFLICT' }), {
          status: 409, headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ products: committed, catalogVersion: 7 }), {
        status: 200, headers: { 'Content-Type': 'application/json' },
      });
    };
    await sync.syncCatalog();
    const firstAttemptCount = postCount;
    await sync.syncCatalog();
    return { firstAttemptCount, postCount };
  });
  assert.equal(retryJourney.firstAttemptCount, 1, 'the first attempt must model one committed request with a lost response');
  assert.equal(retryJourney.postCount, 2, 'reconciliation retry must not issue a third Catalog write');
  await page.getByRole('dialog', { name: 'Resolve Catalog changes' }).waitFor({ state: 'visible' });
  await page.getByRole('button', { name: 'Accept merged Catalog' }).click();
  const retryAccepted = await page.evaluate(async () => {
    const state = await import('/src/state.js');
    const catalog = await import('/src/products/catalog.js');
    return { category: state.products[0].category, version: catalog.getCatalogVersion(), dirty: catalog.isCatalogDirty() };
  });
  assert.equal(retryAccepted.category, 'Single-origin roasted coffee');
  assert.equal(retryAccepted.version, 7, 'accepted replay must adopt the server-confirmed version');
  assert.equal(retryAccepted.dirty, true, 'accepted replay remains pending until a separately initiated sync');
  assert.equal(retryJourney.postCount, 2, 'accepting reconciliation must not silently resubmit the Catalog');

  // Inventory conflicts require a fresh, correctly scoped Inventory response.
  await page.evaluate(async () => {
    const state = await import('/src/state.js');
    const reconciliationStorage = await import('/src/products/catalog-reconciliation-storage.js');
    const ui = await import('/src/products/catalog-reconciliation-ui.js');
    const tenantId = 'browser-reconcile-tenant-a';
    state.setConfig({ ...state.config, chatId: tenantId, organizationId: 'org-a', locationId: 'location-a', sessionToken: 'session-a', syncUrl: 'http://inventory.test' });
    const base = [{ id: 'p-1', name: 'Coffee', category: 'Beans', price: 100, stock: 10 }];
    const local = [{ ...base[0], stock: 8 }];
    const remote = [{ ...base[0], stock: 9 }];
    state.setProducts(local);
    await reconciliationStorage.persistAcceptedCatalogBase(tenantId, base, 5);
    await reconciliationStorage.captureCatalogConflict(tenantId, local, remote, 6);
    await ui.openCatalogReconciliationForTenant(tenantId);
    window.inventoryPostCount = 0;
    window.fetch = async (url, options = {}) => {
      if (options.method === 'POST') window.inventoryPostCount += 1;
      return new Response(JSON.stringify({ balances: [{ productId: 'p-1', locationId: 'location-a', quantity: 7 }] }), {
        status: 200, headers: { 'Content-Type': 'application/json' },
      });
    };
  });
  await page.getByRole('dialog', { name: 'Resolve Catalog changes' }).waitFor({ state: 'visible' });
  await page.getByText(/Inventory-managed value\. Refresh the active business and location/).waitFor();
  assert.equal(await page.locator('#catalogReconciliationApply').isDisabled(), true,
    'Catalog must not resolve Inventory-authority stock conflicts before refresh');
  await page.getByRole('button', { name: 'Refresh Inventory', exact: true }).click();
  await page.getByText(/Inventory refresh confirmed for this business and location/).waitFor();
  assert.equal(await page.locator('#catalogReconciliationApply').isDisabled(), false,
    'a fresh scoped Inventory response enables explicit acceptance of the server Catalog revision');
  await page.getByRole('button', { name: 'Apply resolved changes' }).click();
  const inventoryAccepted = await page.evaluate(async () => {
    const state = await import('/src/state.js');
    const catalog = await import('/src/products/catalog.js');
    return { stock: state.products[0].stock, dirty: catalog.isCatalogDirty(), postCount: window.inventoryPostCount };
  });
  assert.equal(inventoryAccepted.stock, 9, 'Catalog accepts the current server Catalog compatibility projection');
  assert.equal(inventoryAccepted.dirty, true, 'Inventory refresh does not sync or clear pending Catalog work');
  assert.equal(inventoryAccepted.postCount, 0, 'Inventory refresh must not issue a Catalog write');

  // Failed and malformed refreshes cannot authorize resolution.
  await page.evaluate(async () => {
    const state = await import('/src/state.js');
    const storage = await import('/src/products/catalog-reconciliation-storage.js');
    const ui = await import('/src/products/catalog-reconciliation-ui.js');
    const tenantId = 'browser-reconcile-tenant-a';
    state.setConfig({ ...state.config, chatId: tenantId, organizationId: 'org-a', locationId: 'location-a', sessionToken: 'session-a', syncUrl: 'http://inventory.test' });
    const base = [{ id: 'p-1', name: 'Coffee', price: 100, stock: 9 }];
    state.setProducts([{ ...base[0], stock: 8 }]);
    await storage.persistAcceptedCatalogBase(tenantId, base, 6);
    await storage.captureCatalogConflict(tenantId, [{ ...base[0], stock: 8 }], [{ ...base[0], stock: 10 }], 7);
    await ui.openCatalogReconciliationForTenant(tenantId);
    window.fetch = async () => new Response(JSON.stringify({ error: 'unavailable' }), { status: 503 });
  });
  await page.getByRole('button', { name: 'Refresh Inventory', exact: true }).click();
  // The mocked 503 response is immediate, so the transient REFRESHING state
  // may be gone before Playwright's next poll; assert the durable failure state.
  await page.getByText(/did not confirm a fresh balance response/).waitFor();
  assert.equal(await page.locator('#catalogReconciliationApply').isDisabled(), true,
    'failed Inventory refresh must keep Catalog reconciliation blocked');
  await page.evaluate(() => {
    window.fetch = async () => new Response(JSON.stringify({ balances: 'malformed' }), { status: 200 });
  });
  await page.getByRole('button', { name: 'Refresh Inventory', exact: true }).click();
  await page.getByText(/did not confirm a fresh balance response/).waitFor();
  assert.equal(await page.locator('#catalogReconciliationApply').isDisabled(), true,
    'malformed Inventory response must not be treated as fresh');

  // A late response after a tenant switch must not authorize the old tenant.
  await page.evaluate(async () => {
    const state = await import('/src/state.js');
    const storage = await import('/src/products/catalog-reconciliation-storage.js');
    const ui = await import('/src/products/catalog-reconciliation-ui.js');
    const tenantId = 'browser-reconcile-tenant-a';
    const base = [{ id: 'p-1', name: 'Coffee', price: 100, stock: 9 }];
    const local = [{ ...base[0], stock: 8 }];
    state.setConfig({ ...state.config, chatId: tenantId, organizationId: 'org-a', locationId: 'location-a', sessionToken: 'session-a', syncUrl: 'http://inventory.test' });
    state.setProducts(local);
    await storage.persistAcceptedCatalogBase(tenantId, base, 7);
    await storage.captureCatalogConflict(tenantId, local, [{ ...base[0], stock: 11 }], 8);
    await ui.openCatalogReconciliationForTenant(tenantId);
    window.resolveInventoryRefresh = null;
    window.fetch = async () => new Promise(resolve => { window.resolveInventoryRefresh = resolve; });
  });
  await page.getByRole('button', { name: 'Refresh Inventory', exact: true }).click();
  await page.getByText('Refreshing Inventory balances…').waitFor();
  await page.evaluate(async () => {
    const state = await import('/src/state.js');
    state.setConfig({ ...state.config, chatId: 'browser-reconcile-tenant-b', organizationId: 'org-b', locationId: 'location-b', sessionToken: 'session-b' });
    window.resolveInventoryRefresh?.(new Response(JSON.stringify({ balances: [{ productId: 'p-1', locationId: 'location-a', quantity: 12 }] }), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    }));
  });
  await page.getByText(/Business, location or session changed during refresh/).waitFor();
  assert.equal(await page.locator('#catalogReconciliationApply').isDisabled(), true,
    'a late response from a prior tenant must not authorize reconciliation');

  const isolation = await page.evaluate(async () => {
    const state = await import('/src/state.js');
    const storage = await import('/src/products/catalog-reconciliation-storage.js');
    state.setConfig({ ...state.config, chatId: 'browser-reconcile-tenant-b' });
    return {
      base: await storage.loadCatalogBaseSnapshotForTenant('browser-reconcile-tenant-a'),
      conflict: await storage.loadCatalogConflictSessionForTenant('browser-reconcile-tenant-a'),
    };
  });
  assert.equal(isolation.base, null, 'a different active tenant must not read the prior tenant base snapshot');
  assert.equal(isolation.conflict, null, 'a different active tenant must not read the prior tenant conflict session');
  assert.deepEqual(pageErrors, [], 'browser reconciliation journey must not throw uncaught exceptions');
  console.log('Catalog reconciliation browser regression: PASS');
} finally {
  await browser?.close().catch(() => {});
  child.kill('SIGTERM');
  await Promise.race([new Promise(resolve => child.once('exit', resolve)), new Promise(resolve => setTimeout(resolve, 3000))]);
  if (child.exitCode === null) child.kill('SIGKILL');
}
