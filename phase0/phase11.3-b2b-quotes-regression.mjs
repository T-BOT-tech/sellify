import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = await mkdtemp(path.join(os.tmpdir(), 'sellify-11-3-quotes-'));
process.env.SELLIFY_DATA_DIR = tmp;
process.env.SELLIFY_DB_PATH = path.join(tmp, 'test.sqlite');

const store = await import('../backend/lib/store-sqlite.js');
const user = await store.getOrCreateUserByTelegram(`tg-${Date.now()}`, 'Quote Test');
const tenant = await store.createTenantForUser({
  userId: user.id,
  sellerName: 'Quote Test',
  country: 'ET',
  currency: 'ETB',
  timezone: 'Africa/Addis_Ababa',
});
const chatId = tenant.chatId;

const customer = await store.upsertCustomer(chatId, { id: `customer-${Date.now()}`, customerType: 'business', name: 'Acme Ltd' });
await store.saveCatalog(chatId, [
  { id: 'cement', name: 'Cement', price: 12500, currency: 'ETB', stock: 100 },
  { id: 'future-cement', name: 'Future Cement', price: 13000, currency: 'ETB', stock: 100, unit: 'kg', quantity_precision: 2 },
  { id: 'expired-cement', name: 'Expired Cement', price: 14000, currency: 'ETB', stock: 100 },
  { id: 'bounded-cement', name: 'Bounded Cement', price: 15000, currency: 'ETB', stock: 100 },
  { id: 'fixed-volume-cement', name: 'Fixed Volume Cement', price: 15000, currency: 'ETB', stock: 100, unit: 'kg', quantity_precision: 2 },
  { id: 'delivery-info', name: 'Delivery information', price: 0, currency: 'ETB', stock: 0, unit: 'visit', quantity_precision: 0, item_type: 'service' },
  { id: 'warranty-basic', name: 'Basic warranty', price: 2000, currency: 'ETB', stock: 0, unit: 'each', quantity_precision: 0, item_type: 'service' },
  { id: 'warranty-premium', name: 'Premium warranty', price: 3500, currency: 'ETB', stock: 0, unit: 'each', quantity_precision: 0, item_type: 'service' },
  { id: 'installation-service', name: 'Installation', price: 5000, currency: 'ETB', stock: 0, unit: 'visit', quantity_precision: 0, item_type: 'service' },
]);
const rule = await store.upsertCustomerPricing(chatId, { customerId: customer.id, productId: 'cement', priceMinor: 11000, currency: 'ETB' }, { userId: user.id });

const pricingConfig = await store.getB2BPricingConfiguration(chatId);
await store.upsertB2BPricingConfiguration(chatId, {
  expectedVersion: pricingConfig.rowVersion,
  volumeDiscountsEnabled: true,
  pricingTiers: [{ id: 'wholesale-10', name: 'Wholesale 10%', discountPct: 10, status: 'active', displayOrder: 0 }],
  customerTierAssignments: [{ customerId: customer.id, pricingTierId: 'wholesale-10' }],
  volumeDiscountRules: [
    { id: 'future-volume-10', productId: 'future-cement', unitCode: 'kg', minQty: '10', quantityPrecision: 2, ruleType: 'PERCENT_DISCOUNT', discountPct: 5, status: 'active', displayOrder: 0 },
    { id: 'fixed-volume-5', productId: 'fixed-volume-cement', unitCode: 'kg', minQty: '5', quantityPrecision: 2, ruleType: 'FIXED_UNIT_PRICE', fixedUnitPriceMinor: 9000, status: 'active', displayOrder: 0 },
  ],
}, { userId: user.id });

