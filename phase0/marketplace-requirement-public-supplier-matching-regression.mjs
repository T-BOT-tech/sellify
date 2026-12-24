import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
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
  candidate.organizationId === organizationId
);
assert.ok(supplier, 'requirement text should be searchable through the existing public supplier provider');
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
assert.match(requirements, /Supplier terms are compared only when published values and exact units are available/);
assert.match(requirements, /not a quote, availability check or supply commitment/i);
const fitStart = requirements.indexOf('export function parseRequirementQuantity');
const fitEnd = requirements.indexOf('\nfunction supplierDiscoveryMarkup', fitStart);
assert.ok(fitStart >= 0 && fitEnd > fitStart, 'public supplier comparison helpers must be explicit and testable');
const fitContext = {};
vm.runInNewContext(
  requirements.slice(fitStart, fitEnd).replace(/^export /gm, '') +
    '\nglobalThis.parseRequirementQuantity = parseRequirementQuantity; globalThis.evaluatePublicSupplierFit = evaluatePublicSupplierFit;',
  fitContext,
);
const parseQuantity = fitContext.parseRequirementQuantity;
const evaluateFit = fitContext.evaluatePublicSupplierFit;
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

const shortlistStart = requirements.indexOf('export function normalizePublicSupplierSnapshot');
const shortlistEnd = requirements.indexOf('function loadDrafts', shortlistStart);
assert.ok(shortlistStart >= 0 && shortlistEnd > shortlistStart, 'public supplier snapshot and draft normalizers must be explicit and testable');
const shortlistContext = { Date, MAX_SHORTLIST_SUPPLIERS: 5, uid: () => 'test-draft-id' };
vm.runInNewContext(
  requirements.slice(shortlistStart, shortlistEnd).replace(/^export /gm, '') +
    '\nglobalThis.normalizePublicSupplierSnapshot = normalizePublicSupplierSnapshot; globalThis.addPublicSupplierToShortlist = addPublicSupplierToShortlist; globalThis.normalizeRequirementDraft = normalizeRequirementDraft;',
  shortlistContext,
);
const normalizeSnapshot = shortlistContext.normalizePublicSupplierSnapshot;
const addToShortlist = shortlistContext.addPublicSupplierToShortlist;
const publicCandidate = {
  source: 'supplier-network.public',
  entityType: 'supplier',
  organizationId: 'internal-org-id-must-not-persist',
  sourceEntityId: 'internal-source-id-must-not-persist',
  contactReference: 'private-contact-must-not-persist',
  profile: {
    displayName: 'Bishoftu Coffee Supplier',
    description: 'Public coffee supplier',
    businessCategories: ['AGRICULTURE'],
    serviceSummary: 'Washed coffee supply',
    privateEvidence: 'must-not-persist',
  },
  catalog: [{ productId: 'internal-product-id', productName: 'Washed Coffee', unit: 'kg', minimumOrderQuantity: 50, currency: 'ETB', leadTimeDays: 12, supplierSku: 'private-sku' }],
  capabilities: [{ code: 'COFFEE', name: 'Coffee processing', category: 'PROCESSING', privateId: 'hidden' }],
  serviceAreas: [{ displayName: 'Bishoftu', geoCode: 'ET-OR', countryCode: 'ET', internalId: 'hidden' }],
};
const safeSnapshot = normalizeSnapshot(publicCandidate, '2026-12-24T12:00:00.000Z');
assert.ok(safeSnapshot);
const serializedSnapshot = JSON.stringify(safeSnapshot);
for (const forbidden of ['internal-org-id-must-not-persist', 'internal-source-id-must-not-persist', 'private-contact-must-not-persist', 'internal-product-id', 'private-sku', 'must-not-persist', 'hidden']) {
  assert.equal(serializedSnapshot.includes(forbidden), false, 'shortlist snapshot must exclude ' + forbidden);
}
assert.equal(safeSnapshot.profile.displayName, 'Bishoftu Coffee Supplier');
assert.equal(safeSnapshot.catalog[0].minimumOrderQuantity, 50);
const firstSave = addToShortlist({ shortlist: [] }, publicCandidate, '2026-12-24T12:00:00.000Z');
assert.equal(firstSave.status, 'added');
assert.equal(firstSave.shortlist.length, 1);
const duplicateSave = addToShortlist({ shortlist: firstSave.shortlist }, publicCandidate, '2026-12-24T12:01:00.000Z');
assert.equal(duplicateSave.status, 'duplicate', 'saving the same public supplier twice must be idempotent');
assert.equal(duplicateSave.shortlist.length, 1);
const fullShortlist = Array.from({ length: 5 }, (_, index) => normalizeSnapshot({
  ...publicCandidate,
  profile: { ...publicCandidate.profile, displayName: 'Supplier ' + index },
}, '2026-12-24T12:00:00.000Z'));
const cappedSave = addToShortlist({ shortlist: fullShortlist }, {
  ...publicCandidate,
  profile: { ...publicCandidate.profile, displayName: 'Another Supplier' },
}, '2026-12-24T12:02:00.000Z');
assert.equal(cappedSave.status, 'full', 'the shortlist cap must reject additions rather than discard existing suppliers');
const normalizedDraft = shortlistContext.normalizeRequirementDraft({
  id: 'draft-with-shortlist',
  need: 'Coffee',
  shortlist: [{ ...safeSnapshot, contactReference: 'must-not-persist' }],
});
assert.equal(normalizedDraft.shortlist.length, 1);
assert.equal(JSON.stringify(normalizedDraft).includes('contactReference'), false);
const reviewedDraft = shortlistContext.normalizeRequirementDraft({
  id: 'draft-private-review',
  need: 'Coffee',
  shortlist: [{
    ...safeSnapshot,
    privateReview: { status: 'KEEP', note: 'Compare harvest timing <script>alert(1)</script>', updatedAt: '2026-12-24T12:30:00.000Z' },
    organizationId: 'must-not-persist',
  }],
});
assert.equal(reviewedDraft.shortlist[0].privateReview.status, 'KEEP');
assert.equal(reviewedDraft.shortlist[0].privateReview.note.length <= 500, true);
const questionsDraft = shortlistContext.normalizeRequirementDraft({
  id: 'draft-private-questions',
  need: 'Coffee',
  shortlist: [{
    ...safeSnapshot,
    privateReview: {
      status: 'KEEP',
      note: 'Internal review',
      clarificationQuestions: [
        'Can you confirm current harvest period?',
        'What quality grading documentation is available?',
        'Can you share current packaging options?',
        'What is the typical lead time?',
        'Can you confirm minimum order quantity?',
        'Which delivery areas are served?',
        'Can samples be arranged?',
        'Are export documents available?',
        'This ninth question must be capped.',
      ],
    },
  }],
});
assert.equal(questionsDraft.shortlist[0].privateReview.clarificationQuestions.length, 8);
const approvalDraft = shortlistContext.normalizeRequirementDraft({
  id: 'draft-approved-questions',
  need: 'Coffee',
  shortlist: [{
    ...safeSnapshot,
    privateReview: {
      status: 'KEEP',
      note: 'Never share this internal note',
      clarificationQuestions: ['Can you confirm current quality certificates?', 'What is your typical delivery lead time?'],
      shareApprovedQuestions: ['Can you confirm current quality certificates?', 'A question not in the private list'],
    },
  }],
});
assert.deepEqual(
  JSON.parse(JSON.stringify(approvalDraft.shortlist[0].privateReview.shareApprovedQuestions)),
  ['Can you confirm current quality certificates?'],
  'only existing buyer-authored questions may be approved for sharing',
);
assert.equal(questionsDraft.shortlist[0].privateReview.clarificationQuestions[0], 'Can you confirm current harvest period?');
assert.equal(JSON.stringify(questionsDraft).includes('This ninth question'), false);

