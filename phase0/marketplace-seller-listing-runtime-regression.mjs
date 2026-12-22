import assert from 'node:assert/strict';
import { authorize } from '../backend/lib/authorization.js';
import {
  getDatabaseForTests,
  getOrCreateUserByTelegram,
  createTenantForUser,
  requestMarketplaceSellerParticipation,
  getMarketplaceSellerParticipation,
  createMarketplaceListingDraft,
  listMarketplaceListings,
  submitMarketplaceListingDraft,
  searchMarketplaceListings,
} from '../backend/lib/store-sqlite.js';

const db = getDatabaseForTests();
const suffix = Date.now().toString(36);
const user = await getOrCreateUserByTelegram(`market_listing_${suffix}`, 'Marketplace Listing Runtime');
const tenant = await createTenantForUser({
  userId: user.id,
  sellerName: `Marketplace Listing Seller ${suffix}`,
  businessType: 'retail',
  country: 'ET',
  currency: 'ETB',
  timezone: 'Africa/Addis_Ababa',
});
const orgId = db.prepare('SELECT organization_id FROM tenants WHERE chat_id = ?').get(tenant.chatId).organization_id;
const actor = { userId: user.id, organizationId: orgId, chatId: tenant.chatId };

const participationResult = await requestMarketplaceSellerParticipation(tenant.chatId, actor);
assert.equal(participationResult.participation.status, 'PENDING_REVIEW');
assert.equal(participationResult.participation.version, 1);
const repeatedParticipation = await requestMarketplaceSellerParticipation(tenant.chatId, actor);
assert.equal(repeatedParticipation.duplicate, true);
assert.equal((await getMarketplaceSellerParticipation(tenant.chatId)).id, participationResult.participation.id);

const productId = `market-product-${suffix}`;
db.prepare(`INSERT INTO catalog_products
  (chat_id, product_id, product_json, price_minor, stock, marketplace_listed, updated_at, stock_revision, currency)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    tenant.chatId, productId,
    JSON.stringify({ id: productId, name: 'Coffee Beans', item_type: 'product', category: 'Coffee' }),
    12500, 20, 0, new Date().toISOString(), 0, 'ETB'
  );

const draftResult = await createMarketplaceListingDraft(tenant.chatId, {
  targetType: 'CATALOG_PRODUCT',
  targetId: productId,
  idempotencyKey: `create-${suffix}`,
}, actor);
assert.equal(draftResult.listing.status, 'DRAFT');
assert.equal(draftResult.listing.targetId, productId);
assert.equal(draftResult.listing.version, 1);

const replay = await createMarketplaceListingDraft(tenant.chatId, {
  targetType: 'CATALOG_PRODUCT',
  targetId: productId,
  idempotencyKey: `create-${suffix}`,
}, actor);
assert.equal(replay.duplicate, true);
assert.equal(replay.listing.id, draftResult.listing.id);

await assert.rejects(
  () => createMarketplaceListingDraft(tenant.chatId, {
    targetType: 'CATALOG_SERVICE',
    targetId: productId,
    idempotencyKey: `wrong-type-${suffix}`,
  }, actor),
  error => error.code === 'MARKETPLACE_LISTING_TARGET_TYPE_MISMATCH'
);

const submitted = await submitMarketplaceListingDraft(tenant.chatId, draftResult.listing.id, {
  expectedVersion: 1,
  idempotencyKey: `submit-${suffix}`,
}, actor);
assert.equal(submitted.listing.status, 'PENDING_REVIEW');
assert.equal(submitted.listing.version, 2);
const submittedReplay = await submitMarketplaceListingDraft(tenant.chatId, draftResult.listing.id, {
  expectedVersion: 1,
  idempotencyKey: `submit-${suffix}`,
}, actor);
assert.equal(submittedReplay.duplicate, true);
assert.equal(submittedReplay.listing.version, 2);
await assert.rejects(
  () => submitMarketplaceListingDraft(tenant.chatId, draftResult.listing.id, {
    expectedVersion: 1,
    idempotencyKey: `stale-submit-${suffix}`,
  }, actor),
  error => error.code === 'MARKETPLACE_LISTING_VERSION_CONFLICT'
);
await assert.rejects(
  () => createMarketplaceListingDraft(tenant.chatId, {
    targetType: 'CATALOG_PRODUCT',
    targetId: productId,
    idempotencyKey: `second-listing-${suffix}`,
  }, actor),
  error => error.code === 'MARKETPLACE_LISTING_ALREADY_EXISTS'
);

const visibleDrafts = await listMarketplaceListings(tenant.chatId, { status: 'PENDING_REVIEW' });
assert.ok(visibleDrafts.some(item => item.id === draftResult.listing.id));
// Pending review must not leak into the public Marketplace projection.
const publicRows = await searchMarketplaceListings();
assert.equal(publicRows.some(row => row.seller_id === tenant.chatId && row.item_id === productId), false);

const sellerAdmin = { ...actor, role: 'marketplace_seller_admin', roles: ['marketplace_seller_admin'] };
const sellerStaff = { ...actor, role: 'marketplace_seller_staff', roles: ['marketplace_seller_staff'] };
assert.equal(authorize(sellerAdmin, orgId, null, 'marketplace_listings', 'marketplace:listings:create'), 'ALLOW');
assert.equal(authorize(sellerAdmin, orgId, null, 'marketplace_listings', 'marketplace:listings:submit'), 'ALLOW');
assert.equal(authorize(sellerStaff, orgId, null, 'marketplace_listings', 'marketplace:listings:create'), 'ALLOW');
assert.equal(authorize(sellerStaff, orgId, null, 'marketplace_listings', 'marketplace:listings:submit'), 'DENY');
assert.equal(authorize(sellerStaff, orgId, null, 'payments', 'payments:manage'), 'DENY');

console.log('Marketplace seller participation and Listing runtime regression: PASS');