const quote = await store.createQuote(chatId, {
  customerId: customer.id,
  items: [{ productId: 'cement', quantity: 3 }],
  validUntil: '2026-12-31T23:59:59.000Z',
  notes: 'Contract quotation',
}, { userId: user.id });
assert.equal(quote.status, 'DRAFT');
assert.equal(quote.currency, 'ETB');
assert.equal(quote.subtotalMinor, 33000);
assert.equal(quote.totalMinor, 33000);
assert.equal(quote.items[0].unitPriceMinor, 11000);
assert.equal(quote.items[0].pricingRuleId, rule.id);
assert.equal(quote.items[0].pricingEvaluation.source, 'CUSTOMER_PRODUCT_FIXED');
assert.equal(quote.items[0].pricingEvaluation.appliedRules[0].id, rule.id);

// Caller-supplied prices in either supported legacy spelling are untrusted.
// The canonical customer price must win even when supplied values undercut it.
const tamperedQuote = await store.createQuote(chatId, {
  customerId: customer.id,
  items: [
    { productId: 'cement', quantity: 1, unitPriceMinor: 1 },
    { productId: 'cement', quantity: 1, unit_price_minor: 2 },
  ],
}, { userId: user.id });
assert.equal(tamperedQuote.subtotalMinor, 22000);
assert.equal(tamperedQuote.totalMinor, 22000);
assert.deepEqual(tamperedQuote.items.map(item => item.unitPriceMinor), [11000, 11000]);
assert.deepEqual(tamperedQuote.items.map(item => item.pricingRuleId), [rule.id, rule.id]);

// Active pricing rules are eligible only inside their explicit UTC instant
// window. Start and end instants are inclusive; absent bounds are open-ended.
await store.upsertCustomerPricing(chatId, {
  customerId: customer.id, productId: 'future-cement', priceMinor: 9000, currency: 'ETB',
  effectiveFrom: '2099-01-01T00:00:00.000Z',
}, { userId: user.id });
await store.upsertCustomerPricing(chatId, {
  customerId: customer.id, productId: 'expired-cement', priceMinor: 8000, currency: 'ETB',
  effectiveTo: '2000-01-01T00:00:00.000Z',
}, { userId: user.id });
const boundedRule = await store.upsertCustomerPricing(chatId, {
  customerId: customer.id, productId: 'bounded-cement', priceMinor: 7000, currency: 'ETB',
  effectiveFrom: '2000-01-01T03:00:00.000+03:00',
  effectiveTo: '2099-01-01T03:00:00.000+03:00',
}, { userId: user.id });
assert.equal(boundedRule.effectiveFrom, '2000-01-01T00:00:00.000Z');
assert.equal(boundedRule.effectiveTo, '2099-01-01T00:00:00.000Z');
const windowQuote = await store.createQuote(chatId, {
  customerId: customer.id,
  items: [
    { productId: 'future-cement', quantity: 1 },
    { productId: 'expired-cement', quantity: 1 },
    { productId: 'bounded-cement', quantity: 1 },
  ],
}, { userId: user.id });
assert.deepEqual(windowQuote.items.map(item => item.unitPriceMinor), [11700, 12600, 7000]);
assert.deepEqual(windowQuote.items.map(item => item.pricingEvaluation.source), ['B2B_TIER', 'B2B_TIER', 'CUSTOMER_PRODUCT_FIXED']);
assert.deepEqual(windowQuote.items.map(item => item.pricingRuleId), [null, null, boundedRule.id]);

const volumeQuote = await store.createQuote(chatId, {
  customerId: customer.id,
  items: [{ productId: 'future-cement', quantity: 10, unitPriceMinor: 1, discountPct: 99 }],
}, { userId: user.id });
assert.equal(volumeQuote.items[0].unitPriceMinor, 11115,
  'Quote applies server tier first, then exact Product/unit volume percentage');
assert.equal(volumeQuote.items[0].lineTotalMinor, 111150);
assert.deepEqual(volumeQuote.items[0].pricingEvaluation.appliedRules.map(item => item.type), ['B2B_TIER', 'VOLUME_DISCOUNT']);
assert.equal(volumeQuote.items[0].pricingEvaluation.appliedRules[1].id, 'future-volume-10');