const suggestionStart = requirements.indexOf('export function deriveClarificationQuestionSuggestions');
const suggestionEnd = requirements.indexOf('// Derive a local decision view', suggestionStart);
assert.ok(suggestionStart >= 0 && suggestionEnd > suggestionStart, 'clarification suggestions must be a pure deterministic helper');
const suggestionContext = {
  normalizePrivateSupplierReview: value => ({
    status: value?.status || 'CONSIDERING',
    note: String(value?.note || '').slice(0, 500),
    clarificationQuestions: Array.isArray(value?.clarificationQuestions) ? value.clarificationQuestions.slice(0, 8) : [],
    shareApprovedQuestions: Array.isArray(value?.shareApprovedQuestions) ? value.shareApprovedQuestions.filter(question => (value?.clarificationQuestions || []).includes(question)).slice(0, 8) : [],
  }),
};
vm.runInNewContext(
  requirements.slice(suggestionStart, suggestionEnd).replace(/^export /gm, '') +
    '\nglobalThis.deriveClarificationQuestionSuggestions = deriveClarificationQuestionSuggestions;',
  suggestionContext,
);
const deriveSuggestions = suggestionContext.deriveClarificationQuestionSuggestions;
const suggestions = deriveSuggestions(
  { quantity: '200 kg', location: 'Bishoftu' },
  { catalog: [], serviceAreas: [], capabilities: [], profile: { businessCategories: [] }, privateReview: { clarificationQuestions: ['Which delivery or service areas can you currently support?'] } },
);
assert.ok(suggestions.some(question => /product or service items/i.test(question)));
assert.ok(suggestions.some(question => /Bishoftu/i.test(question)));
assert.equal(suggestions.includes('Which delivery or service areas can you currently support?'), false,
  'already saved questions must not be suggested again');
