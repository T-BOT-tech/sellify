import assert from 'node:assert/strict';
import {
  getDatabaseForTests,
  getOrCreateUserByTelegram,
  createTenantForUser,
  setProcurementSupplierParticipation,
  upsertSupplierNetworkProfile,
  upsertSupplierNetworkCapability,
  upsertSupplierNetworkCatalogListing,
  upsertSupplierNetworkCapacity,
  upsertSupplierNetworkServiceArea,
  upsertSupplierNetworkCommercialTerms,
  upsertSupplierNetworkQualification,
  refreshSupplierNetworkTrustEvidence,
  discoverPublicSupplierNetwork,
  discoverSupplierNetwork,
} from '../backend/lib/store-sqlite.js';
import { publicSupplierNetworkDiscoveryProvider } from '../backend/lib/discovery/public-supplier-network-provider.js';
import { discoverUnified } from '../backend/lib/discovery/index.js';

const suffix = Date.now().toString(36);
const db = getDatabaseForTests();

async function makeSupplier(label, visibility = 'PUBLIC', discoverable = true) {
  const user = await getOrCreateUserByTelegram('public_supplier_' + label + '_' + suffix, 'Public supplier regression');
  const tenant = await createTenantForUser({
    userId: user.id,
    sellerName: label + ' tenant',
    businessType: 'wholesale',
    country: 'ET',
    currency: 'ETB',
    timezone: 'Africa/Addis_Ababa',
  });
  const row = db.prepare('SELECT organization_id FROM tenants WHERE chat_id=?').get(tenant.chatId);
  const actor = { userId: user.id, role: 'owner', organizationId: row.organization_id, chatId: tenant.chatId };
  await setProcurementSupplierParticipation(tenant.chatId, { status: 'ACTIVE', discoverable }, actor);
  await upsertSupplierNetworkProfile(tenant.chatId, {
    displayName: label,
    description: 'Published wholesale coffee supplier',
    businessCategories: ['AGRICULTURE', 'WHOLESALE'],
    serviceSummary: 'Coffee and agricultural supply',
    visibility,
    status: 'PUBLISHED',
  }, actor);
  return { tenant, user, organizationId: row.organization_id, actor };
}

const publicSupplier = await makeSupplier('Public Coffee Supplier ' + suffix, 'PUBLIC', true);
const networkSupplier = await makeSupplier('Network Only Supplier ' + suffix, 'NETWORK', true);
const undiscoverableSupplier = await makeSupplier('Unlisted Supplier ' + suffix, 'PUBLIC', false);

const productId = 'public_coffee_' + suffix;
db.prepare('INSERT INTO catalog_products (chat_id,product_id,product_json,price_minor,stock,marketplace_listed,updated_at,stock_revision,currency) VALUES(?,?,?,?,?,?,?,?,?)').run(
  publicSupplier.tenant.chatId,
  productId,
  JSON.stringify({ id: productId, name: 'Washed Coffee Beans', category: 'Coffee' }),
  25000,
  0,
  0,
  new Date().toISOString(),
  0,
  'ETB',
);
const capability = await upsertSupplierNetworkCapability(publicSupplier.tenant.chatId, {
  code: 'COFFEE_WHOLESALE',
  name: 'Coffee wholesale',
  category: 'distribution',
  visibility: 'PUBLIC',
}, publicSupplier.actor);
const privateCapability = await upsertSupplierNetworkCapability(publicSupplier.tenant.chatId, {
  code: 'PRIVATE_CAPABILITY',
  name: 'Confidential supply capability',
  category: 'distribution',
  visibility: 'NETWORK',
}, publicSupplier.actor);
await upsertSupplierNetworkCatalogListing(publicSupplier.tenant.chatId, {
  productId,
  description: 'Public coffee supply listing',
  unit: 'kg',
  minimumOrderQuantity: 50,
  indicativePriceMinor: 25000,
  currency: 'ETB',
  leadTimeDays: 7,
  visibility: 'PUBLIC',
  status: 'ACTIVE',
}, publicSupplier.actor);
await upsertSupplierNetworkCapacity(publicSupplier.tenant.chatId, {
  subjectType: 'PRODUCT',
  subjectId: productId,
  quantity: 500,
  unit: 'kg',
  periodType: 'RANGE',
  periodStart: '2026-12-01T00:00:00.000Z',
  periodEnd: '2026-12-31T23:59:59.999Z',
  availability: 'AVAILABLE',
  visibility: 'PUBLIC',
}, publicSupplier.actor);
await upsertSupplierNetworkCapacity(publicSupplier.tenant.chatId, {
  subjectType: 'CAPABILITY',
  subjectId: privateCapability.id,
  quantity: 900,
  unit: 'kg',
  periodType: 'RANGE',
  periodStart: '2026-12-01T00:00:00.000Z',
  periodEnd: '2026-12-31T23:59:59.999Z',
  availability: 'AVAILABLE',
  visibility: 'NETWORK',
}, publicSupplier.actor);

