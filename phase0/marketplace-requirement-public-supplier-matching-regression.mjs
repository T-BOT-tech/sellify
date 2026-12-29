import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { discoverUnified } from '../backend/lib/discovery/index.js';
import { projectCapacityEvidenceDisplay } from '../app/src/procurement/capacity-evidence-display.js';
import {
  getDatabaseForTests,
  getOrCreateUserByTelegram,
  createTenantForUser,
  setProcurementSupplierParticipation,
  upsertSupplierNetworkProfile,
  upsertSupplierNetworkCatalogListing,
  upsertSupplierNetworkCapability,
  upsertSupplierNetworkCommercialTerms,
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
const now = new Date().toISOString();
const currentQualificationId = 'qualification-current-' + suffix;
const expiredQualificationId = 'qualification-expired-' + suffix;
const futureQualificationId = 'qualification-future-' + suffix;
const insertQualification = db.prepare('INSERT INTO supplier_network_qualifications (id,organization_id,qualification_type,status,title,issuer,reference_number,evidence_json,valid_from,valid_until,verified_by_user_id,verified_at,visibility,metadata_json,created_by_user_id,updated_by_user_id,created_at,updated_at,version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)');
insertQualification.run(currentQualificationId,organizationId,'FOOD_SAFETY','VERIFIED','Food safety certificate','Regional Standards Authority','private-ref-1','{}','2020-01-01','2030-01-01',user.id,now,'PUBLIC','{}',user.id,user.id,now,now);
insertQualification.run(expiredQualificationId,organizationId,'OLD_CERTIFICATE','VERIFIED','Expired certificate','Old Issuer','private-ref-2','{}','2020-01-01','2020-12-31',user.id,now,'PUBLIC','{}',user.id,user.id,now,now);
insertQualification.run(futureQualificationId,organizationId,'FUTURE_CERTIFICATE','DOCUMENTED','Future certificate','Future Issuer','private-ref-3','{}','2030-01-01','2031-01-01',null,null,'PUBLIC','{}',user.id,user.id,now,now);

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
  indicativePriceMinor: 12500,
  currency: 'ETB',
  leadTimeDays: 10,
  visibility: 'PUBLIC',
  status: 'ACTIVE',
}, actor);
const capability = await upsertSupplierNetworkCapability(tenant.chatId, {
  code: 'BULK_LOGISTICS_' + suffix.toUpperCase(),
  name: 'Bulk logistics',
  category: 'LOGISTICS',
  visibility: 'PUBLIC',
  status: 'ACTIVE',
}, actor);
await upsertSupplierNetworkCommercialTerms(tenant.chatId, {
  subjectType: 'NETWORK',
  supportedCurrencies: ['ETB'],
  leadTimeMinDays: 4,
  leadTimeMaxDays: 12,
  wholesaleCapable: true,
  visibility: 'PUBLIC',
  status: 'ACTIVE',
}, actor);
// Simulate malformed legacy/corrupted persisted evidence without bypassing the current write-path validation.
db.prepare('UPDATE supplier_network_commercial_terms SET lead_time_min_days=?, lead_time_max_days=? WHERE organization_id=? AND subject_type=?').run(12, 4, organizationId, 'NETWORK');
await upsertSupplierNetworkCommercialTerms(tenant.chatId, {
  subjectType: 'PRODUCT',
  subjectId: productId,
  supportedCurrencies: ['ETB'],
  minimumOrderQuantity: 100,
  unit: 'litre',
  visibility: 'PUBLIC',
  status: 'ACTIVE',
}, actor);
await upsertSupplierNetworkCommercialTerms(tenant.chatId, {
  subjectType: 'CAPABILITY',
  subjectId: capability.id,
  bulkOrderCapable: true,
  visibility: 'PUBLIC',
  status: 'ACTIVE',
}, actor);
db.prepare("INSERT INTO supplier_network_capacity_signals (id,organization_id,subject_type,subject_id,quantity,unit,period_type,period_start,period_end,availability,visibility,source,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").run(
  'capacity-' + suffix, organizationId, 'PRODUCT', productId, 500, 'litre',
  'RANGE', '2027-01-01', '2027-03-31', 'AVAILABLE', 'PUBLIC', 'DECLARED', 'ACTIVE',
  new Date().toISOString(), new Date().toISOString(),
);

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
assert.ok(publicationEvidence?.publishedAt, 'public supplier publication time should be preserved');
assert.equal(publicationEvidence.observedAt, undefined, 'publication time must not be mislabeled as observation time');
assert.equal(supplier.organizationId, undefined, 'public result must not expose internal organization ID');
assert.equal(supplier.sourceEntityId, undefined, 'public result must not expose internal source ID');
assert.equal(result.persisted, false);
assert.equal(result.actionExecution, false);
assert.deepEqual(supplier.actions, []);
assert.equal(supplier.availability.operationalAvailability, 'UNASSESSED');
assert.equal(supplier.availability.commitment, false);
assert.equal(supplier.capacitySignals?.[0]?.subjectName, 'Bulk Sesame Oil',
  'public capacity must be linked to its public catalog name without exposing the internal subject ID');