const partialTermsSuggestions = deriveSuggestions(
  { quantity: '200 kg' },
  { catalog: [{ productName: 'Coffee', unit: null, minimumOrderQuantity: null, leadTimeDays: null }] },
);
assert.ok(partialTermsSuggestions.some(question => /unit of measure/i.test(question)));
assert.ok(partialTermsSuggestions.some(question => /minimum order quantity/i.test(question)));
assert.ok(partialTermsSuggestions.some(question => /lead time/i.test(question)));
assert.equal(suggestions.length <= 8, true);
assert.match(requirements, /add-suggested-clarification-question/);
assert.match(requirements, /Suggested from information not present in this saved snapshot/);
assert.match(requirements, /deterministic prompts derived only from absent fields/i);
assert.match(styles, /market-requirement-clarification-suggestions/);
assert.match(requirements, /data-supplier-question-input/);
assert.match(requirements, /add-clarification-question/);
assert.match(requirements, /remove-clarification-question/);
assert.match(requirements, /not been sent to the supplier/i);
assert.match(requirements, /Questions remain on this device/);
assert.match(styles, /market-requirement-clarifications/);
assert.equal(JSON.stringify(reviewedDraft).includes('must-not-persist'), false);
assert.match(requirements, /data-supplier-review/);
assert.match(requirements, /data-supplier-note/);
assert.match(requirements, /Your private assessment/);
assert.match(requirements, /Private note \(up to 500 characters\)/);
assert.match(requirements, /private supplier assessment was saved on this device only/i);
assert.match(requirements, /escapeHtml\(snapshot.privateReview\?\.note/);
assert.match(requirements, /normalizePrivateSupplierReview/);
assert.match(requirements, /NOT_SUITABLE/);
assert.match(requirements, /KEEP/);
assert.match(requirements, /data-requirement-action="save-supplier"/);
assert.match(requirements, /data-requirement-action="remove-shortlist"/);
assert.ok(requirements.includes('supplierShortlistMarkup(draft)'));
assert.ok(requirements.includes('saveJSONAsync(STORAGE_KEY, next)'));

const responseHelperStart = requirements.indexOf('function parseOptionalDecimal');
const responseHelperEnd = requirements.indexOf('function normalizePrivateSupplierReview', responseHelperStart);
assert.ok(responseHelperStart >= 0 && responseHelperEnd > responseHelperStart, 'supplier response helpers must be independently testable');
const responseContext = { uid: () => 'response-id' };
vm.runInNewContext(
  requirements.slice(responseHelperStart, responseHelperEnd).replace(/^export /gm, '') +
    '\nglobalThis.parseOptionalDecimal = parseOptionalDecimal; globalThis.normalizeSupplierResponse = normalizeSupplierResponse;',
  responseContext,
);
assert.equal(responseContext.parseOptionalDecimal('1,000').valid, false, 'ambiguous thousands separators must be rejected');
assert.equal(responseContext.parseOptionalDecimal('-1').valid, false);
assert.equal(responseContext.parseOptionalDecimal('0', { allowZero: true }).value, 0);
const normalizedResponse = responseContext.normalizeSupplierResponse({
  responseSummary: 'Indicative offer from external conversation',
  priceAmount: '125.50', currency: 'etb', priceUnit: 'kg', quantityBasis: 'per 1 kg',
  minimumOrderQuantity: '200', minimumOrderUnit: 'kg', leadTimeDays: '14',
  validUntil: '2027-01-15', includedCosts: 'Transport included to Bishoftu',
  taxTreatment: 'VAT excluded', conditions: 'Subject to final quality inspection',
  notes: 'Buyer private note', recordedAt: '2026-12-24T10:00:00.000Z',
});
assert.equal(normalizedResponse.priceAmount, 125.5);
assert.equal(normalizedResponse.currency, 'ETB');
assert.equal(normalizedResponse.source, 'BUYER_RECORDED_EXTERNAL_REPLY');
assert.equal(normalizedResponse.minimumOrderQuantity, 200);
assert.equal(normalizedResponse.leadTimeDays, 14);
const correctedResponse = responseContext.normalizeSupplierResponse({
  ...normalizedResponse,
  responseSummary: 'Corrected price after buyer rechecked message',
  priceAmount: '127.25',
  updatedAt: '2026-12-24T12:00:00.000Z',
  revisionHistory: [{
    ...normalizedResponse,
    supersededAt: '2026-12-24T12:00:00.000Z',
    correctionNote: 'Corrected transcription',
  }],
});
assert.equal(correctedResponse.id, normalizedResponse.id, 'correction must retain response identity');
assert.equal(correctedResponse.priceAmount, 127.25);
assert.equal(correctedResponse.revisionHistory.length, 1);
assert.equal(correctedResponse.revisionHistory[0].priceAmount, 125.5, 'previous commercial terms must remain available');
assert.equal(correctedResponse.revisionHistory[0].correctionNote, 'Corrected transcription');
assert.equal(correctedResponse.updatedAt, '2026-12-24T12:00:00.000Z');
const tenRevisions = responseContext.normalizeSupplierResponse({
  responseSummary: 'Current response',
  revisionHistory: Array.from({ length: 12 }, (_, index) => ({
    responseSummary: 'Prior version ' + index,
    priceAmount: String(100 + index),
    supersededAt: '2026-12-24T12:00:00.000Z',
  })),
});
assert.equal(tenRevisions.revisionHistory.length, 10, 'normalization must bound correction history');
assert.equal(tenRevisions.revisionHistory[0].responseSummary, 'Prior version 0', 'bounded history preserves earliest versions');
assert.match(requirements, /Correct recorded response/);
assert.match(requirements, /10-correction limit/);
assert.match(requirements, /previous version will be preserved locally/);
assert.match(requirements, /Correction history/);
assert.equal(responseContext.normalizeSupplierResponse({ responseSummary: 'x', priceAmount: '1,2' }).priceAmount, null);
assert.equal(responseContext.normalizeSupplierResponse({ responseSummary: 'x', minimumOrderQuantity: '0' }).minimumOrderQuantity, null, 'zero minimum quantities must be left unstated rather than treated as a valid MOQ');
assert.equal(responseContext.normalizeSupplierResponse({ responseSummary: 'x', validUntil: 'not-a-date' }).validUntil, '');
assert.equal(responseContext.normalizeSupplierResponse({ responseSummary: 'x', validUntil: '2027-02-31' }).validUntil, '', 'calendar-invalid dates must be rejected');
assert.match(requirements, /Response comparison · buyer-entered records/);
assert.match(requirements, /same stated basis/);
assert.match(requirements, /not independently verified/);
assert.match(requirements, /not a verified supplier message or Commerce Quote/);
assert.match(requirements, /record-supplier-response/);
assert.match(requirements, /no Quote or Order was created/i);
assert.match(requirements, /Up to 10 response records/);
assert.match(requirements, /How received \(buyer-entered\)/);
assert.match(requirements, /Date received \(as recorded\)/);
assert.match(requirements, /Private source reference/);
assert.match(requirements, /do not verify sender identity, authenticity, delivery or terms/i);
assert.match(requirements, /Receipt channel \(buyer-entered\)/);
assert.match(requirements, /Receipt date \(buyer-entered\)/);
assert.match(requirements, /Private source reference:/);
const responseFieldsStart = requirements.indexOf('function normalizeSupplierResponseFields');
const responseFieldsEnd = requirements.indexOf('function normalizeSupplierResponseRevision', responseFieldsStart);
assert.ok(responseFieldsStart >= 0 && responseFieldsEnd > responseFieldsStart, 'supplier response provenance normalization must be testable');
const responseFieldsContext = {
  uid: () => 'generated-response-id',
  parseOptionalDecimal: (value, options = {}) => {
    if (value == null || String(value).trim() === '') return { valid: true, value: null };
    const number = Number(value);
    return { valid: Number.isFinite(number) && (options.allowZero ? number >= 0 : number > 0), value: number };
  },
};
vm.runInNewContext(
  requirements.slice(responseFieldsStart, responseFieldsEnd) +
    '\nglobalThis.normalizeSupplierResponseFields = normalizeSupplierResponseFields;',
  responseFieldsContext,
);
const normalizeResponseFields = responseFieldsContext.normalizeSupplierResponseFields;
const receipt = normalizeResponseFields({
  responseSummary: 'Supplier stated ETB 125 per kg',
  receivedVia: 'WRITTEN_MESSAGE',
  receivedOn: '2027-01-15',
  sourceReference: 'Offer letter REF-42',
});
assert.equal(receipt.source, 'BUYER_RECORDED_EXTERNAL_REPLY');
assert.equal(receipt.receivedVia, 'WRITTEN_MESSAGE');
assert.equal(receipt.receivedOn, '2027-01-15');
assert.equal(receipt.sourceReference, 'Offer letter REF-42');
assert.equal(normalizeResponseFields({ responseSummary: 'Legacy response' }).receivedVia, '');
assert.equal(normalizeResponseFields({ responseSummary: 'Invalid channel', receivedVia: 'WHATSAPP_SECRET' }).receivedVia, '');
assert.equal(normalizeResponseFields({ responseSummary: 'Invalid date', receivedOn: '2027-02-31' }).receivedOn, '');
assert.equal(normalizeResponseFields({ responseSummary: 'Bad date', receivedOn: 'not-a-date' }).receivedOn, '');
assert.equal(normalizeResponseFields({ responseSummary: 'Long ref', sourceReference: 'x'.repeat(150) }).sourceReference.length, 120);

assert.match(styles, /market-requirement-response-entry/);

const comparisonStart = requirements.indexOf('export function deriveLocalSupplierResponseComparison');
const comparisonEnd = requirements.indexOf('function supplierResponseComparisonMarkup', comparisonStart);
assert.ok(comparisonStart >= 0 && comparisonEnd > comparisonStart, 'response comparison must be a pure projection');
const comparisonContext = {
  MAX_SHORTLIST_SUPPLIERS: 5,
  normalizeSupplierResponse: value => ({ ...value, responseSummary: value.responseSummary || 'Recorded response' }),
  normalizePrivateSupplierReview: value => ({ supplierResponses: Array.isArray(value?.supplierResponses) ? value.supplierResponses : [] }),
};
vm.runInNewContext(
  requirements.slice(comparisonStart, comparisonEnd).replace(/^export /gm, '') +
    '\nglobalThis.deriveLocalSupplierResponseComparison = deriveLocalSupplierResponseComparison;',
  comparisonContext,
);
const comparison = comparisonContext.deriveLocalSupplierResponseComparison({
  shortlist: [
    { fingerprint: 'a', profile: { displayName: 'Supplier A' }, privateReview: { supplierResponses: [{ id: 'a1', priceAmount: 120, currency: 'ETB', priceUnit: 'kg', quantityBasis: 'per 1 kg', includedCosts: 'transport included', taxTreatment: 'VAT excluded' }] } },
    { fingerprint: 'b', profile: { displayName: 'Supplier B' }, privateReview: { supplierResponses: [{ id: 'b1', priceAmount: 130, currency: 'ETB', priceUnit: 'KG', quantityBasis: 'per 1 kg', includedCosts: 'transport included', taxTreatment: 'VAT excluded' }] } },
    { fingerprint: 'c', profile: { displayName: 'Supplier C' }, privateReview: { supplierResponses: [{ id: 'c1', priceAmount: 90, currency: 'USD', priceUnit: 'kg', quantityBasis: 'per 1 kg', includedCosts: 'transport included', taxTreatment: 'VAT excluded' }] } },
    { fingerprint: 'd', profile: { displayName: 'Supplier D' }, privateReview: { supplierResponses: [{ id: 'd1', priceAmount: 80, currency: 'ETB', priceUnit: 'kg', quantityBasis: 'per 1 kg', includedCosts: 'transport excluded', taxTreatment: 'VAT excluded' }] } },
  ],
});
assert.equal(comparison.groups.length, 1, 'different currency or included-cost treatment must not be grouped');
assert.deepEqual(JSON.parse(JSON.stringify(comparison.groups[0].entries.map(item => item.supplierName))), ['Supplier A', 'Supplier B']);
assert.equal(comparison.entries.find(item => item.response.id === 'c1').directlyComparable, false);
assert.equal(comparison.entries.find(item => item.response.id === 'd1').directlyComparable, false);
const duplicateIdComparison = comparisonContext.deriveLocalSupplierResponseComparison({ shortlist: [
  { fingerprint: 'same-id-a', profile: { displayName: 'Same ID A' }, privateReview: { supplierResponses: [{ id: 'shared', priceAmount: 10, currency: 'ETB', priceUnit: 'kg', quantityBasis: 'per kg', includedCosts: 'included', taxTreatment: 'excluded' }] } },
  { fingerprint: 'same-id-b', profile: { displayName: 'Same ID B' }, privateReview: { supplierResponses: [{ id: 'shared', priceAmount: 10, currency: 'USD', priceUnit: 'kg', quantityBasis: 'per kg', includedCosts: 'included', taxTreatment: 'excluded' }] } },
] });
assert.equal(duplicateIdComparison.entries.every(item => !item.directlyComparable), true, 'duplicate local IDs must not make incompatible prices comparable');
const reportStart = requirements.indexOf('export function buildLocalSupplierCommercialComparisonReport');
const reportEnd = requirements.indexOf('function downloadLocalSupplierCommercialComparisonReport', reportStart);
assert.ok(reportStart >= 0 && reportEnd > reportStart, 'private commercial comparison report must be a pure local projection');
const reportContext = comparisonContext;
vm.runInNewContext(
  requirements.slice(reportStart, reportEnd).replace(/^export /gm, '') +
    '\nglobalThis.buildLocalSupplierCommercialComparisonReport = buildLocalSupplierCommercialComparisonReport;',
  reportContext,
);
const commercialReport = reportContext.buildLocalSupplierCommercialComparisonReport({
  need: 'Washed coffee',
  quantity: '200 kg',
  location: 'Bishoftu',
  shortlist: [
    { fingerprint: 'a', profile: { displayName: 'Supplier A' }, privateReview: { supplierResponses: [{
      id: 'a1', responseSummary: 'Offer summary', priceAmount: 120, currency: 'ETB', priceUnit: 'kg',
      quantityBasis: 'per 1 kg', includedCosts: 'transport included', taxTreatment: 'VAT excluded',
      recordedAt: '2026-12-24T10:00:00Z', revisionHistory: [{ responseSummary: 'Old price', priceAmount: 115, currency: 'ETB', priceUnit: 'kg', supersededAt: '2026-12-24T09:00:00Z', correctionNote: 'Buyer corrected transcription' }],
    }] } },
    { fingerprint: 'b', profile: { displayName: 'Supplier B' }, privateReview: { supplierResponses: [{
      id: 'b1', responseSummary: 'Different cost basis', priceAmount: 130, currency: 'ETB', priceUnit: 'kg',
      quantityBasis: 'per 1 kg', includedCosts: 'transport excluded', taxTreatment: 'VAT excluded',
    }] } },
  ],
});
assert.match(commercialReport, /BUYER-PRIVATE LOCAL REPORT/);
assert.ok(commercialReport.includes('\n## Requirement\n'), 'report sections must be separated by real newlines');
assert.match(commercialReport, /Supplier A/);
assert.match(commercialReport, /Supplier B/);
assert.match(commercialReport, /Correction versions preserved: 1/);
assert.match(commercialReport, /Preserved correction history:/);
assert.match(commercialReport, /Old price — 115 ETB \/ kg — correction note: Buyer corrected transcription/);
assert.match(commercialReport, /Minimum order: not stated/);
assert.match(commercialReport, /Comparison gaps: No matching second response/);
assert.match(commercialReport, /not a Commerce Quote/);
assert.match(requirements, /download-commercial-comparison/);
assert.match(requirements, /Download private commercial comparison/);

const dossierStart = requirements.indexOf('export function buildPrivateSourcingDecisionDossier');
const dossierEnd = requirements.indexOf('function downloadPrivateSourcingDecisionDossier', dossierStart);
assert.ok(dossierStart >= 0 && dossierEnd > dossierStart, 'private sourcing dossier builder must be a pure, testable local projection');
const dossierContext = {
  normalizeRequirementDraft: value => value,
  deriveLocalSupplierDecisionWorkspace: value => ({
    counts: { total: value.shortlist.length, considering: 1, keep: 1, notSuitable: 0, withEvidenceGaps: 1, reviewComplete: 0 },
    rows: value.shortlist.map((snapshot, index) => ({
      gaps: index === 0 ? ['Lead time not published'] : ['No public catalog items saved'],
    })),
  }),
  normalizeSupplierResponseReview: value => ({
    status: value?.status || 'NOT_REVIEWED',
    note: value?.note || '',
    recordedAt: value?.recordedAt || '',
    history: Array.isArray(value?.history) ? value.history : [],
  }),
  normalizePrivateSupplierReview: value => ({
    status: value?.status || 'CONSIDERING',
    note: value?.note || '',
    clarificationQuestions: value?.clarificationQuestions || [],
    shareApprovedQuestions: value?.shareApprovedQuestions || [],
    supplierResponses: value?.supplierResponses || [],
    communicationLog: value?.communicationLog || [],
  }),
  buildLocalSourcingBrief: value => [
    'BUYER-PRIVATE WORKING COPY',
    ...(value.shortlist || []).flatMap(snapshot => [
      snapshot.privateReview?.note || '',
      ...(snapshot.privateReview?.clarificationQuestions || []),
    ]),
  ].join('\\n'),
  buildLocalSupplierCommercialComparisonReport: reportContext.buildLocalSupplierCommercialComparisonReport,
};
vm.runInNewContext(
  requirements.slice(dossierStart, dossierEnd).replace(/^export /gm, '') +
    '\nglobalThis.buildPrivateSourcingDecisionDossier = buildPrivateSourcingDecisionDossier;',
  dossierContext,
);
const buildDossier = dossierContext.buildPrivateSourcingDecisionDossier;
const dossier = buildDossier({
  id: 'local-requirement-1',
  need: 'Washed coffee',
  quantity: '200 kg',
  location: 'Bishoftu',
  neededBy: '2027-02-01',
  details: 'Export grade',
  updatedAt: '2026-12-24T12:00:00Z',
  shortlist: [
    {
      ...safeSnapshot,
      fingerprint: 'private-supplier-a',
      profile: { displayName: 'Supplier A' },
      savedAt: '2026-12-23T10:00:00Z',
      privateReview: {
        status: 'KEEP',
        note: 'PRIVATE DECISION NOTE',
        clarificationQuestions: ['PRIVATE UNSHARED QUESTION', 'Can you confirm lead time?'],
        shareApprovedQuestions: ['Can you confirm lead time?'],
        supplierResponses: [{
          id: 'response-a',
          responseSummary: 'Buyer-recorded terms',
          priceAmount: 120,
          currency: 'ETB',
          priceUnit: 'kg',
          quantityBasis: 'per 1 kg',
          includedCosts: 'transport included',
          taxTreatment: 'VAT excluded',
          receivedVia: 'WRITTEN_MESSAGE',
          receivedOn: '2026-12-23',
          sourceReference: 'PRIVATE SOURCE REF',
          notes: 'PRIVATE RESPONSE NOTE',
          revisionHistory: [{ responseSummary: 'Old response', correctionNote: 'PRIVATE CORRECTION' }],
        }],
        communicationLog: [{ kind: 'REPLY_RECEIVED', recordedAt: '2026-12-23T11:00:00Z', note: 'PRIVATE INTERACTION NOTE' }],
      },
    },
    {
      ...safeSnapshot,
      fingerprint: 'private-supplier-b',
      profile: { displayName: 'Supplier B' },
      privateReview: { status: 'CONSIDERING', clarificationQuestions: [], shareApprovedQuestions: [], supplierResponses: [], communicationLog: [] },
    },
  ],
});
assert.match(dossier, /BUYER-PRIVATE DEVICE-LOCAL RECORD/);
assert.match(dossier, /Decision overview/);
assert.match(dossier, /Supplier follow-up register/);
assert.match(dossier, /PRIVATE DECISION NOTE/);
assert.match(dossier, /PRIVATE UNSHARED QUESTION/);
assert.match(dossier, /selected for supplier-safe draft only; not sent/);
assert.match(dossier, /PRIVATE INTERACTION NOTE/);
assert.match(dossier, /PRIVATE RESPONSE NOTE/);
assert.match(dossier, /PRIVATE SOURCE REF/);
assert.match(dossier, /PRIVATE CORRECTION/);
assert.match(dossier, /not a supplier-authored Proposal/);
assert.match(requirements, /download-private-sourcing-dossier/);
assert.match(requirements, /Download private sourcing decision dossier/);
assert.match(requirements, /Buyer-private; not supplier-safe/);



const termsStart = requirements.indexOf('export function evaluateLocalSupplierResponseTerms');
const termsEnd = requirements.indexOf('function supplierResponseComparisonMarkup', termsStart);
assert.ok(termsStart >= 0 && termsEnd > termsStart, 'local response term review must be a pure projection');
const termsContext = {
  parseRequirementQuantity: value => {
    const match = String(value || '').trim().match(/^(\d+(?:\.\d+)?)\s*([a-zA-Z][a-zA-Z0-9/_-]{0,19})$/);
    return match ? { quantity: Number(match[1]), unit: match[2].toLowerCase() } : null;
  },
};
vm.runInNewContext(
  requirements.slice(termsStart, termsEnd).replace(/^export /gm, '') +
    '\nglobalThis.evaluateLocalSupplierResponseTerms = evaluateLocalSupplierResponseTerms;',
  termsContext,
);
const evaluateTerms = termsContext.evaluateLocalSupplierResponseTerms;
const baseTerms = {
  priceAmount: 125, currency: 'ETB', priceUnit: 'kg', quantityBasis: 'per 1 kg',
  minimumOrderQuantity: 250, minimumOrderUnit: 'KG', leadTimeDays: 14,
  validUntil: '2027-01-15', includedCosts: 'Transport included', taxTreatment: 'VAT excluded',
  conditions: 'Subject to inspection',
};
const belowMinimumTermReview = evaluateTerms({ quantity: '200 kg' }, baseTerms);
assert.equal(belowMinimumTermReview.minimumOrderStatus, 'BELOW_REPORTED_MINIMUM');
assert.equal(belowMinimumTermReview.recordedCount, 10);
assert.equal(belowMinimumTermReview.missingFields.length, 0);
const atMinimumTermReview = evaluateTerms({ quantity: '250 kg' }, baseTerms);
assert.equal(atMinimumTermReview.minimumOrderStatus, 'AT_OR_ABOVE_REPORTED_MINIMUM');
assert.equal(evaluateTerms({ quantity: '250 litre' }, baseTerms).minimumOrderStatus, 'UNIT_DIFFERS');
assert.equal(evaluateTerms({ quantity: 'unclear' }, baseTerms).minimumOrderStatus, 'REQUIREMENT_QUANTITY_UNCLEAR');
assert.equal(evaluateTerms({ quantity: '200 kg' }, { ...baseTerms, minimumOrderQuantity: null }).minimumOrderStatus, 'MINIMUM_NOT_STATED');
const gaps = evaluateTerms({ quantity: '200 kg' }, { responseSummary: 'A response' });
assert.equal(gaps.recordedCount, 0);
assert.ok(gaps.missingFields.includes('Price amount'));
assert.ok(gaps.missingFields.includes('Tax treatment'));
assert.match(requirements, /Recorded terms review/);
assert.match(requirements, /Requested quantity check:/);
assert.match(requirements, /not independent verification/);
assert.match(styles, /market-requirement-response-term-review/);


assert.match(requirements, /Saved supplier shortlist/);
assert.match(requirements, /may be out of date/);
assert.match(requirements, /private to this device/i);
assert.ok(requirements.includes('escapeHtml(name)'));
assert.ok(requirements.includes('escapeHtml(name)'));
assert.ok(requirements.includes('escapeHtml(name)'));



const decisionStart = requirements.indexOf('export function deriveLocalSupplierDecisionWorkspace');
const decisionEnd = requirements.indexOf('// Build a buyer-controlled Markdown brief', decisionStart);
assert.ok(decisionStart >= 0 && decisionEnd > decisionStart, 'local supplier decision workspace must be a pure, testable projection');
const decisionContext = {
  MAX_SHORTLIST_SUPPLIERS: 5,
  normalizePrivateSupplierReview: value => ({
    status: ['CONSIDERING', 'KEEP', 'NOT_SUITABLE'].includes(value?.status) ? value.status : 'CONSIDERING',
    note: String(value?.note || '').trim().slice(0, 500),
    clarificationQuestions: Array.isArray(value?.clarificationQuestions) ? value.clarificationQuestions.slice(0, 8) : [],
    shareApprovedQuestions: Array.isArray(value?.shareApprovedQuestions) ? value.shareApprovedQuestions.filter(question => (value?.clarificationQuestions || []).includes(question)).slice(0, 8) : [],
  }),
};
vm.runInNewContext(
  requirements.slice(decisionStart, decisionEnd).replace(/^export /gm, '') +
    '\nglobalThis.deriveLocalSupplierDecisionWorkspace = deriveLocalSupplierDecisionWorkspace;',
  decisionContext,
);
const deriveDecision = decisionContext.deriveLocalSupplierDecisionWorkspace;
const decision = deriveDecision({
  shortlist: [
    { ...safeSnapshot, privateReview: { status: 'KEEP', note: 'Private rationale' } },
    { ...safeSnapshot, fingerprint: 'needs-review', profile: { displayName: 'Supplier needing evidence' }, catalog: [], serviceAreas: [], capabilities: [], privateReview: { status: 'CONSIDERING' } },
    { ...safeSnapshot, fingerprint: 'rejected', privateReview: { status: 'NOT_SUITABLE' } },
  ],
});
assert.deepEqual(JSON.parse(JSON.stringify(decision.counts)), {
  total: 3, considering: 1, keep: 1, notSuitable: 1, withEvidenceGaps: 1, reviewComplete: 2,
});
assert.equal(decision.rows[0].reviewComplete, true);
assert.equal(decision.rows[0].notePresent, true);
assert.ok(decision.rows[1].gaps.length >= 4);
assert.equal(decision.rows[1].reviewComplete, false);
assert.equal(decision.rows[2].status, 'NOT_SUITABLE');
assert.match(requirements, /Decision workspace/);
assert.match(requirements, /Information to verify:/);
assert.match(requirements, /not proof that a supplier lacks the capability/i);
assert.match(requirements, /deriveLocalSupplierDecisionWorkspace\(draft\)/);
assert.match(styles, /market-requirement-decision-metrics/);
assert.match(styles, /@media \(max-width: 480px\)/);


const briefStart = requirements.indexOf('export function buildLocalSourcingBrief');
const briefEnd = requirements.indexOf('function downloadLocalSourcingBrief', briefStart);
assert.ok(briefStart >= 0 && briefEnd > briefStart, 'local sourcing brief builder must be a pure, testable function');
const briefContext = {
  MAX_SHORTLIST_SUPPLIERS: 5,
  normalizePrivateSupplierReview: value => ({
    status: ['CONSIDERING', 'KEEP', 'NOT_SUITABLE'].includes(value?.status) ? value.status : 'CONSIDERING',
    note: String(value?.note || '').trim().slice(0, 500),
    clarificationQuestions: Array.isArray(value?.clarificationQuestions) ? value.clarificationQuestions.slice(0, 8) : [],
    shareApprovedQuestions: Array.isArray(value?.shareApprovedQuestions) ? value.shareApprovedQuestions.filter(question => (value?.clarificationQuestions || []).includes(question)).slice(0, 8) : [],
  }),
};
vm.runInNewContext(
  requirements.slice(briefStart, briefEnd).replace(/^export /gm, '') +
    '\nglobalThis.buildLocalSourcingBrief = buildLocalSourcingBrief;',
  briefContext,
);
const buildBrief = briefContext.buildLocalSourcingBrief;
const briefDraft = {
  need: 'Washed coffee for export',
  quantity: '200 kg',
  location: 'Bishoftu',
  neededBy: '2027-02-01',
  details: 'Moisture and quality specifications',
  shortlist: [{
    ...safeSnapshot,
    privateReview: {
      status: 'KEEP',
      note: 'Private note: compare harvest timing before any commitment.',
    },
  }],
};
const privateBrief = buildBrief(briefDraft, { includePrivateReview: true });
const supplierBrief = buildBrief(briefDraft, { includePrivateReview: false });
assert.match(privateBrief, /BUYER-PRIVATE WORKING COPY/);
assert.match(privateBrief, /BUYER-PRIVATE assessment: Keep on shortlist/);
assert.match(privateBrief, /Private note: compare harvest timing/);
const questionsBrief = buildBrief({
  ...briefDraft,
  shortlist: [{
    ...safeSnapshot,
    privateReview: {
      status: 'KEEP',
      note: 'Do not share this note',
      clarificationQuestions: ['Can you confirm current quality certificates?'],
    },
  }],
}, { includePrivateReview: true });
const safeQuestionsBrief = buildBrief({
  ...briefDraft,
  shortlist: [{
    ...safeSnapshot,
    privateReview: {
      status: 'KEEP',
      note: 'Do not share this note',
      clarificationQuestions: ['Can you confirm current quality certificates?'],
    },
  }],
}, { includePrivateReview: false });
assert.match(questionsBrief, /BUYER-PRIVATE unsent clarification questions/);
assert.match(questionsBrief, /Can you confirm current quality certificates/);
assert.doesNotMatch(safeQuestionsBrief, /quality certificates|Do not share this note|BUYER-PRIVATE/);
const approvedShareBrief = buildBrief({
  ...briefDraft,
  shortlist: [{
    ...safeSnapshot,
    privateReview: {
      status: 'KEEP',
      note: 'Never share this internal note',
      clarificationQuestions: [
        'Can you confirm current quality certificates?',
        'What is your typical delivery lead time?',
      ],
      shareApprovedQuestions: ['Can you confirm current quality certificates?'],
    },
  }],
}, { includePrivateReview: false });
assert.match(approvedShareBrief, /Buyer-selected questions for supplier review/);
assert.match(approvedShareBrief, /Can you confirm current quality certificates/);
assert.doesNotMatch(approvedShareBrief, /typical delivery lead time|Never share this internal note|BUYER-PRIVATE|Keep on shortlist/,
  'supplier-shareable draft may include only explicitly approved questions, never private notes or unapproved questions');
assert.match(requirements, /toggle-share-clarification-question/);
assert.match(requirements, /Include in shareable brief/);
assert.match(requirements, /This does not send anything/);

const previewStart = requirements.indexOf('export function buildSupplierBriefPreviewMarkup');
const previewEnd = requirements.indexOf('function supplierBriefPreviewMarkup', previewStart);
assert.ok(previewStart >= 0 && previewEnd > previewStart, 'supplier-safe preview builder must be a pure, testable helper');
const previewContext = {
  MAX_SHORTLIST_SUPPLIERS: 5,
  normalizePrivateSupplierReview: value => ({
    status: value?.status || 'CONSIDERING',
    note: String(value?.note || '').slice(0, 500),
    clarificationQuestions: Array.isArray(value?.clarificationQuestions) ? value.clarificationQuestions.slice(0, 8) : [],
    shareApprovedQuestions: Array.isArray(value?.shareApprovedQuestions)
      ? value.shareApprovedQuestions.filter(question => (value?.clarificationQuestions || []).includes(question)).slice(0, 8) : [],
  }),
  buildLocalSourcingBrief: buildBrief,
  escapeHtml: value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'),
};
vm.runInNewContext(
  requirements.slice(previewStart, previewEnd).replace(/^export /gm, '') +
    '\nglobalThis.buildSupplierBriefPreviewMarkup = buildSupplierBriefPreviewMarkup;',
  previewContext,
);
const previewMarkup = previewContext.buildSupplierBriefPreviewMarkup({
  ...briefDraft,
  details: '<img src=x onerror=alert(1)>',
  shortlist: [{
    ...safeSnapshot,
    privateReview: {
      status: 'KEEP',
      note: 'PRIVATE NOTE MUST NOT APPEAR',
      clarificationQuestions: ['Approved question?', 'Unapproved question?'],
      shareApprovedQuestions: ['Approved question?'],
    },
  }],
});
assert.match(previewMarkup, /Review supplier-safe brief/);
assert.match(previewMarkup, /1 buyer-approved question included/);
assert.match(previewMarkup, /Approved question\?/);
assert.doesNotMatch(previewMarkup, /Unapproved question\?|PRIVATE NOTE MUST NOT APPEAR|Keep on shortlist/);
assert.match(previewMarkup, /Private assessments excluded/);
assert.match(previewMarkup, /Private notes excluded/);
assert.match(previewMarkup, /Unapproved questions excluded/);
assert.match(previewMarkup, /&lt;img src=x onerror=alert\(1\)&gt;/, 'preview must HTML-escape buyer-entered content');
assert.match(previewMarkup, /not sent/);
assert.match(requirements, /preview-supplier-brief/);
assert.match(requirements, /Open and review the supplier-safe preview before downloading/);
assert.match(requirements, /Download reviewed supplier-safe brief/);
assert.match(requirements, /No supplier contact, invitation, message or submission occurs/);

const messageStart = requirements.indexOf('export function buildSupplierSpecificMessageDraft');
const messageEnd = requirements.indexOf('export function buildSupplierSpecificMessagePreviewMarkup', messageStart);
assert.ok(messageStart >= 0 && messageEnd > messageStart, 'supplier-specific message draft builder must be a pure, testable helper');
const messageContext = {
  MAX_SHORTLIST_SUPPLIERS: 5,
  normalizePrivateSupplierReview: value => ({
    status: value?.status || 'CONSIDERING',
    note: String(value?.note || '').slice(0, 500),
    clarificationQuestions: Array.isArray(value?.clarificationQuestions) ? value.clarificationQuestions.slice(0, 8) : [],
    shareApprovedQuestions: Array.isArray(value?.shareApprovedQuestions)
      ? value.shareApprovedQuestions.filter(question => (value?.clarificationQuestions || []).includes(question)).slice(0, 8) : [],
  }),
};
vm.runInNewContext(
  requirements.slice(messageStart, messageEnd).replace(/^export /gm, '') +
    '\nglobalThis.buildSupplierSpecificMessageDraft = buildSupplierSpecificMessageDraft;',
  messageContext,
);
const buildMessage = messageContext.buildSupplierSpecificMessageDraft;
const messageDraft = {
  need: 'Washed coffee',
  quantity: '200 kg',
  location: 'Bishoftu',
  neededBy: '2027-02-01',
  details: 'Grade 1; moisture below 12%',
  shortlist: [
    {
      fingerprint: 'supplier-one',
      profile: { displayName: 'Supplier One' },
      privateReview: {
        note: 'PRIVATE SUPPLIER ONE NOTE',
        status: 'KEEP',
        clarificationQuestions: ['Approved question?', 'Do not disclose this unapproved question?'],
        shareApprovedQuestions: ['Approved question?'],
      },
    },
    {
      fingerprint: 'supplier-two',
      profile: { displayName: 'Competitor Supplier Two' },
      privateReview: { note: 'OTHER SUPPLIER PRIVATE NOTE' },
    },
  ],
};
const supplierOneMessage = buildMessage(messageDraft, 'supplier-one');
assert.equal(supplierOneMessage.supplierName, 'Supplier One');
assert.match(supplierOneMessage.subject, /Washed coffee/);
assert.match(supplierOneMessage.body, /200 kg/);
assert.match(supplierOneMessage.body, /Bishoftu/);
assert.match(supplierOneMessage.body, /Approved question\?/);
assert.doesNotMatch(supplierOneMessage.body, /unapproved question|PRIVATE SUPPLIER|Competitor Supplier|OTHER SUPPLIER/);
assert.match(supplierOneMessage.body, /not an order/i);
assert.equal(buildMessage(messageDraft, 'missing-supplier'), null);
const messagePreviewStart = requirements.indexOf('export function buildSupplierSpecificMessagePreviewMarkup');
const messagePreviewEnd = requirements.indexOf('function downloadSupplierMessageDraft', messagePreviewStart);
assert.ok(messagePreviewStart >= 0 && messagePreviewEnd > messagePreviewStart);
const messagePreviewContext = {
  buildSupplierSpecificMessageDraft: buildMessage,
  escapeHtml: value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'),
};
vm.runInNewContext(
  requirements.slice(messagePreviewStart, messagePreviewEnd).replace(/^export /gm, '') +
    '\nglobalThis.buildSupplierSpecificMessagePreviewMarkup = buildSupplierSpecificMessagePreviewMarkup;',
  messagePreviewContext,
);
const safeMessagePreview = messagePreviewContext.buildSupplierSpecificMessagePreviewMarkup(messageDraft, 'supplier-one');
assert.match(safeMessagePreview, /Prepared for Supplier One only/);
assert.match(safeMessagePreview, /No recipient or contact details are included/);
assert.match(safeMessagePreview, /independently verified/);
assert.doesNotMatch(safeMessagePreview, /Competitor Supplier Two|PRIVATE SUPPLIER ONE NOTE|OTHER SUPPLIER PRIVATE NOTE|unapproved question/);
const unsafeMessageDraft = {
  ...messageDraft,
  details: '<script>alert(1)</script>',
  shortlist: [{ fingerprint: 'unsafe', profile: { displayName: '<img src=x>' }, privateReview: {} }],
};
const escapedMessagePreview = messagePreviewContext.buildSupplierSpecificMessagePreviewMarkup(unsafeMessageDraft, 'unsafe');
assert.match(escapedMessagePreview, /&lt;img src=x&gt;/);
assert.match(escapedMessagePreview, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
assert.match(requirements, /prepare-supplier-message/);
assert.match(requirements, /Download message draft/);
assert.match(requirements, /Open the supplier-specific message preview before downloading/);
assert.match(requirements, /Supplier-specific message draft prepared locally/);
assert.match(requirements, /No recipient or contact details are included/);

const reviewStart = requirements.indexOf('function normalizePrivateSupplierReview');
const reviewEnd = requirements.indexOf('function normalizeShortlistEntry', reviewStart);
assert.ok(reviewStart >= 0 && reviewEnd > reviewStart, 'private supplier review normalization must remain testable');
const reviewContext = {
  normalizeSupplierResponse: value => ({ ...value, revisionHistory: (Array.isArray(value?.revisionHistory) ? value.revisionHistory : []).slice(0, 10) }),
};
vm.runInNewContext(
  requirements.slice(reviewStart, reviewEnd).replace(/^export /gm, '') +
    '\nglobalThis.normalizePrivateSupplierReview = normalizePrivateSupplierReview;',
  reviewContext,
);
const normalizedInteractionReview = reviewContext.normalizePrivateSupplierReview({
  communicationLog: [
    { kind: 'SENT_EXTERNALLY', note: 'Sent through verified email', recordedAt: '2026-12-24T10:00:00Z' },
    { kind: 'REPLY_RECEIVED', note: 'Supplier indicated next harvest availability', recordedAt: '2026-12-24T11:00:00Z' },
    { kind: 'UNKNOWN_KIND', note: 'Fallback note', recordedAt: '2026-12-24T12:00:00Z' },
    ...Array.from({ length: 22 }, (_, index) => ({ kind: 'FOLLOW_UP_NOTE', note: 'Entry ' + index, recordedAt: '2026-12-24T13:00:00Z' })),
  ],
});
assert.equal(normalizedInteractionReview.communicationLog.length, 20);
const normalizedRevisionReview = reviewContext.normalizePrivateSupplierReview({
  supplierResponses: [{
    id: 'revision-check',
    responseSummary: 'Current terms',
    revisionHistory: Array.from({ length: 12 }, (_, index) => ({
      responseSummary: 'Previous ' + index,
      priceAmount: index + 1,
      supersededAt: '2026-12-24T10:00:00Z',
    })),
  }],
});
assert.equal(normalizedRevisionReview.supplierResponses[0].revisionHistory.length, 10);
assert.equal(normalizedRevisionReview.supplierResponses[0].revisionHistory[0].responseSummary, 'Previous 0');
assert.equal(normalizedInteractionReview.communicationLog[0].note, 'Sent through verified email');
assert.equal(normalizedInteractionReview.communicationLog.at(-1).note, 'Entry 16');
assert.equal(normalizedInteractionReview.communicationLog.at(-1).kind, 'FOLLOW_UP_NOTE');
const invalidKindReview = reviewContext.normalizePrivateSupplierReview({ communicationLog: [{ kind: 'UNKNOWN_KIND', note: 'Fallback note' }] });
assert.equal(invalidKindReview.communicationLog[0].kind, 'FOLLOW_UP_NOTE');
assert.match(requirements, /Private interaction log · this device only · up to 20 records/);
assert.match(requirements, /will not silently discard older entries/);
assert.match(requirements, /reached its 20-record limit/);
assert.match(requirements, /I sent a message outside Sellify/);
assert.match(requirements, /I received a supplier reply/);
assert.match(requirements, /Sellify does not verify that a message was sent or a reply received/);
assert.match(requirements, /Buyer-recorded supplier reply saved locally/);
assert.match(requirements, /Buyer-recorded external send saved locally/);
assert.match(requirements, /record-supplier-interaction/);
assert.match(styles, /market-requirement-interaction-log/);
assert.match(requirements, /saveJSONAsync\(STORAGE_KEY, next\)/);



assert.match(supplierBrief, /SUPPLIER-SHAREABLE DRAFT/);
assert.doesNotMatch(supplierBrief, /BUYER-PRIVATE|Keep on shortlist|compare harvest timing/,
  'supplier-safe brief must not disclose private assessments or notes');
assert.match(supplierBrief, /Bishoftu Coffee Supplier/);
assert.match(supplierBrief, /Washed Coffee/);
assert.match(supplierBrief, /may be stale/i);
assert.match(supplierBrief, /not a quote/i);
assert.match(requirements, /download-private-brief/);
assert.match(requirements, /download-supplier-brief/);
assert.match(requirements, /review buyer-entered details before sharing/i);
assert.ok(requirements.includes("text/markdown;charset=utf-8"));
assert.ok(requirements.includes("URL.createObjectURL"));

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

 
// Buyer-controlled confirmation inquiry: one supplier and one selected response only.
const confirmationStart = requirements.indexOf('export function buildSupplierResponseConfirmationMessageDraft');
const confirmationEnd = requirements.indexOf('export function buildSupplierResponseConfirmationPreviewMarkup', confirmationStart);
assert.ok(confirmationStart >= 0 && confirmationEnd > confirmationStart, 'supplier term confirmation builder must be independently testable');
const confirmationContext = {
  MAX_SHORTLIST_SUPPLIERS: 5,
  normalizePrivateSupplierReview: value => ({
    supplierResponses: Array.isArray(value?.supplierResponses) ? value.supplierResponses : [],
  }),
};
vm.runInNewContext(
  requirements.slice(confirmationStart, confirmationEnd).replace(/^export /gm, '') +
    '\nglobalThis.buildSupplierResponseConfirmationMessageDraft = buildSupplierResponseConfirmationMessageDraft;',
  confirmationContext,
);
const buildConfirmation = confirmationContext.buildSupplierResponseConfirmationMessageDraft;
const confirmationDraft = {
  need: 'Washed coffee',
  quantity: '200 kg',
  location: 'Bishoftu',
  neededBy: '2027-02-01',
  shortlist: [
    {
      fingerprint: 'supplier-one',
      profile: { displayName: 'Supplier One' },
      privateReview: {
        note: 'PRIVATE BUYER ASSESSMENT',
        supplierResponses: [{
          id: 'response-one',
          priceAmount: 125,
          currency: 'ETB',
          priceUnit: 'kg',
          quantityBasis: 'per 1 kg',
          minimumOrderQuantity: 250,
          minimumOrderUnit: 'kg',
          leadTimeDays: 14,
          validUntil: '2027-01-15',
          includedCosts: 'Transport included',
          taxTreatment: 'VAT excluded',
          conditions: 'Subject to inspection',
          notes: 'PRIVATE RESPONSE NOTE',
          receivedVia: 'WRITTEN_MESSAGE',
          receivedOn: '2027-01-14',
          sourceReference: 'PRIVATE SOURCE REF 123',
          lastCorrectionNote: 'PRIVATE CORRECTION NOTE',
          verificationReview: {
            status: 'BUYER_RECORDED_CONFIRMATION',
            note: 'PRIVATE EVIDENCE REVIEW NOTE',
            recordedAt: '2027-01-14T12:00:00Z',
            history: [{ status: 'CONFIRMATION_REQUESTED', note: 'PRIVATE EVIDENCE HISTORY', recordedAt: '2027-01-13T12:00:00Z' }],
          },
          revisionHistory: [{ responseSummary: 'PRIVATE OLD VERSION' }],
        }],
      },
    },
    {
      fingerprint: 'supplier-two',
      profile: { displayName: 'Other Supplier' },
      privateReview: { supplierResponses: [{ id: 'response-two', priceAmount: 999, currency: 'ETB' }] },
    },
  ],
};
const confirmationMessage = buildConfirmation(confirmationDraft, 'supplier-one', 'response-one');
assert.equal(confirmationMessage.supplierName, 'Supplier One');
assert.match(confirmationMessage.subject, /Washed coffee/);
assert.match(confirmationMessage.body, /200 kg/);
assert.ok(confirmationMessage.body.includes('- Price recorded: ETB 125 / kg'));
assert.match(confirmationMessage.body, /250 kg/);
assert.match(confirmationMessage.body, /14 days/);
assert.match(confirmationMessage.body, /Transport included/);
assert.match(confirmationMessage.body, /VAT excluded/);
assert.match(confirmationMessage.body, /Please confirm which items are accurate, correct any errors/);
assert.match(confirmationMessage.body, /not an order, accepted offer, Commerce Quote/);
assert.doesNotMatch(confirmationMessage.body, /PRIVATE BUYER ASSESSMENT|PRIVATE RESPONSE NOTE|PRIVATE SOURCE REF 123|PRIVATE EVIDENCE REVIEW NOTE|PRIVATE EVIDENCE HISTORY|BUYER_RECORDED_CONFIRMATION|WRITTEN_MESSAGE|2027-01-14|PRIVATE CORRECTION NOTE|PRIVATE OLD VERSION|Other Supplier|999/);
assert.equal(buildConfirmation(confirmationDraft, 'supplier-one', 'missing-response'), null);
assert.equal(buildConfirmation(confirmationDraft, 'unknown-supplier', 'response-one'), null);
assert.match(requirements, /prepare-response-confirmation/);
assert.match(requirements, /download-response-confirmation/);
assert.match(requirements, /nothing has been sent/);


// Buyer-maintained supplier response evidence review remains private and explicitly unverified.
const evidenceReviewStart = requirements.indexOf('function normalizeSupplierResponseReview');
const evidenceReviewEnd = requirements.indexOf('function normalizeSupplierResponse(raw', evidenceReviewStart);
assert.ok(evidenceReviewStart >= 0 && evidenceReviewEnd > evidenceReviewStart,
  'response evidence review normalizer must be independently testable');
const evidenceReviewContext = {};
vm.runInNewContext(
  requirements.slice(evidenceReviewStart, evidenceReviewEnd) +
    '\nglobalThis.normalizeSupplierResponseReview = normalizeSupplierResponseReview;',
  evidenceReviewContext,
);
const normalizeEvidenceReview = evidenceReviewContext.normalizeSupplierResponseReview;
assert.equal(normalizeEvidenceReview({ status: 'BUYER_RECORDED_CONFIRMATION' }).status, 'BUYER_RECORDED_CONFIRMATION');
assert.equal(normalizeEvidenceReview({ status: 'SUPPLIER_VERIFIED' }).status, 'NOT_REVIEWED',
  'unknown or overclaiming states must fail closed');
assert.equal(normalizeEvidenceReview({ status: 'DISPUTED', note: '  check the changed price  ' }).note, 'check the changed price');
assert.equal(normalizeEvidenceReview({ status: 'OUTDATED' }).status, 'OUTDATED');
assert.equal(normalizeEvidenceReview({ status: 'CONFIRMATION_REQUESTED', history: Array.from({ length: 12 }, (_, i) => ({
  status: 'NOT_REVIEWED', note: 'old ' + i, recordedAt: '2026-12-01T00:00:00Z',
})) }).history.length, 10, 'follow-up history must be bounded');
assert.match(requirements, /save-response-evidence-review/);
assert.match(requirements, /Buyer recorded confirmation/);
assert.match(requirements, /Sellify has not verified the sender/);
assert.match(requirements, /verificationReview: existing\.verificationReview/,
  'correcting commercial terms must preserve the separate evidence review');
assert.match(requirements, /Private response evidence follow-up/);
assert.match(requirements, /history limit/);