// Populate every public-discovery child collection. The trust-evidence domain
// deliberately has no PUBLIC visibility state (NETWORK/RELATIONSHIP/PRIVATE
// only), so a real trust row must remain absent from anonymous public results.
await upsertSupplierNetworkServiceArea(publicSupplier.tenant.chatId, {
  scopeType: 'REGION',
  countryCode: 'ET',
  geoCode: 'ET-OR',
  displayName: 'Oromia',
  visibility: 'PUBLIC',
}, publicSupplier.actor);
await upsertSupplierNetworkServiceArea(publicSupplier.tenant.chatId, {
  scopeType: 'REGION',
  countryCode: 'ET',
  geoCode: 'ET-PRIVATE',
  displayName: 'Confidential service region',
  visibility: 'NETWORK',
}, publicSupplier.actor);
await upsertSupplierNetworkCommercialTerms(publicSupplier.tenant.chatId, {
  subjectType: 'NETWORK',
  supportedCurrencies: ['ETB'],
  paymentTerms: ['ADVANCE'],
  leadTimeMinDays: 3,
  leadTimeMaxDays: 7,
  wholesaleCapable: true,
  bulkOrderCapable: true,
  deliveryTerms: ['DELIVERED'],
  visibility: 'PUBLIC',
}, publicSupplier.actor);
await upsertSupplierNetworkCommercialTerms(publicSupplier.tenant.chatId, {
  subjectType: 'PRODUCT',
  subjectId: productId,
  supportedCurrencies: ['USD'],
  wholesaleCapable: true,
  visibility: 'NETWORK',
}, publicSupplier.actor);
await upsertSupplierNetworkQualification(publicSupplier.tenant.chatId, {
  qualificationType: 'BUSINESS_LICENSE',
  title: 'Public business license',
  issuer: 'Regional Trade Authority',
  referenceNumber: 'PUBLIC-LICENSE-' + suffix,
  evidence: { documentRef: 'public-license-' + suffix },
  validFrom: '2026-01-01T00:00:00.000Z',
  validUntil: '2027-12-31T23:59:59.999Z',
  visibility: 'PUBLIC',
  status: 'VERIFIED',
  verifiedByUserId: publicSupplier.user.id,
}, publicSupplier.actor);
await upsertSupplierNetworkQualification(publicSupplier.tenant.chatId, {
  qualificationType: 'CONFIDENTIAL_LICENSE',
  title: 'Confidential business license',
  issuer: 'Private issuer',
  referenceNumber: 'PRIVATE-LICENSE-' + suffix,
  evidence: { documentRef: 'private-license-' + suffix },
  validFrom: '2026-01-01T00:00:00.000Z',
  validUntil: '2027-12-31T23:59:59.999Z',
  visibility: 'PRIVATE',
  status: 'VERIFIED',
  verifiedByUserId: publicSupplier.user.id,
}, publicSupplier.actor);
await refreshSupplierNetworkTrustEvidence(
  publicSupplier.tenant.chatId,
  publicSupplier.organizationId,
  {},
  publicSupplier.actor,
);

// A PUBLIC profile may be discoverable while its NETWORK catalog record is not.
const hiddenProductId = 'network_private_' + suffix;
db.prepare('INSERT INTO catalog_products (chat_id,product_id,product_json,price_minor,stock,marketplace_listed,updated_at,stock_revision,currency) VALUES(?,?,?,?,?,?,?,?,?)').run(
  publicSupplier.tenant.chatId,
  hiddenProductId,
  JSON.stringify({ id: hiddenProductId, name: 'Confidential Cocoa Contract' }),
  99999,
  1,
  0,
  new Date().toISOString(),
  0,
  'ETB',
);
await upsertSupplierNetworkCatalogListing(publicSupplier.tenant.chatId, {
  productId: hiddenProductId,
  description: 'Must remain hidden from public discovery',
  unit: 'kg',
  visibility: 'NETWORK',
  status: 'ACTIVE',
}, publicSupplier.actor);