const fixedVolumeQuote = await store.createQuote(chatId, {
  customerId: customer.id,
  items: [{ productId: 'fixed-volume-cement', quantity: 5 }],
}, { userId: user.id });
assert.equal(fixedVolumeQuote.items[0].unitPriceMinor, 9000,
  'fixed Product/unit volume price overrides the generic customer tier');
assert.equal(fixedVolumeQuote.items[0].pricingEvaluation.source, 'VOLUME_FIXED_UNIT_PRICE');
assert.deepEqual(fixedVolumeQuote.items[0].pricingEvaluation.appliedRules.map(item => item.type), ['VOLUME_FIXED_UNIT_PRICE']);

// Offer-to-Quote: a published Offering resolves required, optional and
// alternative components against the current Catalog and canonical Pricing.
const offeringDraft = await store.createOffering(chatId, {
  idempotencyKey: 'quote-offering-create-001',
  name: 'Cement supply with warranty',
  description: 'A configured commercial proposition',
  groups: [{ groupKey: 'warranty', label: 'Warranty', minSelect: 1, maxSelect: 1, displayOrder: 0 }],
  components: [
    {
      componentKey: 'cement-main', catalogItemId: 'future-cement', selectionMode: 'REQUIRED',
      quantityMode: 'SELECTABLE', defaultQuantity: '1.25', minQuantity: '0.25',
      maxQuantity: '5', quantityStep: '0.25', priceTreatment: 'CHARGEABLE', displayOrder: 0,
    },
    {
      componentKey: 'delivery-info', catalogItemId: 'delivery-info', selectionMode: 'OPTIONAL',
      quantityMode: 'FIXED', defaultQuantity: '1', priceTreatment: 'DISPLAY_ONLY', displayOrder: 1,
    },
    {
      componentKey: 'warranty-basic', catalogItemId: 'warranty-basic', selectionMode: 'ALTERNATIVE',
      quantityMode: 'FIXED', defaultQuantity: '1', selectionGroupKey: 'warranty',
      priceTreatment: 'CHARGEABLE', displayOrder: 2,
    },
    {
      componentKey: 'warranty-premium', catalogItemId: 'warranty-premium', selectionMode: 'ALTERNATIVE',
      quantityMode: 'FIXED', defaultQuantity: '1', selectionGroupKey: 'warranty',
      priceTreatment: 'CHARGEABLE', displayOrder: 3,
    },
    {
      componentKey: 'installation', catalogItemId: 'installation-service', selectionMode: 'OPTIONAL',
      quantityMode: 'FIXED', defaultQuantity: '1', priceTreatment: 'INCLUDED', displayOrder: 4,
    },
  ],
}, { userId: user.id });
const draftVersion = offeringDraft.versions.find(version => version.versionNumber === 1);
const publishedOffering = await store.publishOffering(chatId, offeringDraft.id, {
  idempotencyKey: 'quote-offering-publish-001',
  expectedRecordVersion: draftVersion.recordVersion,
}, { userId: user.id });
assert.equal(publishedOffering.status, 'PUBLISHED');
assert.equal(publishedOffering.currentPublishedVersion, 1);
assert.equal(publishedOffering.versions[0].catalogValidation.isFresh, true);