assert.equal(supplier.capacitySignals?.[0]?.subjectId, undefined,
  'public capacity must not expose internal subject identifiers');
assert.equal(supplier.capacitySignals?.[0]?.quantity, 500);
assert.equal(supplier.capacitySignals?.[0]?.commitment, false);
assert.equal(supplier.catalog[0].indicativePriceMinor, 12500);
assert.equal(supplier.catalog[0].currency, 'ETB');
assert.equal(supplier.catalog[0].leadTimeDays, 10);
assert.deepEqual(
  supplier.commercialTerms.map(item => item.subjectType).sort(),
  ['CAPABILITY', 'NETWORK', 'PRODUCT'],
  'public commercial terms preserve safe subject scope for all governed types',
);
assert.ok(supplier.commercialTerms.every(item => item.subjectId === undefined && item.id === undefined),
  'public commercial terms must not expose internal subject or record IDs');
assert.equal(supplier.commercialTerms.find(item => item.subjectType === 'NETWORK')?.subjectName, 'Supplier-wide');
assert.equal(supplier.commercialTerms.find(item => item.subjectType === 'PRODUCT')?.subjectName, 'Bulk Sesame Oil',
  'product-scoped terms should identify only the already-public catalog product name');
assert.equal(supplier.commercialTerms.find(item => item.subjectType === 'CAPABILITY')?.subjectName, 'Bulk logistics',
  'capability-scoped terms should identify only the already-public capability name');
assert.equal(supplier.commercialTerms.find(item => item.subjectType === 'PRODUCT')?.minimumOrderQuantity, 100);
assert.equal(supplier.commercialTerms.find(item => item.subjectType === 'PRODUCT')?.unit, 'litre');
assert.deepEqual(supplier.qualificationEvidence.map(item => item.qualificationType), ['FOOD_SAFETY'],
  'public qualifications must exclude expired and not-yet-effective records');
assert.equal(supplier.qualificationEvidence[0].issuer, 'Regional Standards Authority');
assert.equal(supplier.qualificationEvidence[0].validFrom, '2020-01-01');
assert.equal(supplier.qualificationEvidence[0].validUntil, '2030-01-01');
assert.equal(supplier.qualificationEvidence[0].status, 'VERIFIED');
assert.equal(supplier.qualificationEvidence[0].referenceNumber, undefined,
  'private qualification reference numbers must not be exposed');
assert.equal(supplier.trustEvidence, undefined,
  'network/relationship trust evidence must not be exposed in public supplier discovery');

const [requirements, listings, styles, server, capacityDisplay] = await Promise.all([
  readFile(new URL('../app/src/marketplace/requirements.js', import.meta.url), 'utf8'),
  readFile(new URL('../app/src/marketplace/listings.js', import.meta.url), 'utf8'),
  readFile(new URL('../app/styles.css', import.meta.url), 'utf8'),
  readFile(new URL('../backend/server.js', import.meta.url), 'utf8'),
  readFile(new URL('../app/src/procurement/capacity-evidence-display.js', import.meta.url), 'utf8'),
]);
assert.match(requirements, /data-requirement-action="find-suppliers"/);
assert.match(requirements, /onDiscoverPublicSuppliers\(draft\)/);
assert.match(requirements, /Showing 8 of .* returned public supplier matches/,
  'buyers must be told when fewer supplier cards are shown than public matches returned');
assert.match(requirements, /Supplier-published products:/);
assert.match(requirements, /Supplier-published capabilities:/);
assert.doesNotMatch(requirements, /Products \/ capabilities:/,
  'buyers must be able to distinguish supplier-published catalog products from capabilities');