const rows = await discoverPublicSupplierNetwork({ search: 'Washed Coffee Beans', limit: 20 });
assert.equal(rows.length, 1, 'public search should match public supplier catalog product names');
assert.equal(rows[0].organizationId, publicSupplier.organizationId);
assert.equal(rows[0].profile.visibility, 'PUBLIC');
assert.equal(rows[0].catalog.some(item => item.productId === productId), true);
assert.equal(rows[0].catalog.some(item => item.productId === hiddenProductId), false,
  'NETWORK catalog listings must not leak through a PUBLIC supplier profile');
assert.equal(rows[0].capabilities.some(item => item.code === 'COFFEE_WHOLESALE'), true,
  'PUBLIC capabilities must be included in public discovery');
assert.equal(rows[0].capabilities.some(item => item.code === 'PRIVATE_CAPABILITY'), false,
  'NETWORK capabilities must not leak through a PUBLIC supplier profile');
assert.equal(rows[0].capacitySignals.some(item => item.quantity === 500), true,
  'PUBLIC capacity signals must be included in public discovery');
assert.equal(rows[0].capacitySignals.some(item => item.quantity === 900), false,
  'NETWORK capacity signals must not leak through a PUBLIC supplier profile');
assert.equal(rows[0].serviceAreas.some(item => item.displayName === 'Oromia'), true,
  'PUBLIC service areas must be included in public discovery');
assert.equal(rows[0].serviceAreas.some(item => item.displayName === 'Confidential service region'), false,
  'NETWORK service areas must not leak through a PUBLIC supplier profile');
assert.equal(rows[0].commercialTerms.some(item => item.supportedCurrencies.includes('ETB')), true,
  'PUBLIC commercial terms must be included in public discovery');
assert.equal(rows[0].commercialTerms.some(item => item.supportedCurrencies.includes('USD')), false,
  'NETWORK commercial terms must not leak through a PUBLIC supplier profile');
assert.equal(rows[0].qualifications.some(item => item.title === 'Public business license'), true,
  'PUBLIC verified qualifications must be included in public discovery');
assert.equal(rows[0].qualifications.some(item => item.title === 'Confidential business license'), false,
  'PRIVATE qualifications must not leak through a PUBLIC supplier profile');
assert.equal(rows[0].trustEvidence.length, 0,
  'trust evidence with NETWORK visibility must not be exposed in anonymous public discovery');
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM supplier_network_trust_evidence WHERE supplier_organization_id=? AND visibility='NETWORK'").get(publicSupplier.organizationId).n > 0, true,
  'the fixture must contain actual trust evidence while preserving its non-public visibility');

assert.equal(rows.some(item => item.organizationId === networkSupplier.organizationId), false,
  'NETWORK profiles must not be exposed publicly');
assert.equal(rows.some(item => item.organizationId === undiscoverableSupplier.organizationId), false,
  'non-discoverable suppliers must not be exposed publicly');
assert.equal(rows[0].marketplace, null, 'public Supplier Network projection must not inherit Marketplace stock/price projection');

// Advertised unit and availability-window filters must affect results, not just metadata.
const matchingUnitRows = await discoverPublicSupplierNetwork({ search: 'Washed Coffee Beans', unit: 'KG', limit: 20 });
assert.equal(matchingUnitRows.length, 1, 'unit matching should be case-insensitive');
const nonMatchingUnitRows = await discoverPublicSupplierNetwork({ search: 'Washed Coffee Beans', unit: 'tonne', limit: 20 });
assert.equal(nonMatchingUnitRows.length, 0, 'a supplier without the requested unit must not match');
const coveredWindowRows = await discoverPublicSupplierNetwork({
  search: 'Washed Coffee Beans',
  availabilityFrom: '2026-12-05T00:00:00.000Z',
  availabilityTo: '2026-12-20T00:00:00.000Z',
  limit: 20,
});
assert.equal(coveredWindowRows.length, 1, 'capacity covering the entire requested window should match');
const uncoveredWindowRows = await discoverPublicSupplierNetwork({
  search: 'Washed Coffee Beans',
  availabilityFrom: '2026-12-20T00:00:00.000Z',
  availabilityTo: '2027-01-05T00:00:00.000Z',
  limit: 20,
});
assert.equal(uncoveredWindowRows.length, 0, 'partial overlap must not be presented as covering the requested window');
await assert.rejects(
  () => discoverPublicSupplierNetwork({ availabilityFrom: 'not-a-date' }),
  error => error.code === 'INVALID_DISCOVERY_AVAILABILITY_WINDOW' && error.statusCode === 400,
);