const offeringQuote = await store.createQuote(chatId, {
  customerId: customer.id,
  offerings: [{
    offeringId: publishedOffering.id,
    versionNumber: 1,
    components: [
      { componentKey: 'delivery-info' },
      { componentKey: 'warranty-basic' },
    ],
  }],
  notes: 'Offering-based quotation',
}, { userId: user.id });
assert.equal(offeringQuote.status, 'DRAFT');
assert.equal(offeringQuote.items.length, 3, 'required component, selected optional component and one alternative are quoted');
assert.equal(offeringQuote.subtotalMinor, 16425, 'display-only component contributes no charge');
const cementLine = offeringQuote.items.find(item => item.offeringComponentKey === 'cement-main');
assert.equal(cementLine.quantity, 1.25);
assert.equal(cementLine.quantityText, '1.25');
assert.equal(cementLine.quantityUnits, '125');
assert.equal(cementLine.quantityPrecision, 2);
assert.equal(cementLine.unitCode, 'kg');
assert.equal(cementLine.catalogItemType, 'product');
assert.equal(cementLine.unitPriceMinor, 11700);
assert.equal(cementLine.lineTotalMinor, 14625);
assert.equal(cementLine.offeringId, publishedOffering.id);
assert.equal(cementLine.offeringVersionId, draftVersion.id);
assert.equal(cementLine.offeringVersionNumber, 1);
assert.ok(cementLine.offeringSelectionId);
assert.equal(offeringQuote.items.every(item => item.offeringSelectionId === cementLine.offeringSelectionId), true);
const displayOnlyLine = offeringQuote.items.find(item => item.offeringComponentKey === 'delivery-info');
assert.equal(displayOnlyLine.priceTreatment, 'DISPLAY_ONLY');
assert.equal(displayOnlyLine.unitPriceMinor, 0);
assert.equal(displayOnlyLine.lineTotalMinor, 0);
assert.equal(displayOnlyLine.pricingEvaluation.status, 'NOT_CHARGED');
const warrantyLine = offeringQuote.items.find(item => item.offeringComponentKey === 'warranty-basic');
assert.equal(warrantyLine.unitPriceMinor, 1800, 'selected alternative is priced through the canonical Quote evaluator');
assert.equal(warrantyLine.priceTreatment, 'CHARGEABLE');

await assert.rejects(
  () => store.createQuote(chatId, {
    customerId: customer.id,
    offerings: [{
      offeringId: publishedOffering.id,
      versionNumber: 1,
      components: [
        { componentKey: 'delivery-info' },
        { componentKey: 'warranty-basic' },
        { componentKey: 'installation' },
      ],
    }],
  }, { userId: user.id }),
  error => error?.code === 'OFFERING_PRICE_PENDING' && error?.statusCode === 409
);

// Explicit versioned inclusion policy: included components are evaluated by
// canonical server pricing for provenance, but contribute zero incremental
// charge to a component-sum Offering Quote.
const includedPolicyOffering = await store.createOffering(chatId, {
  idempotencyKey: 'quote-offering-included-policy-create-001',
  name: 'Cement supply with included installation',
  description: 'Component-sum proposition with an explicit inclusion policy',
  includedComponentPolicy: 'ZERO_INCREMENTAL',
  components: [
    {
      componentKey: 'cement-main', catalogItemId: 'future-cement', selectionMode: 'REQUIRED',
      quantityMode: 'SELECTABLE', defaultQuantity: '1.25', minQuantity: '0.25',
      maxQuantity: '5', quantityStep: '0.25', priceTreatment: 'CHARGEABLE', displayOrder: 0,
    },
    {
      componentKey: 'installation', catalogItemId: 'installation-service', selectionMode: 'OPTIONAL',
      quantityMode: 'FIXED', defaultQuantity: '1', priceTreatment: 'INCLUDED', displayOrder: 1,
    },
  ],
}, { userId: user.id });
const includedPolicyDraft = includedPolicyOffering.versions.find(version => version.versionNumber === 1);
assert.equal(includedPolicyDraft.includedComponentPolicy, 'ZERO_INCREMENTAL');
const includedPolicyPublished = await store.publishOffering(chatId, includedPolicyOffering.id, {
  idempotencyKey: 'quote-offering-included-policy-publish-001',
  expectedRecordVersion: includedPolicyDraft.recordVersion,
}, { userId: user.id });
const includedPolicyQuote = await store.createQuote(chatId, {
  customerId: customer.id,
  offerings: [{
    offeringId: includedPolicyPublished.id,
    versionNumber: 1,
    components: [{ componentKey: 'installation' }],
  }],
}, { userId: user.id });
const includedLine = includedPolicyQuote.items.find(item => item.offeringComponentKey === 'installation');
assert.ok(includedLine);
assert.equal(includedLine.priceTreatment, 'INCLUDED');
assert.equal(includedLine.unitPriceMinor, 0);
assert.equal(includedLine.lineTotalMinor, 0);
assert.equal(includedLine.pricingEvaluation.status, 'INCLUDED');
assert.equal(includedLine.pricingEvaluation.source, 'OFFERING_INCLUDED_ZERO_INCREMENTAL');
assert.equal(includedLine.pricingEvaluation.includedComponentPolicy, 'ZERO_INCREMENTAL');
assert.ok(includedLine.pricingEvaluation.referenceEvaluation,
  'included component retains its server-calculated standalone pricing provenance');
