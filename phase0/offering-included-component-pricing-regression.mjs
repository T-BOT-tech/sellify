import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = await mkdtemp(path.join(os.tmpdir(), 'sellify-offering-included-pricing-'));
process.env.SELLIFY_DATA_DIR = tmp;
process.env.SELLIFY_DB_PATH = path.join(tmp, 'test.sqlite');

try {
  const store = await import('../backend/lib/store-sqlite.js');
  const user = await store.getOrCreateUserByTelegram('included-policy-' + Date.now(), 'Included Policy Test');
  const tenant = await store.createTenantForUser({
    userId: user.id, sellerName: 'Included Policy Test', country: 'ET',
    currency: 'ETB', timezone: 'Africa/Addis_Ababa',
  });
  const chatId = tenant.chatId;
  const customer = await store.upsertCustomer(chatId, {
    id: 'customer-' + Date.now(), customerType: 'business', name: 'Package Customer',
  });
  await store.saveCatalog(chatId, [
    { id: 'package-main', name: 'Main Product', price: 12000, currency: 'ETB', stock: 10 },
    { id: 'package-included-service', name: 'Included Installation', price: 5000, currency: 'ETB', stock: 0, unit: 'visit', item_type: 'service' },
  ]);

  const makeDefinition = policy => ({
    name: 'Product with included installation',
    description: 'Component-sum Offering test',
    ...(policy ? { includedComponentPolicy: policy } : {}),
    components: [
      { componentKey: 'main', catalogItemId: 'package-main', selectionMode: 'REQUIRED', quantityMode: 'FIXED', defaultQuantity: '1', priceTreatment: 'CHARGEABLE', displayOrder: 0 },
      { componentKey: 'installation', catalogItemId: 'package-included-service', selectionMode: 'OPTIONAL', quantityMode: 'FIXED', defaultQuantity: '1', priceTreatment: 'INCLUDED', displayOrder: 1 },
    ],
  });

  const unconfigured = await store.createOffering(chatId, {
    idempotencyKey: 'unconfigured-create', ...makeDefinition(null),
  }, { userId: user.id });
  const unconfiguredDraft = unconfigured.versions.find(v => v.versionNumber === 1);
  const unconfiguredPublished = await store.publishOffering(chatId, unconfigured.id, {
    idempotencyKey: 'unconfigured-publish', expectedRecordVersion: unconfiguredDraft.recordVersion,
  }, { userId: user.id });
  await assert.rejects(
    () => store.createQuote(chatId, {
      customerId: customer.id,
      offerings: [{ offeringId: unconfiguredPublished.id, versionNumber: 1, components: [{ componentKey: 'installation' }] }],
    }, { userId: user.id }),
    error => error?.code === 'OFFERING_PRICE_PENDING' && error?.statusCode === 409,
  );

  const configured = await store.createOffering(chatId, {
    idempotencyKey: 'configured-create', ...makeDefinition('ZERO_INCREMENTAL'),
  }, { userId: user.id });
  const configuredDraft = configured.versions.find(v => v.versionNumber === 1);
  assert.equal(configuredDraft.includedComponentPolicy, 'ZERO_INCREMENTAL');
  const published = await store.publishOffering(chatId, configured.id, {
    idempotencyKey: 'configured-publish', expectedRecordVersion: configuredDraft.recordVersion,
  }, { userId: user.id });
  const quote = await store.createQuote(chatId, {
    customerId: customer.id,
    offerings: [{ offeringId: published.id, versionNumber: 1, components: [{ componentKey: 'installation' }] }],
  }, { userId: user.id });

  assert.equal(quote.totalMinor, 12000);
  const mainLine = quote.items.find(item => item.offeringComponentKey === 'main');
  const includedLine = quote.items.find(item => item.offeringComponentKey === 'installation');
  assert.equal(mainLine.lineTotalMinor, 12000);
  assert.equal(includedLine.priceTreatment, 'INCLUDED');
  assert.equal(includedLine.unitPriceMinor, 0);
  assert.equal(includedLine.lineTotalMinor, 0);
  assert.equal(includedLine.pricingEvaluation.status, 'INCLUDED');
  assert.equal(includedLine.pricingEvaluation.source, 'OFFERING_INCLUDED_ZERO_INCREMENTAL');
  assert.equal(includedLine.pricingEvaluation.includedComponentPolicy, 'ZERO_INCREMENTAL');
  assert.equal(includedLine.pricingEvaluation.appliedRules[0].type, 'OFFERING_INCLUDED_ZERO_INCREMENTAL');
  assert.equal(includedLine.pricingRuleId, null, 'standalone price rules are reference evidence, not charged line rules');
  assert.equal(includedLine.pricingEvaluation.referenceEvaluation.unitPriceMinor, 5000);
  assert.equal(includedLine.pricingEvaluation.referenceEvaluation.lineTotalMinor, 5000);

  const db = store.getDatabaseForTests();
  assert.throws(
    () => db.prepare('UPDATE offering_versions SET included_component_policy = NULL WHERE id = ?').run(configuredDraft.id),
    /OFFERING_VERSION_IMMUTABLE/,
    'published Offering pricing policy must be immutable',
  );

  await store.transitionQuote(chatId, quote.id, 'SENT', { userId: user.id });
  await store.transitionQuote(chatId, quote.id, 'ACCEPTED', { userId: user.id });
  const purchaseOrder = await store.createPurchaseOrder(chatId, { quoteId: quote.id }, { userId: user.id });
  const poIncludedLine = purchaseOrder.items.find(item => item.offeringComponentKey === 'installation');
  assert.equal(poIncludedLine.priceTreatment, 'INCLUDED');
  assert.equal(poIncludedLine.unitPriceMinor, 0);
  assert.equal(poIncludedLine.lineTotalMinor, 0);
  assert.equal(poIncludedLine.pricingEvaluation.source, 'OFFERING_INCLUDED_ZERO_INCREMENTAL');
  assert.equal(poIncludedLine.pricingEvaluation.referenceEvaluation.unitPriceMinor, 5000,
    'accepted buyer Purchase Order preserves the included component pricing provenance');

  const revised = await store.createOfferingDraftVersion(chatId, configured.id, {
    idempotencyKey: 'configured-revision', expectedPublishedVersion: 1,
  }, { userId: user.id });
  assert.equal(revised.versions.find(v => v.versionNumber === 2).includedComponentPolicy, 'ZERO_INCREMENTAL',
    'new draft revisions inherit the immutable published inclusion policy');

  assert.equal(db.prepare('SELECT version FROM schema_migrations WHERE version = 92').get()?.version, 92);

  const ui = readFileSync(new URL('../app/src/catalog/offerings.js', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../app/index.html', import.meta.url), 'utf8');
  assert.match(ui, /includedComponentPolicy/);
  assert.match(ui, /offeringIncludedComponentPolicy/);
  assert.match(html, /id="offeringIncludedComponentPolicy"/);
  assert.match(html, /ZERO_INCREMENTAL/);

  console.log('Offering included-component pricing regression: PASS');
} finally {
  await rm(tmp, { recursive: true, force: true });
}