const candidate = publicSupplierNetworkDiscoveryProvider.normalize(rows[0]);
assert.equal(candidate.source, 'supplier-network.public');
assert.equal(candidate.sourceAuthority, 'supplier_network');
assert.equal(candidate.entityType, 'supplier');
assert.equal(candidate.organization.name, rows[0].profile.displayName);
const publicEvidence = publicSupplierNetworkDiscoveryProvider.evidence(rows[0]);
assert.ok(publicEvidence[0]?.publishedAt, 'public supplier evidence must preserve the actual profile publication timestamp');
assert.equal(publicEvidence[0]?.observedAt, undefined,
  'publication time must not be mislabeled as evidence observation time');
assert.equal(candidate.catalog[0].productId, undefined, 'public supplier catalog must not expose internal product IDs');
assert.equal(candidate.capacitySignals[0].subjectId, undefined, 'public capacity evidence must not expose internal subject IDs');
assert.equal(candidate.organization.id, undefined, 'public supplier organization must not expose its internal ID');
assert.equal(candidate.organizationId, undefined, 'public supplier candidate must not expose its organization ID');
assert.equal(candidate.sourceEntityId, undefined, 'public supplier candidate must not expose its source entity ID');
assert.equal(candidate.discoveryIdentity, publicSupplier.organizationId,
  'the provider may retain the canonical identity internally for server-side matching');
const discoveryResult = await discoverUnified({
  providerIds: ['supplier-network.public'],
  intent: { search: 'Public Coffee Supplier ' + suffix, limit: 20 },
});
const publicCandidate = discoveryResult.candidates.find(item =>
  item.source === 'supplier-network.public' && item.profile?.displayName === rows[0].profile.displayName
);
assert.ok(publicCandidate, 'Unified Discovery must return the public supplier candidate');
assert.equal(publicCandidate.discoveryIdentity, undefined, 'internal matching identity must be stripped from the public response');
assert.equal(publicCandidate.organizationId, undefined);
assert.equal(publicCandidate.sourceEntityId, undefined);
assert.equal(publicCandidate.organization?.id, undefined);
assert.equal(publicCandidate.catalog?.[0]?.productId, undefined);
assert.equal(publicCandidate.capacitySignals?.[0]?.subjectId, undefined);
const publicOpportunity = discoveryResult.opportunities.find(item =>
  item.candidate?.source === 'supplier-network.public'
);
assert.ok(publicOpportunity, 'public supplier opportunity must remain available');
assert.equal(publicOpportunity.candidate.sourceEntityId, null);
assert.equal(publicOpportunity.candidate.organizationId, null);
const publicPayload = JSON.stringify({ candidates: [publicCandidate], opportunities: [publicOpportunity] });
for (const internalId of [publicSupplier.organizationId, productId]) {
  assert.equal(publicPayload.includes(internalId), false, 'public candidate and opportunity payloads must not contain internal identifiers');
}
assert.equal(candidate.capacitySignals[0].source, 'DECLARED');
assert.equal(candidate.capacitySignals[0].commitment, false);
assert.equal(candidate.availability.operationalAvailability, 'UNASSESSED');
assert.equal(candidate.relationshipActive, false);
assert.deepEqual(candidate.actions, []);
assert.equal(JSON.stringify(candidate).includes('supplierSku'), false);
assert.equal(JSON.stringify(candidate).includes('Confidential Cocoa Contract'), false);
assert.equal(JSON.stringify(candidate).includes('primaryContactReference'), false);

const before = db.prepare('SELECT COUNT(*) AS n FROM supplier_network_profiles').get().n;
await publicSupplierNetworkDiscoveryProvider.search({ search: 'Public Coffee Supplier ' + suffix });
const after = db.prepare('SELECT COUNT(*) AS n FROM supplier_network_profiles').get().n;
assert.equal(after, before, 'public discovery must remain read-only');

// Existing tenant-scoped discovery still requires buyer tenant context and actor.
await assert.rejects(
  () => discoverSupplierNetwork('', { search: 'Public Coffee Supplier ' + suffix }, null),
  error => error.code === 'TENANT_NOT_FOUND' || error.statusCode === 404 || error.code === 'PROCUREMENT_ACTOR_REQUIRED',
);