assert.equal(includedPolicyQuote.totalMinor, 14625,
  'included component contributes zero incremental amount; chargeable component remains priced');
assert.equal(store.getDatabaseForTests().prepare('SELECT version FROM schema_migrations WHERE version = 93').get()?.version, 93);
await assert.rejects(
  () => store.createQuote(chatId, {
    customerId: customer.id,
    offerings: [{
      offeringId: publishedOffering.id,
      versionNumber: 1,
      components: [{ componentKey: 'delivery-info' }],
    }],
  }, { userId: user.id }),
  error => error?.code === 'OFFERING_ALTERNATIVE_SELECTION_INVALID' && error?.statusCode === 409
);
await assert.rejects(
  () => store.createQuote(chatId, {
    customerId: customer.id,
    offerings: [{
      offeringId: publishedOffering.id,
      versionNumber: 1,
      components: [
        { componentKey: 'delivery-info' },
        { componentKey: 'warranty-basic' },
        { componentKey: 'warranty-premium' },
      ],
    }],
  }, { userId: user.id }),
  error => error?.code === 'OFFERING_ALTERNATIVE_SELECTION_INVALID' && error?.statusCode === 409
);
await assert.rejects(
  () => store.createQuote(chatId, {
    customerId: customer.id,
    offerings: [{
      offeringId: publishedOffering.id,
      versionNumber: 1,
      components: [
        { componentKey: 'delivery-info' },
        { componentKey: 'warranty-basic' },
        { componentKey: 'cement-main', quantity: '1.30' },
      ],
    }],
  }, { userId: user.id }),
  error => error?.code === 'OFFERING_COMPONENT_QUANTITY_OUT_OF_RANGE' && error?.statusCode === 409
);

// Quote-derived buyer Purchase Orders retain exact quantities and Offering
// component/version provenance; they remain distinct from sell-side Orders.
await store.transitionQuote(chatId, offeringQuote.id, 'SENT', { userId: user.id });
await store.transitionQuote(chatId, offeringQuote.id, 'ACCEPTED', { userId: user.id });
const offeringPo = await store.createPurchaseOrder(chatId, { quoteId: offeringQuote.id }, { userId: user.id });
assert.equal(offeringPo.totalMinor, offeringQuote.totalMinor);
assert.equal(offeringPo.items.length, offeringQuote.items.length);
const poCementLine = offeringPo.items.find(item => item.offeringComponentKey === 'cement-main');
assert.equal(poCementLine.quantityText, '1.25');
assert.equal(poCementLine.quantityUnits, '125');
assert.equal(poCementLine.quantityPrecision, 2);
assert.equal(poCementLine.offeringId, publishedOffering.id);
assert.equal(poCementLine.offeringVersionId, draftVersion.id);
assert.equal(poCementLine.priceTreatment, 'CHARGEABLE');
assert.equal(store.getDatabaseForTests().prepare('SELECT version FROM schema_migrations WHERE version = 91').get()?.version, 91);

