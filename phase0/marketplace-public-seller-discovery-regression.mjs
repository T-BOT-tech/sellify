import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { discoverUnified } from '../backend/lib/discovery/index.js';
import {
  getDatabaseForTests,
  createTenantForUser,
  getOrCreateUserByTelegram,
} from '../backend/lib/store-sqlite.js';

const suffix = Date.now().toString(36);
const user = await getOrCreateUserByTelegram('marketplace_public_discovery_' + suffix, 'Public discovery regression');
const tenant = await createTenantForUser({
  userId: user.id,
  sellerName: 'Public Seller ' + suffix,
  businessType: 'retail',
  country: 'ET',
  currency: 'ETB',
  timezone: 'Africa/Addis_Ababa',
});
const db = getDatabaseForTests();
const organizationId = db.prepare('SELECT organization_id FROM tenants WHERE chat_id=?').get(tenant.chatId).organization_id;
const productId = 'public_discovery_' + suffix;
db.prepare('INSERT INTO catalog_products (chat_id,product_id,product_json,price_minor,stock,marketplace_listed,updated_at,stock_revision,currency) VALUES(?,?,?,?,?,?,?,?,?)').run(
  tenant.chatId,
  productId,
  JSON.stringify({ id: productId, name: 'Washed Coffee Beans', category: 'Coffee' }),
  25000,
  0,
  1,
  new Date().toISOString(),
  0,
  'ETB',
);

const result = await discoverUnified({
  providerIds: ['commerce.marketplace', 'commerce.organization', 'supplier-network.public'],
  intent: { search: 'Public Seller ' + suffix, limit: 20 },
});
assert.deepEqual(result.providers.map(provider => provider.providerId), [
  'commerce.marketplace',
  'commerce.organization',
  'supplier-network.public',
]);
assert.equal(result.persisted, false);
assert.equal(result.actionExecution, false);
assert.equal(result.providers.some(provider => provider.providerId === 'supplier-network'), false);
assert.equal(result.providers.some(provider => provider.providerId === 'supplier-network.public'), true);
assert.ok(result.candidates.some(candidate =>
  candidate.entityType === 'seller_organization' && candidate.organizationId === organizationId
), 'the public organization provider must return the discoverable seller');
assert.ok(result.candidates.some(candidate =>
  candidate.entityType === 'marketplace_product' && candidate.productReference?.productId === productId
), 'the public Marketplace provider must remain composed in the same discovery result');

const [server, listings, styles] = await Promise.all([
  readFile(new URL('../backend/server.js', import.meta.url), 'utf8'),
  readFile(new URL('../app/src/marketplace/listings.js', import.meta.url), 'utf8'),
  readFile(new URL('../app/styles.css', import.meta.url), 'utf8'),
]);
const handlerStart = server.indexOf('async function handleUnifiedDiscovery');
const handlerEnd = server.indexOf('async function handleDiscoveryOrganizations', handlerStart);
assert.ok(handlerStart >= 0 && handlerEnd > handlerStart);
const handler = server.slice(handlerStart, handlerEnd);
assert.match(handler, /input\.providers/);
assert.match(handler, /includesSupplier/);
assert.match(handler, /if \(includesSupplier\)/);
assert.match(handler, /discoverUnified\(\{ intent: input, providerIds: requestedProviders \}\)/);

const fetchStart = listings.indexOf('export async function fetchMarketplaceSellerDiscovery');
const fetchEnd = listings.indexOf('export async function fetchMarketplaceListings', fetchStart);
assert.ok(fetchStart >= 0 && fetchEnd > fetchStart);
const fetchSource = listings.slice(fetchStart, fetchEnd);
assert.match(fetchSource, /providers: 'commerce\.marketplace,commerce\.organization,supplier-network\.public'/);
assert.match(fetchSource, /candidate\?\.source === 'supplier-network\.public'/);
assert.match(listings, /renderMarketplacePublicSuppliers\(\)/);
assert.match(listings, /escapeHtml\(profile\.description\)/);
assert.match(listings, /Not a quote, stock confirmation or supply commitment/);
assert.match(fetchSource, /requestId !== marketplaceSellerDiscoveryRequest/,
  'out-of-order responses must not replace newer search results');
assert.match(listings, /marketplaceSellerDiscoveryRequest \+= 1/,
  'a new input must invalidate in-flight results before the debounce expires');
assert.match(listings, /setTimeout\(\(\) => \{\s*void fetchMarketplaceSellerDiscovery/,
  'search-driven seller discovery must be debounced');
assert.match(listings, /candidate\?\.entityType === 'seller_organization'/);
assert.match(listings, /escapeHtml\(name\)/);
assert.match(listings, /<article class=\"market-seller-discovery-card\">/);
assert.doesNotMatch(listings, /data-marketplace-seller-search/,
  'seller cards must not claim a click-through listing route that is not part of the current contract');
assert.match(styles, /\.market-seller-discovery-card/);

console.log('Marketplace public seller discovery regression: PASS');