// More than 500 public suppliers: a relevant supplier after the first
// alphabetical page must remain discoverable. Insert the fixture directly to
// keep this scale regression fast and independent of tenant onboarding flows.
const scaleSuffix = suffix + '_scale';
const scaleNow = new Date().toISOString();
const insertOrg = db.prepare("INSERT INTO organizations (id,name,country,currency,timezone,created_at) VALUES(?,?,?,?,?,?)");
const insertParticipant = db.prepare("INSERT INTO procurement_supplier_participants (organization_id,status,discoverable,created_at,updated_at) VALUES(?,'ACTIVE',1,?,?)");
const insertProfile = db.prepare("INSERT INTO supplier_network_profiles (organization_id,display_name,description,business_categories_json,service_summary,visibility,status,published_at,created_at,updated_at,version) VALUES(?,?,?,'[]','', 'PUBLIC','PUBLISHED',?,?,?,1)");
db.exec('BEGIN IMMEDIATE');
try {
  for (let i = 0; i < 500; i += 1) {
    const id = 'scale_decoy_' + scaleSuffix + '_' + String(i).padStart(4, '0');
    const name = 'AAA Scale Decoy ' + String(i).padStart(4, '0') + ' ' + scaleSuffix;
    insertOrg.run(id, name, 'ET', 'ETB', 'Africa/Addis_Ababa', scaleNow);
    insertParticipant.run(id, scaleNow, scaleNow);
    insertProfile.run(id, name, 'Ordinary public supplier profile', scaleNow, scaleNow, scaleNow);
  }
  const targetId = 'scale_target_' + scaleSuffix;
  const targetName = 'ZZZ Rare Industrial Catalyst Supplier ' + scaleSuffix;
  insertOrg.run(targetId, targetName, 'ET', 'ETB', 'Africa/Addis_Ababa', scaleNow);
  insertParticipant.run(targetId, scaleNow, scaleNow);
  insertProfile.run(targetId, targetName, 'Specialized industrial catalyst supply', scaleNow, scaleNow, scaleNow);
  db.exec('COMMIT');
} catch (error) {
  db.exec('ROLLBACK');
  throw error;
}
const beyondFirstPage = await discoverPublicSupplierNetwork({
  search: 'Rare Industrial Catalyst',
  limit: 5,
});
assert.equal(beyondFirstPage.length, 1,
  'a matching public supplier beyond the first 500 alphabetical participants must remain discoverable');
assert.equal(beyondFirstPage[0].organizationId, 'scale_target_' + scaleSuffix);

// Measure the current per-candidate query/statement cost at the >500-supplier
// fixture. This is a baseline, not a performance threshold: child collections
// are empty here, so real populated suppliers may cost more to hydrate.
const eligibleCount = db.prepare(`
  SELECT COUNT(*) AS count
  FROM procurement_supplier_participants sp
  JOIN supplier_network_profiles p ON p.organization_id=sp.organization_id
  WHERE sp.status='ACTIVE' AND sp.discoverable=1
    AND p.status='PUBLISHED' AND p.visibility='PUBLIC'
`).get().count;
const originalPrepare = db.prepare;
const benchmarkSamples = [];
const preparedStatementSamples = [];
db.prepare = function (...args) {
  preparedStatementSamples[preparedStatementSamples.length - 1] += 1;
  return originalPrepare.apply(this, args);
};
try {
  // One warm-up followed by three measured passes over the same fixture.
  preparedStatementSamples.push(0);
  await discoverPublicSupplierNetwork({ search: 'Rare Industrial Catalyst', limit: 5 });
  for (let sample = 0; sample < 3; sample += 1) {
    preparedStatementSamples.push(0);
    const startedAt = performance.now();
    const measured = await discoverPublicSupplierNetwork({
      search: 'Rare Industrial Catalyst',
      limit: 5,
    });
    benchmarkSamples.push(performance.now() - startedAt);
    assert.equal(measured.length, 1);
    assert.equal(measured[0].organizationId, 'scale_target_' + scaleSuffix);
  }
} finally {
  db.prepare = originalPrepare;
}
const sortedBenchmarkSamples = [...benchmarkSamples].sort((a, b) => a - b);
const medianBenchmarkMs = sortedBenchmarkSamples[1];
assert.ok(
  preparedStatementSamples.slice(1).every(count => count <= 20),
  '502-supplier public discovery should use at most 20 prepared statements per measured pass after batching',
);
console.log(
  'Public Supplier Network batched benchmark: eligible=' + eligibleCount +
  ', preparedStatementsPerMeasuredPass=' + preparedStatementSamples.slice(1).join(',') +
  ', medianMs=' + medianBenchmarkMs.toFixed(2) +
  ', samplesMs=' + benchmarkSamples.map(value => value.toFixed(2)).join(',')
);

console.log('Marketplace public Supplier Network discovery regression: PASS');
