import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { discoverUnified } from '../backend/lib/discovery/index.js';
import {
  getDatabaseForTests,
  getOrCreateUserByTelegram,
  createTenantForUser,
  setProcurementSupplierParticipation,
  upsertSupplierNetworkProfile,
  upsertSupplierNetworkCatalogListing,
} from '../backend/lib/store-sqlite.js';

const suffix = Date.now().toString(36);
const user = await getOrCreateUserByTelegram('requirement_supplier_match_' + suffix, 'Requirement supplier match regression');
const tenant = await createTenantForUser({
  userId: user.id,
  sellerName: 'Public Sesame Supplier ' + suffix,
  businessType: 'wholesale',
  country: 'ET',
  currency: 'ETB',
  timezone: 'Africa/Addis_Ababa',
});
const db = getDatabaseForTests();
const organizationId = db.prepare('SELECT organization_id FROM tenants WHERE chat_id=?').get(tenant.chatId).organization_id;
const actor = { userId: user.id, role: 'owner', organizationId, chatId: tenant.chatId };
await setProcurementSupplierParticipation(tenant.chatId, { status: 'ACTIVE', discoverable: true }, actor);
await upsertSupplierNetworkProfile(tenant.chatId, {
  displayName: 'Public Sesame Supplier ' + suffix,
  description: 'Publicly published sesame oil supplier',
  businessCategories: ['AGRICULTURE', 'WHOLESALE'],
  serviceSummary: 'Bulk sesame oil supply',
  visibility: 'PUBLIC',
  status: 'PUBLISHED',
}, actor);
const productId = 'sesame-oil-' + suffix;
db.prepare('INSERT INTO catalog_products (chat_id,product_id,product_json,price_minor,stock,marketplace_listed,updated_at,stock_revision,currency) VALUES(?,?,?,?,?,?,?,?,?)').run(
  tenant.chatId,
  productId,
  JSON.stringify({ id: productId, name: 'Bulk Sesame Oil', category: 'Agriculture' }),
  0,
  0,
  0,
  new Date().toISOString(),
  0,
  'ETB',
);
await upsertSupplierNetworkCatalogListing(tenant.chatId, {
  productId,
  description: 'Public sesame oil supply listing',
  unit: 'litre',
  minimumOrderQuantity: 100,
  currency: 'ETB',
  leadTimeDays: 10,
  visibility: 'PUBLIC',
  status: 'ACTIVE',
}, actor);

const result = await discoverUnified({
  providerIds: ['commerce.marketplace', 'commerce.organization', 'supplier-network.public'],
  intent: { search: 'sesame oil', limit: 30 },
});
const supplier = result.candidates.find(candidate =>
  candidate.entityType === 'supplier' &&
  candidate.source === 'supplier-network.public' &&
  candidate.profile?.displayName?.startsWith('Public Sesame Supplier ')
);
assert.ok(supplier, 'requirement text should be searchable through the existing public supplier provider');
const publicationEvidence = supplier.evidence.find(item => item.type === 'PUBLIC_SUPPLIER_PROFILE');
assert.ok(publicationEvidence?.publishedAt, 'buyer requirement matching must preserve the supplier profile publication timestamp');
assert.equal(publicationEvidence.observedAt, undefined, 'publication time must not be mislabeled as evidence observation time');
assert.equal(supplier.organizationId, undefined, 'public supplier result must not expose internal organization ID');
assert.equal(supplier.sourceEntityId, undefined, 'public supplier result must not expose internal source ID');
assert.equal(supplier.organization?.id, undefined, 'public supplier organization must not expose internal ID');
assert.equal(supplier.catalog?.[0]?.productId, undefined, 'public supplier catalog must not expose internal product ID');
assert.equal(supplier.capacitySignals?.[0]?.subjectId, undefined, 'public supplier capacity must not expose internal subject ID');
assert.equal(result.persisted, false);
assert.equal(result.actionExecution, false);
assert.deepEqual(supplier.actions, []);
assert.equal(supplier.availability.operationalAvailability, 'UNASSESSED');
assert.equal(supplier.availability.commitment, false);

const [requirements, listings, styles, server] = await Promise.all([
  readFile(new URL('../app/src/marketplace/requirements.js', import.meta.url), 'utf8'),
  readFile(new URL('../app/src/marketplace/listings.js', import.meta.url), 'utf8'),
  readFile(new URL('../app/styles.css', import.meta.url), 'utf8'),
  readFile(new URL('../backend/server.js', import.meta.url), 'utf8'),
]);
assert.match(requirements, /data-requirement-action="find-suppliers"/);
assert.match(requirements, /onDiscoverPublicSuppliers\(draft\)/);
assert.match(requirements, /supplierDiscoveryRequest/);
assert.match(requirements, /Matching uses the requirement description/);
assert.match(requirements, /not a quote, availability check or supply commitment/i);
assert.match(requirements, /escapeHtml\(name\)/);
assert.match(requirements, /escapeHtml\(profile\.description\)/);
assert.match(requirements, /escapeHtml\(signals\.join/);

const discoveryStart = listings.indexOf('export async function discoverPublicSuppliersForRequirement');
const discoveryEnd = listings.indexOf('export async function fetchMarketplaceListings', discoveryStart);
assert.ok(discoveryStart >= 0 && discoveryEnd > discoveryStart);
const discoverySource = listings.slice(discoveryStart, discoveryEnd);
assert.match(discoverySource, /providers: 'commerce\.marketplace,commerce\.organization,supplier-network\.public'/);
assert.match(discoverySource, /search: need/);
assert.match(discoverySource, /candidate\?\.source === 'supplier-network\.public'/);
assert.doesNotMatch(discoverySource, /method\s*:\s*['"]POST['"]/,
  'requirement matching must remain a read-only GET');
assert.equal((listings.match(/bindMarketplaceRequirementRecovery\(container, renderMarketplace, discoverPublicSuppliersForRequirement\)/g) || []).length, 2,
  'both empty and populated Marketplace states must wire the same discovery adapter');
assert.match(server, /async function handleUnifiedDiscovery/);
assert.match(server, /discoverUnified\(\{ intent: input, providerIds: requestedProviders \}\)/);
assert.match(styles, /\.market-requirement-supplier-card/);

console.log('Marketplace requirement-to-public-supplier discovery regression: PASS');