assert.match(requirements, /displayLimitNotice\('product labels'/);
assert.match(requirements, /displayLimitNotice\('capability labels'/);
assert.match(requirements, /displayLimitNotice\('service-area descriptors'/);
assert.match(requirements, /displayLimitNotice\('catalog records'/);
assert.match(requirements, /displayLimitNotice\('capacity declarations'/);
assert.match(requirements, /displayLimitNotice\('qualification records'/);
assert.match(requirements, /supplierDiscoveryRequest/);
assert.match(requirements, /Supplier terms are compared only when published values and exact units are available/);
assert.match(requirements, /Published capacity declarations/);
assert.match(requirements, /projectCapacityEvidenceDisplay/);
assert.match(requirements, /Freshness .*evidenceDisplay\.freshness/);
assert.match(capacityDisplay, /Declaration record time unknown/);
assert.match(capacityDisplay, /Declared validity expired/);
assert.match(capacityDisplay, /Freshness UNKNOWN/);
assert.match(requirements, /Indicative price:/);
assert.match(requirements, /Lead time:/);
assert.match(requirements, /Published commercial terms/);
assert.match(requirements, /Showing 8 of .* returned records; additional supplier-published records may exist/,
  'buyers must be told when the public commercial-term display omits returned records');
assert.match(requirements, /supplier-published range is inconsistent; confirm directly/);
assert.doesNotMatch(requirements, /12–4 days/,
  'reversed supplier-published lead-time bounds must never be displayed as a valid range');
assert.match(requirements, /No additional public commercial values stated/);
assert.match(requirements, /unlisted payment and delivery conditions are not inferred/);
assert.match(requirements, /Public qualification evidence/);
assert.match(requirements, /Public information published/);
assert.match(requirements, /publication inventory, not a completeness, quality or availability score/);
assert.match(requirements, /Missing records mean unknown/);
assert.match(requirements, /projectPublicSupplierEvidenceCoverage/);
assert.match(requirements, /Supplier-published service-area descriptors/);
assert.match(requirements, /geographic boundaries and delivery coverage are not independently verified/);
assert.match(requirements, /formatPublicSupplierServiceArea/);
assert.match(requirements, /Network\/relationship trust evidence is not exposed in this public view/);
assert.match(requirements, /not a guarantee of current external validity/);
assert.match(requirements, /not verified availability or a supply commitment/);
assert.match(requirements, /not a quote, availability check or supply commitment/i);
const fitStart = requirements.indexOf('export function parseRequirementQuantity');
const fitEnd = requirements.indexOf('\nfunction supplierDiscoveryMarkup', fitStart);
assert.ok(fitStart >= 0 && fitEnd > fitStart, 'public supplier comparison helpers must be explicit and testable');
const fitContext = { projectCapacityEvidenceDisplay };
vm.runInNewContext(
  requirements.slice(fitStart, fitEnd).replace(/^export /gm, '') +
    '\nglobalThis.parseRequirementQuantity = parseRequirementQuantity; globalThis.evaluatePublicSupplierFit = evaluatePublicSupplierFit; globalThis.projectPublicSupplierEvidenceCoverage = projectPublicSupplierEvidenceCoverage; globalThis.formatPublicSupplierServiceArea = formatPublicSupplierServiceArea; globalThis.displayLimitNotice = displayLimitNotice;',
  fitContext,
);
const parseQuantity = fitContext.parseRequirementQuantity;
const evaluateFit = fitContext.evaluatePublicSupplierFit;
const projectCoverage = fitContext.projectPublicSupplierEvidenceCoverage;
const formatServiceArea = fitContext.formatPublicSupplierServiceArea;
const displayLimitNotice = fitContext.displayLimitNotice;
assert.equal(displayLimitNotice('qualification records', 6, 9), '<small>Showing 6 of 9 returned qualification records; remaining returned records are not displayed.</small>');
assert.equal(displayLimitNotice('capacity declarations', 8, 8), '');
assert.equal(displayLimitNotice('service-area descriptors', 2, 3), '<small>Showing 2 of 3 returned service-area descriptors; remaining returned records are not displayed.</small>');
assert.equal(formatServiceArea({ displayName: 'Bishoftu', scopeType: 'CITY', countryCode: 'ET', geoCode: 'ET-OR-123' }),
  'Bishoftu · CITY · ET · ET-OR-123');
assert.equal(formatServiceArea({ displayName: 'Central', scopeType: 'RADIUS', countryCode: 'ET', geoCode: 'ET-C', radiusKm: 25 }),
  'Central · RADIUS · ET · ET-C · 25 km declared radius');
assert.match(formatServiceArea({ scopeType: 'RADIUS', countryCode: 'ET', geoCode: 'ET-C' }), /radius not stated/);
const emptyCoverage = projectCoverage({});
assert.equal(emptyCoverage.length, 10);
assert.ok(emptyCoverage.every(item => item.status === 'NOT_PUBLISHED' && /status remains unknown/.test(item.message)));
const populatedCoverage = projectCoverage({
  catalog: [{ productName: 'Oil', unit: 'kg', minimumOrderQuantity: 50 }],
  capabilities: [{ name: 'Bulk logistics' }],
  commercialTerms: [
    { subjectType: 'NETWORK', supportedCurrencies: ['ETB'], wholesaleCapable: true },
    { subjectType: 'PRODUCT', supportedCurrencies: ['ETB'] },
    { subjectType: 'CAPABILITY', bulkOrderCapable: true },
    { subjectType: 'FUTURE_SCOPE' },
  ],
  capacitySignals: [{ quantity: 100 }],
  qualificationEvidence: [{ title: 'Food safety' }],
  serviceAreas: [{ displayName: 'Bishoftu' }],
});
assert.equal(populatedCoverage.find(item => item.key === 'catalog').count, 1);
assert.equal(populatedCoverage.find(item => item.key === 'catalogTerms').count, 1);
assert.equal(populatedCoverage.find(item => item.key === 'networkCommercialTerms').count, 1);
assert.equal(populatedCoverage.find(item => item.key === 'productCommercialTerms').count, 1);
assert.equal(populatedCoverage.find(item => item.key === 'capabilityCommercialTerms').count, 1);
assert.equal(populatedCoverage.find(item => item.key === 'unclassifiedCommercialTerms').count, 1,
  'unrecognized subject scopes remain visible rather than silently disappearing');
assert.equal(populatedCoverage.find(item => item.key === 'capacity').status, 'PUBLISHED');
assert.equal(populatedCoverage.find(item => item.key === 'serviceAreas').status, 'PUBLISHED');
const noCommercialTerms = projectCoverage({ catalog: [{ productName: 'Oil', unit: 'kg' }] });
assert.equal(noCommercialTerms.find(item => item.key === 'catalogTerms').status, 'NOT_PUBLISHED',
  'a catalog unit alone is not represented as a commercial term');
assert.equal(noCommercialTerms.find(item => item.key === 'networkCommercialTerms').status, 'NOT_PUBLISHED');
assert.equal(noCommercialTerms.find(item => item.key === 'productCommercialTerms').status, 'NOT_PUBLISHED');
assert.equal(noCommercialTerms.find(item => item.key === 'capabilityCommercialTerms').status, 'NOT_PUBLISHED');
assert.equal(noCommercialTerms.find(item => item.key === 'unclassifiedCommercialTerms').status, 'NOT_PUBLISHED');
assert.deepEqual(JSON.parse(JSON.stringify(parseQuantity('200 kg'))), { quantity: 200, unit: 'kg' });
assert.equal(parseQuantity('two bags'), null);
assert.equal(parseQuantity('1,000 kg'), null, 'ambiguous thousands separators must not be interpreted as decimal quantities');
const matchingCatalog = [{ productName: 'Sesame oil', unit: 'kg', minimumOrderQuantity: 100 }];
const meetsMinimum = evaluateFit(
  { quantity: '200 kg', location: 'Bishoftu' },
  { catalog: matchingCatalog, serviceAreas: [{ displayName: 'Bishoftu' }] },
);
assert.equal(meetsMinimum.quantity.listings[0].quantityStatus, 'MEETS_PUBLISHED_MINIMUM');
assert.equal(meetsMinimum.location.status, 'EXACT_PUBLIC_LABEL');
const belowMinimum = evaluateFit({ quantity: '50 kg' }, { catalog: matchingCatalog });
assert.equal(belowMinimum.quantity.listings[0].quantityStatus, 'BELOW_PUBLISHED_MINIMUM');
const differentUnit = evaluateFit({ quantity: '200 lb' }, { catalog: matchingCatalog });
assert.equal(differentUnit.quantity.listings[0].quantityStatus, 'UNKNOWN');
assert.match(differentUnit.quantity.listings[0].quantityMessage, /no conversion applied/);
const unknownMinimum = evaluateFit({ quantity: '200 kg' }, { catalog: [{ productName: 'Oil', unit: 'kg' }] });
assert.equal(unknownMinimum.quantity.listings[0].quantityStatus, 'UNKNOWN');
const unverifiedArea = evaluateFit({ location: 'Bishoftu, Oromia' }, { serviceAreas: [{ displayName: 'Bishoftu' }] });
assert.equal(unverifiedArea.location.status, 'UNVERIFIED');
assert.match(requirements, /escapeHtml\(name\)/);
assert.match(requirements, /escapeHtml\(profile\.description\)/);
assert.match(requirements, /escapeHtml\(products\.join/);
assert.match(requirements, /escapeHtml\(capabilities\.join/);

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
