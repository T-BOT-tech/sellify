import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { marketplaceOrganizationDiscoveryProvider } from '../backend/lib/discovery/marketplace-organization-provider.js';

const tempDir = await mkdtemp(path.join(os.tmpdir(), 'sellify-catalog-identity-'));
process.env.SELLIFY_DATA_DIR = tempDir;
process.env.SELLIFY_DB_PATH = path.join(tempDir, 'catalog-identity.sqlite');

try {
  const store = await import('../backend/lib/store-sqlite.js');
  const db = store.getDatabaseForTests();

  async function createTenant(label) {
    const user = await store.getOrCreateUserByTelegram(`catalog-identity-${label}-${crypto.randomUUID()}`, label);
    const tenant = await store.createTenantForUser({
      userId: user.id,
      sellerName: `Catalog Identity ${label}`,
      country: 'ET',
      currency: 'ETB',
      timezone: 'Africa/Addis_Ababa',
    });
    const row = db.prepare('SELECT organization_id FROM tenants WHERE chat_id = ?').get(tenant.chatId);
    assert.ok(row?.organization_id, 'tenant must have a canonical organization');
    return { ...tenant, userId: user.id, organizationId: row.organization_id };
  }

  const seller = await createTenant('seller-a');
  const initial = await store.getCatalog(seller.chatId);
  assert.equal(initial.catalogVersion, 0);
  assert.deepEqual(initial.products, []);

  const first = await store.saveCatalog(seller.chatId, [{
    id: 'legacy-coffee-001',
    name: 'Coffee',
    price: 250,
    stock: 10,
    marketplace_listed: true,
  }], initial.catalogVersion);
  assert.equal(first.length, 1);
  assert.equal((await store.getCatalog(seller.chatId)).catalogVersion, 1);
  const visibleSeller = await marketplaceOrganizationDiscoveryProvider.search({ search: 'Catalog Identity seller-a' });
  assert.ok(visibleSeller.some(row => row.id === seller.organizationId),
    'a seller with an active Marketplace listing must be discoverable');

  await assert.rejects(
    store.saveCatalog(seller.chatId, [
      { id: 'duplicate-id', name: 'First', price: 100 },
      { id: 'duplicate-id', name: 'Second', price: 200 },
    ], 1),
    error => error?.code === 'CATALOG_DUPLICATE_PRODUCT_ID',
    'a snapshot cannot ambiguously bind one legacy identity twice',
  );

  const identity = db.prepare(`
    SELECT id, organization_id, chat_id, legacy_product_id, status
    FROM catalog_product_identities
    WHERE chat_id = ? AND legacy_product_id = ?
  `).get(seller.chatId, 'legacy-coffee-001');
  assert.ok(identity?.id);
  assert.equal(identity.organization_id, seller.organizationId);
  assert.equal(identity.status, 'ACTIVE');

  await store.saveCatalog(seller.chatId, [{
    id: 'legacy-coffee-001',
    name: 'Coffee — washed',
    price: 275,
    stock: 10,
    stock_revision: 0,
    marketplace_listed: true,
  }], 1);
  const updatedIdentity = db.prepare('SELECT id FROM catalog_product_identities WHERE chat_id = ? AND legacy_product_id = ?')
    .get(seller.chatId, 'legacy-coffee-001');
  assert.equal(updatedIdentity.id, identity.id, 'editing a product must preserve its stable identity');

  await assert.rejects(
    store.saveCatalog(seller.chatId, [{
      id: 'legacy-coffee-001',
      name: 'Stale Coffee',
      price: 1,
      stock: 10,
      stock_revision: 0,
    }], 1),
    error => error?.code === 'CATALOG_VERSION_CONFLICT',
    'stale full snapshots must not overwrite newer descriptive changes',
  );
  assert.equal((await store.getCatalog(seller.chatId)).products[0].name, 'Coffee — washed');

  await assert.rejects(
    store.saveCatalog(seller.chatId, [{
      id: 'legacy-coffee-001', name: 'Legacy Client Update', price: 280, stock: 10,
    }], null),
    error => error?.code === 'CATALOG_VERSION_REQUIRED',
    'legacy clients cannot replace a non-empty catalog without a version',
  );

  await store.saveCatalog(seller.chatId, [], 2);
  const retired = db.prepare(`
    SELECT status, retired_at FROM catalog_product_identities
    WHERE chat_id = ? AND legacy_product_id = ?
  `).get(seller.chatId, 'legacy-coffee-001');
  assert.equal(retired.status, 'RETIRED');
  assert.ok(retired.retired_at);
  assert.equal((await store.getCatalog(seller.chatId)).products.length, 0);
  const retainedRow = db.prepare('SELECT marketplace_listed FROM catalog_products WHERE chat_id = ? AND product_id = ?')
    .get(seller.chatId, 'legacy-coffee-001');
  assert.equal(retainedRow.marketplace_listed, 0, 'retirement must unpublish but retain the historical Catalog row');
  const publicListings = await store.searchMarketplaceListings();
  assert.ok(!publicListings.some(row => row.seller_id === seller.chatId && row.item_id === 'legacy-coffee-001'),
    'retired Catalog identities must disappear from public Marketplace discovery');
  const retiredSeller = await marketplaceOrganizationDiscoveryProvider.search({ search: 'Catalog Identity seller-a' });
  assert.ok(!retiredSeller.some(row => row.id === seller.organizationId),
    'a seller whose only Marketplace Catalog identity is retired must disappear from seller discovery');
  await assert.rejects(
    store.createMarketplaceOrder({
      buyer_id: 'catalog-identity-retirement-buyer',
      items: [{ seller_id: seller.chatId, item_id: 'legacy-coffee-001', qty: 1 }],
      idempotency_key: 'catalog-identity-retired-checkout',
    }),
    error => error?.statusCode === 409,
    'retired Catalog identities must not be accepted by new Marketplace checkout',
  );
  const supplierActor = {
    userId: seller.userId,
    role: 'owner',
    organizationId: seller.organizationId,
    chatId: seller.chatId,
  };
  await store.setProcurementSupplierParticipation(seller.chatId, { status: 'ACTIVE', discoverable: true }, supplierActor);
  await store.upsertSupplierNetworkProfile(seller.chatId, {
    displayName: 'Retired Catalog Supplier',
    description: 'Supplier profile used to verify retired Catalog exclusion',
    visibility: 'PUBLIC',
    status: 'PUBLISHED',
  }, supplierActor);
  await assert.rejects(
    store.upsertSupplierNetworkCatalogListing(seller.chatId, {
      productId: 'legacy-coffee-001',
      supplierSku: 'RETIRED-SKU',
      description: 'Must not bind a retired Catalog identity',
    }, supplierActor),
    error => error?.code === 'PRODUCT_NOT_FOUND',
    'Supplier Network cannot create new listings against retired Catalog identities',
  );
  const integration = await store.getSupplierNetworkMarketplaceIntegration(
    seller.chatId, seller.organizationId, supplierActor,
  );
  assert.equal(integration.marketplace.listingCount, 0,
    'Supplier Network integration must not expose retired Catalog items as Marketplace presence');

  const retirementAudit = db.prepare(`
    SELECT metadata_json FROM audit_events
    WHERE chat_id = ? AND action = 'catalog.replaced' AND entity_type = 'catalog'
    ORDER BY id DESC LIMIT 1
  `).get(seller.chatId);
  assert.ok(JSON.parse(retirementAudit.metadata_json).retiredProductIds.includes('legacy-coffee-001'),
    'the immutable Catalog audit record must identify every product retired by the snapshot');

  await assert.rejects(
    store.saveCatalog(seller.chatId, [{
      id: 'legacy-coffee-001', name: 'Reused ID', price: 100, stock: 1,
    }], 3),
    error => error?.code === 'CATALOG_PRODUCT_ID_RETIRED',
    'retired legacy IDs must never be rebound to a different product',
  );

  const secondSeller = await createTenant('seller-b');
  await store.saveCatalog(secondSeller.chatId, [{
    id: 'legacy-coffee-001', name: 'Different Seller Coffee', price: 300, stock: 2,
  }], 0);
  const secondIdentity = db.prepare('SELECT id, organization_id FROM catalog_product_identities WHERE chat_id = ? AND legacy_product_id = ?')
    .get(secondSeller.chatId, 'legacy-coffee-001');
  assert.notEqual(secondIdentity.id, identity.id, 'same legacy ID in another tenant must not be implicitly merged');
  assert.equal(secondIdentity.organization_id, secondSeller.organizationId);

  console.log('Catalog identity foundation regression: PASS');
} finally {
  await rm(tempDir, { recursive: true, force: true });
}