await assert.rejects(
  () => store.upsertCustomerPricing(chatId, {
    customerId: customer.id, productId: 'cement', priceMinor: 10000, currency: 'ETB',
    effectiveFrom: '2026-02-30T00:00:00.000Z',
  }, { userId: user.id }),
  error => error?.code === 'INVALID_CUSTOM_PRICING_EFFECTIVE_DATE' && error?.statusCode === 400
);
await assert.rejects(
  () => store.upsertCustomerPricing(chatId, {
    customerId: customer.id, productId: 'cement', priceMinor: 10000, currency: 'ETB',
    effectiveFrom: '2099-01-01T00:00:00.000Z',
    effectiveTo: '2000-01-01T00:00:00.000Z',
  }, { userId: user.id }),
  error => error?.code === 'INVALID_CUSTOM_PRICING_EFFECTIVE_WINDOW' && error?.statusCode === 400
);

const sent = await store.transitionQuote(chatId, quote.id, 'SENT', { userId: user.id });
assert.equal(sent.status, 'SENT');
const accepted = await store.transitionQuote(chatId, quote.id, 'ACCEPTED', { userId: user.id });
assert.equal(accepted.status, 'ACCEPTED');
await assert.rejects(
  () => store.transitionQuote(chatId, quote.id, 'CANCELLED', { userId: user.id }),
  error => error?.code === 'INVALID_QUOTE_TRANSITION' && error?.statusCode === 409
);

// Concurrent transitions must serialize against the canonical quote state.
const raceQuote = await store.createQuote(chatId, {
  customerId: customer.id,
  items: [{ productId: 'cement', quantity: 1 }],
  validUntil: '2026-12-31T23:59:59.000Z',
}, { userId: user.id });
await store.transitionQuote(chatId, raceQuote.id, 'SENT', { userId: user.id });
const raceResults = await Promise.allSettled([
  store.transitionQuote(chatId, raceQuote.id, 'ACCEPTED', { userId: user.id }),
  store.transitionQuote(chatId, raceQuote.id, 'REJECTED', { userId: user.id }),
]);
assert.equal(raceResults.filter(result => result.status === 'fulfilled').length, 1,
  'only one competing quote transition should commit');
assert.equal(raceResults.filter(result => result.status === 'rejected').length, 1,
  'the stale competing quote transition must be rejected');
const rejectedRace = raceResults.find(result => result.status === 'rejected');
assert.ok(['INVALID_QUOTE_TRANSITION', 'QUOTE_STATE_CONFLICT'].includes(rejectedRace.reason?.code));
const db = store.getDatabaseForTests();
assert.equal(db.prepare('SELECT version FROM schema_migrations WHERE version = 90').get()?.version, 90);
assert.ok(quote.items[0].pricingEvaluation, 'Quote returns persisted canonical pricing evidence');
const raceAuditCount = db.prepare(
  "SELECT COUNT(*) AS n FROM audit_events WHERE entity_type = 'quote' AND entity_id = ? AND action = 'b2b.quote.transitioned'"
).get(raceQuote.id).n;
assert.equal(raceAuditCount, 2, 'SENT plus exactly one winning transition must be audited');

// Expired quotes cannot be accepted, and their state must remain SENT.
const expiredQuote = await store.createQuote(chatId, {
  customerId: customer.id,
  items: [{ productId: 'cement', quantity: 1 }],
  validUntil: '2020-01-01T00:00:00.000Z',
}, { userId: user.id });
await store.transitionQuote(chatId, expiredQuote.id, 'SENT', { userId: user.id });
await assert.rejects(
  () => store.transitionQuote(chatId, expiredQuote.id, 'ACCEPTED', { userId: user.id }),
  error => error?.code === 'QUOTE_EXPIRED' && error?.statusCode === 409
);
assert.equal((await store.getQuote(chatId, expiredQuote.id)).status, 'SENT');

