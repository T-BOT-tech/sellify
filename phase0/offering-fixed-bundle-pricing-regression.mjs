import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { currencyMinorDigits } from '../shared/money.js';

const tmp = await mkdtemp(path.join(os.tmpdir(), 'sellify-offering-fixed-bundle-'));
process.env.SELLIFY_DATA_DIR = tmp;
process.env.SELLIFY_DB_PATH = path.join(tmp, 'test.sqlite');

try {
  assert.equal(currencyMinorDigits('ETB'), 2);
  assert.equal(currencyMinorDigits('XOF'), 2, 'existing XOF minor-unit storage remains backward-compatible');
  assert.equal(currencyMinorDigits('XAF'), 0, 'new XAF storage follows the shared zero-decimal scale');
  const store = await import('../backend/lib/store-sqlite.js');
  const user = await store.getOrCreateUserByTelegram('fixed-bundle-' + Date.now(), 'Fixed Bundle Test');
  const tenant = await store.createTenantForUser({
    userId: user.id, sellerName: 'Fixed Bundle Test', country: 'ET',
    currency: 'ETB', timezone: 'Africa/Addis_Ababa',
  });
  const chatId = tenant.chatId;
  const actor = { userId: user.id, role: 'owner', organizationId: tenant.organizationId };
  const customer = await store.upsertCustomer(chatId, {
    id: 'customer-' + Date.now(), customerType: 'business', name: 'Bundle Customer',
  });
  await store.saveCatalog(chatId, [
    { id: 'bundle-main', name: 'Main Product', price: 12000, currency: 'ETB', stock: 10 },
    { id: 'bundle-alt-a', name: 'Included Option A', price: 3000, currency: 'ETB', stock: 10 },
    { id: 'bundle-alt-b', name: 'Included Option B', price: 5000, currency: 'ETB', stock: 10 },
    { id: 'bundle-included-extra', name: 'Optional Included Extra', price: 2000, currency: 'ETB', stock: 10 },
    { id: 'bundle-addon', name: 'Installation Add-on', price: 5000, currency: 'ETB', stock: 0, unit: 'visit', item_type: 'service' },
    { id: 'bundle-info', name: 'Warranty Information', price: 0, currency: 'ETB', stock: 0, unit: 'note', item_type: 'service' },
    { id: 'bundle-selectable', name: 'Selectable Quantity Item', price: 1000, currency: 'ETB', stock: 10 },
  ]);

  const definition = {
    name: 'Product and Installation Bundle',
    description: 'Fixed base bundle with separately priced add-ons',
    pricingMode: 'FIXED_BUNDLE',
    fixedBundlePrice: '100.01',
    components: [
      { componentKey: 'main', catalogItemId: 'bundle-main', selectionMode: 'REQUIRED', quantityMode: 'FIXED', defaultQuantity: '1', priceTreatment: 'INCLUDED', displayOrder: 0 },
      { componentKey: 'option-a', catalogItemId: 'bundle-alt-a', selectionMode: 'ALTERNATIVE', selectionGroupKey: 'included-option', quantityMode: 'FIXED', defaultQuantity: '1', priceTreatment: 'INCLUDED', displayOrder: 1 },
      { componentKey: 'option-b', catalogItemId: 'bundle-alt-b', selectionMode: 'ALTERNATIVE', selectionGroupKey: 'included-option', quantityMode: 'FIXED', defaultQuantity: '1', priceTreatment: 'INCLUDED', displayOrder: 2 },
      { componentKey: 'optional-included', catalogItemId: 'bundle-included-extra', selectionMode: 'OPTIONAL', quantityMode: 'FIXED', defaultQuantity: '1', priceTreatment: 'INCLUDED', displayOrder: 3 },
      { componentKey: 'installation', catalogItemId: 'bundle-addon', selectionMode: 'OPTIONAL', quantityMode: 'FIXED', defaultQuantity: '1', priceTreatment: 'CHARGEABLE', displayOrder: 4 },
      { componentKey: 'warranty-note', catalogItemId: 'bundle-info', selectionMode: 'REQUIRED', quantityMode: 'FIXED', defaultQuantity: '1', priceTreatment: 'DISPLAY_ONLY', displayOrder: 5 },
    ],
    groups: [{ groupKey: 'included-option', label: 'Included option', minSelect: 1, maxSelect: 1, displayOrder: 0 }],
  };

  const offering = await store.createOffering(chatId, {
    idempotencyKey: 'fixed-bundle-create-0001',
    ...definition,
  }, actor);
  const draft = offering.versions.find(version => version.versionNumber === 1);
  assert.equal(draft.pricingMode, 'FIXED_BUNDLE');
  assert.equal(draft.fixedBundlePriceMinor, 10001);
  assert.equal(draft.fixedBundlePrice, '100.01');
  assert.equal(draft.fixedBundleCurrency, 'ETB');

  const published = await store.publishOffering(chatId, offering.id, {
    idempotencyKey: 'fixed-bundle-publish-0001',
    expectedRecordVersion: draft.recordVersion,
  }, actor);

  const quote = await store.createQuote(chatId, {
    customerId: customer.id,
    offerings: [{
      offeringId: published.id,
      versionNumber: 1,
      components: [{ componentKey: 'option-a' }, { componentKey: 'optional-included' }, { componentKey: 'installation' }],
    }],
  }, actor);

  assert.equal(quote.offeringPricing.length, 1);
  assert.equal(quote.offeringPricing[0].pricingMode, 'FIXED_BUNDLE');
  assert.equal(quote.offeringPricing[0].amountMinor, 10001);
  assert.equal(quote.offeringPricing[0].currency, 'ETB');
  assert.equal(quote.offeringPricing[0].pricingEvaluation.source, 'OFFERING_FIXED_BUNDLE');
  assert.equal(quote.offeringPricing[0].pricingEvaluation.lineTotalMinor, 10001);

  const mainLine = quote.items.find(item => item.offeringComponentKey === 'main');
  const optionLine = quote.items.find(item => item.offeringComponentKey === 'option-a');
  const optionalIncludedLine = quote.items.find(item => item.offeringComponentKey === 'optional-included');
  const addOnLine = quote.items.find(item => item.offeringComponentKey === 'installation');
  const displayLine = quote.items.find(item => item.offeringComponentKey === 'warranty-note');
  assert.equal(mainLine.lineTotalMinor, 0);
  assert.equal(optionLine.lineTotalMinor, 0);
  assert.equal(mainLine.pricingEvaluation.source, 'OFFERING_FIXED_BUNDLE_INCLUDED');
  assert.equal(mainLine.pricingEvaluation.referenceEvaluation.lineTotalMinor, 12000);
  assert.equal(optionLine.pricingEvaluation.referenceEvaluation.lineTotalMinor, 3000);
  assert.equal(optionalIncludedLine.lineTotalMinor, 0, 'selected optional INCLUDED components remain covered by the same fixed base price');
  assert.equal(optionalIncludedLine.pricingEvaluation.source, 'OFFERING_FIXED_BUNDLE_INCLUDED');
  assert.equal(addOnLine.lineTotalMinor, 5000, 'CHARGEABLE add-ons use canonical server Pricing in addition to the fixed base');
  assert.equal(displayLine.lineTotalMinor, 0);
  assert.equal(displayLine.pricingEvaluation.source, 'DISPLAY_ONLY');
  assert.equal(quote.totalMinor, 15001, 'the fixed base price is charged once, plus selected CHARGEABLE add-ons');

  // Different optional/alternative choices do not silently re-price the fixed base.
  const secondQuote = await store.createQuote(chatId, {
    customerId: customer.id,
    offerings: [{
      offeringId: published.id,
      versionNumber: 1,
      components: [{ componentKey: 'option-b' }],
    }],
  }, actor);
  assert.equal(secondQuote.offeringPricing[0].amountMinor, 10001);
  assert.equal(secondQuote.totalMinor, 10001);

  const duplicatedSelectionQuote = await store.createQuote(chatId, {
    customerId: customer.id,
    offerings: [
      { offeringId: published.id, versionNumber: 1, components: [{ componentKey: 'option-a' }] },
      { offeringId: published.id, versionNumber: 1, components: [{ componentKey: 'option-b' }] },
    ],
  }, actor);
  assert.equal(duplicatedSelectionQuote.offeringPricing.length, 2);
  assert.equal(duplicatedSelectionQuote.totalMinor, 20002, 'each separate Offering selection receives exactly one fixed base charge');

  await assert.rejects(
    () => store.createQuote(chatId, {
      customerId: customer.id,
      offerings: [{
        offeringId: published.id,
        versionNumber: 1,
        components: [{ componentKey: 'installation' }],
      }],
    }, actor),
    error => error?.code === 'OFFERING_ALTERNATIVE_SELECTION_INVALID' && error?.statusCode === 409,
    'alternative selection cardinality remains enforced',
  );

  await store.transitionQuote(chatId, quote.id, 'SENT', actor);
  await store.transitionQuote(chatId, quote.id, 'ACCEPTED', actor);
  const po = await store.createPurchaseOrder(chatId, { quoteId: quote.id }, actor);
  assert.equal(po.totalMinor, quote.totalMinor);
  assert.equal(po.offeringPricing.length, 1);
  assert.equal(po.offeringPricing[0].amountMinor, 10001);
  assert.equal(po.offeringPricing[0].pricingEvaluation.source, 'OFFERING_FIXED_BUNDLE');

  const db = store.getDatabaseForTests();
  assert.equal(db.prepare('SELECT version FROM schema_migrations WHERE version = 93').get()?.version, 93);
  assert.throws(
    () => db.prepare('UPDATE offering_versions SET fixed_bundle_price_minor = 9000 WHERE id = ?').run(draft.id),
    /OFFERING_VERSION_IMMUTABLE/,
    'published fixed bundle price must be immutable',
  );
  assert.throws(
    () => db.prepare('UPDATE quote_offering_pricing SET amount_minor = 1 WHERE id = ?').run(quote.offeringPricing[0].id),
    /QUOTE_OFFERING_PRICING_IMMUTABLE/,
    'Quote bundle pricing snapshots must be immutable',
  );
  assert.throws(
    () => db.prepare('UPDATE purchase_order_offering_pricing SET amount_minor = 1 WHERE id = ?').run(po.offeringPricing[0].id),
    /PURCHASE_ORDER_OFFERING_PRICING_IMMUTABLE/,
    'Purchase Order bundle pricing snapshots must be immutable',
  );

  const revised = await store.createOfferingDraftVersion(chatId, offering.id, {
    idempotencyKey: 'fixed-bundle-revision-0001',
    expectedPublishedVersion: 1,
  }, actor);
  const revision = revised.versions.find(version => version.versionNumber === 2);
  assert.equal(revision.pricingMode, 'FIXED_BUNDLE');
  assert.equal(revision.fixedBundlePriceMinor, 10001);
  assert.equal(revision.fixedBundlePrice, '100.01');

  await assert.rejects(
    () => store.createOffering(chatId, {
      idempotencyKey: 'fixed-bundle-invalid-precision',
      ...definition,
      fixedBundlePrice: '100.001',
    }, actor),
    error => error?.code === 'OFFERING_FIXED_BUNDLE_PRICE_PRECISION',
  );

  await assert.rejects(
    () => store.createOffering(chatId, {
      idempotencyKey: 'fixed-bundle-overlong-price',
      ...definition,
      fixedBundlePrice: '9'.repeat(25),
    }, actor),
    error => error?.code === 'OFFERING_FIXED_BUNDLE_PRICE_OUT_OF_RANGE',
  );

  await assert.rejects(
    () => store.createOffering(chatId, {
      idempotencyKey: 'fixed-bundle-no-included',
      name: 'Invalid no included components',
      pricingMode: 'FIXED_BUNDLE',
      fixedBundlePrice: '10.00',
      components: [
        { componentKey: 'only-chargeable', catalogItemId: 'bundle-addon', selectionMode: 'REQUIRED', quantityMode: 'FIXED', defaultQuantity: '1', priceTreatment: 'CHARGEABLE' },
      ],
    }, actor),
    error => error?.code === 'OFFERING_FIXED_BUNDLE_INCLUDED_COMPONENT_REQUIRED',
  );

  await assert.rejects(
    () => store.createOffering(chatId, {
      idempotencyKey: 'fixed-bundle-selectable-included',
      name: 'Invalid selectable included component',
      pricingMode: 'FIXED_BUNDLE',
      fixedBundlePrice: '10.00',
      components: [
        { componentKey: 'included-selectable', catalogItemId: 'bundle-selectable', selectionMode: 'REQUIRED', quantityMode: 'SELECTABLE', defaultQuantity: '1', minQuantity: '1', maxQuantity: '3', quantityStep: '1', priceTreatment: 'INCLUDED' },
      ],
    }, actor),
    error => error?.code === 'OFFERING_FIXED_BUNDLE_SELECTABLE_INCLUDED_QUANTITY',
  );

  console.log('Offering fixed-bundle pricing regression: PASS');
} finally {
  await rm(tmp, { recursive: true, force: true });
}