// Audit insertion failures must roll back both quote creation and transitions.
db.exec(`
  CREATE TRIGGER fail_quote_created_audit
  BEFORE INSERT ON audit_events
  WHEN NEW.action = 'b2b.quote.created'
  BEGIN SELECT RAISE(ABORT, 'injected quote creation audit failure'); END;
`);
const failedCreateId = `quote-audit-fail-${Date.now()}`;
await assert.rejects(
  () => store.createQuote(chatId, {
    id: failedCreateId,
    customerId: customer.id,
    items: [{ productId: 'cement', quantity: 1 }],
  }, { userId: user.id })
);
db.exec('DROP TRIGGER fail_quote_created_audit');
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM quotes WHERE id = ?').get(failedCreateId).n, 0,
  'quote creation must roll back when its audit event fails');

const auditFailureQuote = await store.createQuote(chatId, {
  customerId: customer.id,
  items: [{ productId: 'cement', quantity: 1 }],
  validUntil: '2026-12-31T23:59:59.000Z',
}, { userId: user.id });
await store.transitionQuote(chatId, auditFailureQuote.id, 'SENT', { userId: user.id });
db.exec(`
  CREATE TRIGGER fail_quote_transition_audit
  BEFORE INSERT ON audit_events
  WHEN NEW.action = 'b2b.quote.transitioned'
  BEGIN SELECT RAISE(ABORT, 'injected quote transition audit failure'); END;
`);
await assert.rejects(
  () => store.transitionQuote(chatId, auditFailureQuote.id, 'ACCEPTED', { userId: user.id })
);
db.exec('DROP TRIGGER fail_quote_transition_audit');
assert.equal((await store.getQuote(chatId, auditFailureQuote.id)).status, 'SENT',
  'quote state must roll back when its transition audit event fails');
assert.equal(db.prepare(
  "SELECT COUNT(*) AS n FROM audit_events WHERE entity_type = 'quote' AND entity_id = ? AND action = 'b2b.quote.transitioned'"
).get(auditFailureQuote.id).n, 1, 'failed transition must not append an audit record beyond the prior SENT event');

// An unparseable expiry timestamp also fails closed at acceptance.
const invalidExpiryQuote = await store.createQuote(chatId, {
  customerId: customer.id,
  items: [{ productId: 'cement', quantity: 1 }],
  validUntil: 'not-a-date',
}, { userId: user.id });
await store.transitionQuote(chatId, invalidExpiryQuote.id, 'SENT', { userId: user.id });
await assert.rejects(
  () => store.transitionQuote(chatId, invalidExpiryQuote.id, 'ACCEPTED', { userId: user.id }),
  error => error?.code === 'QUOTE_EXPIRED'
);

const quoteUi = readFileSync(new URL('../app/src/b2b/quotes.js', import.meta.url), 'utf8');
const quoteHtml = readFileSync(new URL('../app/index.html', import.meta.url), 'utf8');
assert.match(quoteUi, /\/offerings\?status=PUBLISHED/);
assert.match(quoteUi, /payload\.offerings =/);
assert.match(quoteUi, /collectOfferingComponentSelection/);
assert.match(quoteUi, /b2b:offerings:view/);
assert.match(quoteHtml, /id="b2bQuoteSourceMode"/);
assert.match(quoteHtml, /id="b2bQuoteOfferingComponents"/);

const listed = await store.listQuotes(chatId, { customerId: customer.id });
assert.ok(listed.some(item => item.id === quote.id), 'original quote remains listable');

const retail = await store.upsertCustomer(chatId, { id: `retail-${Date.now()}`, customerType: 'retail', name: 'Retail' });
await assert.rejects(
  () => store.createQuote(chatId, { customerId: retail.id, items: [{ productId: 'cement', quantity: 1 }] }, { userId: user.id }),
  error => error?.code === 'B2B_CUSTOMER_REQUIRED' && error?.statusCode === 409
);

await rm(tmp, { recursive: true, force: true });
await import('./pricing-evaluator-regression.mjs');

console.log('Phase 11.3 B2B Quotes Regression: PASS');
