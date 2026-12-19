import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createServer as createNetServer } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { once } from 'node:events';
import os from 'node:os';
import path from 'node:path';

const tmp = await mkdtemp(path.join(os.tmpdir(), 'sellify-b4-quote-order-'));
process.env.SELLIFY_DATA_DIR = tmp;
process.env.SELLIFY_DB_PATH = path.join(tmp, 'test.sqlite');

let serverChild = null;
try {
  const store = await import('../backend/lib/store-sqlite.js');
  const user = await store.getOrCreateUserByTelegram(`tg-b4-${Date.now()}`, 'B4 Test');
  const tenant = await store.createTenantForUser({ userId: user.id, sellerName: 'B4 Test', country: 'ET', currency: 'ETB' });
  const chatId = tenant.chatId;
  const actor = { userId: user.id, role: 'owner', organizationId: tenant.organizationId };
  const customer = await store.upsertCustomer(chatId, {
    id: `b4-customer-${Date.now()}`, customerType: 'business', name: 'B4 Customer',
  });
  await store.saveCatalog(chatId, [
    { id: 'b4-item', name: 'B4 Item', price: 12500, currency: 'ETB', stock: 25 },
    { id: 'b4-fractional', name: 'Bulk Grain', price: 2000, currency: 'ETB', stock: 50, quantity_precision: 2, unit: 'kg' },
    { id: 'b4-installation', name: 'Installation Service', price: 5000, currency: 'ETB', stock: 0, item_type: 'service', unit: 'visit' },
    { id: 'b4-service-info', name: 'Service information', price: 0, currency: 'ETB', stock: 0, item_type: 'service', unit: 'visit' },
  ]);
  await store.upsertCustomerPricing(chatId, {
    customerId: customer.id, productId: 'b4-item', priceMinor: 11000, currency: 'ETB',
  }, actor);

  const quote = await store.createQuote(chatId, {
    customerId: customer.id,
    items: [{ productId: 'b4-item', quantity: 3 }, { productId: 'b4-fractional', quantity: '1.25' }],
    notes: 'Accepted B2B commercial terms',
  }, actor);
  await assert.rejects(
    () => store.createOrderFromAcceptedQuote(chatId, quote.id, {
      idempotencyKey: 'b4-before-accept-0001',
      acceptanceEvidence: { accepted: true, evidenceType: 'telegram_confirmation', evidenceReference: 'msg:before-acceptance' },
    }, actor),
    error => error?.code === 'QUOTE_NOT_ACCEPTED' && error?.statusCode === 409,
  );
  await store.transitionQuote(chatId, quote.id, 'SENT', actor);
  await store.transitionQuote(chatId, quote.id, 'ACCEPTED', actor);

  // Buyer-side PO and seller-side Order are independent documents.
  const po = await store.createPurchaseOrder(chatId, { quoteId: quote.id, buyerReference: 'B4-PO-1' }, actor);
  assert.equal(po.quoteId, quote.id);

  // Mutating current Catalog/Pricing after acceptance must not alter the Quote snapshot.
  await store.saveCatalog(chatId, [
    { id: 'b4-item', name: 'B4 Item Revised', price: 25000, currency: 'ETB', stock: 25 },
    { id: 'b4-fractional', name: 'Bulk Grain Revised', price: 9000, currency: 'ETB', stock: 50, quantity_precision: 2, unit: 'kg' },
    // saveCatalog replaces the tenant's Catalog snapshot; retain service fixtures
    // so the subsequent hybrid Offering can resolve its Product and Service components.
    { id: 'b4-installation', name: 'Installation Service Revised', price: 8000, currency: 'ETB', stock: 0, item_type: 'service', unit: 'visit' },
    { id: 'b4-service-info', name: 'Service information Revised', price: 1000, currency: 'ETB', stock: 0, item_type: 'service', unit: 'visit' },
  ]);
  const db = store.getDatabaseForTests();
  db.prepare(`INSERT INTO orders
    (chat_id, local_id, server_order_id, order_json, total_minor, created_at, status)
    VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(chatId, 'b2b-quote-' + quote.id, 'legacy-collision-' + quote.id,
      JSON.stringify({ id: 'legacy-collision', server_order_id: 'legacy-collision-' + quote.id }),
      0, Date.now(), 'synced');
  const serverSource = readFileSync(new URL('../backend/server.js', import.meta.url), 'utf8');
  assert.match(serverSource, /handleB2BQuoteConversion/);
  assert.match(serverSource, /requireAuthorization\(session, tenant, 'b2b_quotes', 'b2b:quotes:manage'/);
  assert.match(serverSource, /Idempotency-Key/);
  const inventoryBefore = db.prepare('SELECT COUNT(*) AS n FROM inventory_movements').get().n;
  const key = 'b4-idempotency-0001';
  const evidence = {
    accepted: true,
    evidenceType: 'telegram_confirmation',
    evidenceReference: 'telegram-message:customer-confirmed-quote',
  };

  await assert.rejects(
    () => store.createOrderFromAcceptedQuote(chatId, quote.id, { idempotencyKey: 'b4-no-evidence-0001' }, actor),
    error => error?.code === 'QUOTE_ACCEPTANCE_EVIDENCE_REQUIRED' && error?.statusCode === 400,
  );
  const first = await store.createOrderFromAcceptedQuote(chatId, quote.id, {
    idempotencyKey: key, acceptanceEvidence: evidence,
  }, actor);
  assert.equal(first.replayed, false);
  assert.equal(first.order.source_type, 'B2B_QUOTE');
  assert.equal(first.order.source_quote_id, quote.id);
  assert.equal(first.order.customer_id, customer.id);
  assert.notEqual(first.order.id, 'b2b-quote-' + quote.id,
    'conversion local ID must not collide with the legacy deterministic Quote key');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM orders WHERE server_order_id = ?').get(first.order.server_order_id).n, 1);
  assert.ok((await store.getOrders(chatId)).some(order => order.server_order_id === first.order.server_order_id),
    'converted seller Order must appear in the canonical Orders projection');
  const convertedQuote = await store.getQuote(chatId, quote.id);
  assert.equal(convertedQuote.orderConversion.orderId, first.order.server_order_id);
  const quoteUi = readFileSync(new URL('../app/src/b2b/quotes.js', import.meta.url), 'utf8');
  const orderQueueUi = readFileSync(new URL('../app/src/orders/queue.js', import.meta.url), 'utf8');
  const orderReceiptUi = readFileSync(new URL('../app/src/orders/receipts.js', import.meta.url), 'utf8');
  const serviceBookingUi = readFileSync(new URL('../app/src/logistics/service-bookings.js', import.meta.url), 'utf8');
  assert.match(serviceBookingUi, /booking\.order_line_id/,
    'Service Booking workspace must resolve the linked immutable Order line');
  assert.match(serviceBookingUi, /Offering component:/,
    'Service Booking workspace must surface Offering component provenance');
  assert.match(orderQueueUi, /offering_pricing/, 'seller Order queue must display fixed-bundle pricing snapshots');
  assert.match(orderReceiptUi, /offering_pricing/, 'seller Order receipts must display fixed-bundle pricing snapshots');
  assert.match(quoteUi, /quote\.orderConversion\?\.orderId/);
  assert.equal(first.order.total, quote.totalMinor);
  assert.equal(first.order.currency, quote.currency);
  assert.equal(first.order.items.length, quote.items.length);
  assert.equal(first.order.items[0].price, quote.items[0].unitPriceMinor);
  assert.equal(first.order.items[0].quantity_units, quote.items[0].quantityUnits);
  assert.equal(first.order.items[0].quantity_precision, quote.items[0].quantityPrecision);
  assert.deepEqual(first.order.items[0].pricing_evaluation, quote.items[0].pricingEvaluation);
  assert.equal(first.order.items[1].qty, '1.25');
  assert.equal(first.order.items[1].quantity_units, quote.items[1].quantityUnits);
  assert.equal(first.order.items[1].quantity_precision, 2);
  assert.equal(first.order.items[1].price, quote.items[1].unitPriceMinor);
  assert.equal(first.paymentState, 'UNPAID');

  const payment = db.prepare('SELECT state, amount_minor, currency FROM payments WHERE id = ?').get(first.paymentId);
  assert.equal(payment.state, 'UNPAID');
  assert.equal(payment.amount_minor, quote.totalMinor);
  assert.equal(payment.currency, quote.currency);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM b2b_quote_order_conversions WHERE quote_id = ?').get(quote.id).n, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM orders WHERE server_order_id = ?').get(first.order.server_order_id).n, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM inventory_movements').get().n, inventoryBefore);
  assert.equal((await store.getPurchaseOrder(chatId, po.id)).id, po.id);

  const replay = await store.createOrderFromAcceptedQuote(chatId, quote.id, {
    idempotencyKey: key, acceptanceEvidence: evidence,
  }, actor);
  assert.equal(replay.replayed, true);
  assert.equal(replay.order.server_order_id, first.order.server_order_id);
  await assert.rejects(
    () => store.createOrderFromAcceptedQuote(chatId, quote.id, {
      idempotencyKey: key,
      acceptanceEvidence: { ...evidence, evidenceReference: 'different-reference' },
    }, actor),
    error => error?.code === 'IDEMPOTENCY_KEY_CONFLICT' && error?.statusCode === 409,
  );
  const alternateKeyReplay = await store.createOrderFromAcceptedQuote(chatId, quote.id, {
    idempotencyKey: 'b4-idempotency-0002', acceptanceEvidence: evidence,
  }, actor);
  assert.equal(alternateKeyReplay.replayed, true);
  assert.equal(alternateKeyReplay.order.server_order_id, first.order.server_order_id);

  // Concurrent retries must converge on exactly one seller Order and payment shell.
  const concurrentQuote = await store.createQuote(chatId, {
    customerId: customer.id, items: [{ productId: 'b4-item', quantity: 2 }],
  }, actor);
  await store.transitionQuote(chatId, concurrentQuote.id, 'SENT', actor);
  await store.transitionQuote(chatId, concurrentQuote.id, 'ACCEPTED', actor);
  const concurrentResults = await Promise.all([
    store.createOrderFromAcceptedQuote(chatId, concurrentQuote.id, {
      idempotencyKey: 'b4-concurrent-key-0001', acceptanceEvidence: evidence,
    }, actor),
    store.createOrderFromAcceptedQuote(chatId, concurrentQuote.id, {
      idempotencyKey: 'b4-concurrent-key-0001', acceptanceEvidence: evidence,
    }, actor),
  ]);
  assert.equal(concurrentResults[0].order.server_order_id, concurrentResults[1].order.server_order_id);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM b2b_quote_order_conversions WHERE quote_id = ?').get(concurrentQuote.id).n, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM orders WHERE server_order_id = ?').get(concurrentResults[0].order.server_order_id).n, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM payments WHERE order_id = ?').get(concurrentResults[0].order.server_order_id).n, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE action = 'b2b.quote.converted_to_order' AND entity_id = ?").get(concurrentResults[0].order.server_order_id).n, 1,
    'concurrent retries must produce exactly one conversion audit event');


  // Offering-based conversion preserves component provenance for Product and
  // Service lines. DISPLAY_ONLY is informational; conversion creates no
  // booking, stock movement, or financial-ledger transition.
  const hybridOfferingDraft = await store.createOffering(chatId, {
    idempotencyKey: 'b4-hybrid-offering-create-0001',
    name: 'Product with installation',
    description: 'B4 hybrid product and service conversion fixture',
    groups: [],
    components: [
      { componentKey: 'main-product', catalogItemId: 'b4-item', selectionMode: 'REQUIRED',
        quantityMode: 'FIXED', defaultQuantity: '1', priceTreatment: 'CHARGEABLE', displayOrder: 0 },
      { componentKey: 'installation-service', catalogItemId: 'b4-installation', selectionMode: 'REQUIRED',
        quantityMode: 'FIXED', defaultQuantity: '1', priceTreatment: 'CHARGEABLE', displayOrder: 1 },
      { componentKey: 'installation-followup', catalogItemId: 'b4-installation', selectionMode: 'OPTIONAL',
        quantityMode: 'FIXED', defaultQuantity: '1', priceTreatment: 'CHARGEABLE', displayOrder: 2 },
      { componentKey: 'service-info', catalogItemId: 'b4-service-info', selectionMode: 'OPTIONAL',
        quantityMode: 'FIXED', defaultQuantity: '1', priceTreatment: 'DISPLAY_ONLY', displayOrder: 2 },
    ],
  }, actor);
  const hybridDraftVersion = hybridOfferingDraft.versions.find(version => version.versionNumber === 1);
  const hybridOffering = await store.publishOffering(chatId, hybridOfferingDraft.id, {
    idempotencyKey: 'b4-hybrid-offering-publish-0001',
    expectedRecordVersion: hybridDraftVersion.recordVersion,
  }, actor);
  const hybridQuote = await store.createQuote(chatId, {
    customerId: customer.id,
    offerings: [{
      offeringId: hybridOffering.id,
      versionNumber: 1,
      components: [{ componentKey: 'service-info' }, { componentKey: 'installation-followup' }],
    }],
    notes: 'B4 hybrid Offering conversion snapshot',
  }, actor);
  assert.equal(hybridQuote.items.length, 4);
  const hybridProductSnapshot = hybridQuote.items.find(item => item.offeringComponentKey === 'main-product');
  const hybridServiceSnapshot = hybridQuote.items.find(item => item.offeringComponentKey === 'installation-service');
  const hybridFollowupSnapshot = hybridQuote.items.find(item => item.offeringComponentKey === 'installation-followup');
  const hybridInfoSnapshot = hybridQuote.items.find(item => item.offeringComponentKey === 'service-info');
  assert.equal(hybridProductSnapshot.catalogItemType, 'product');
  assert.equal(hybridServiceSnapshot.catalogItemType, 'service');
  assert.equal(hybridFollowupSnapshot.catalogItemType, 'service');
  assert.equal(hybridInfoSnapshot.priceTreatment, 'DISPLAY_ONLY');
  assert.equal(hybridInfoSnapshot.unitPriceMinor, 0);
  assert.equal(hybridInfoSnapshot.lineTotalMinor, 0);
  await store.transitionQuote(chatId, hybridQuote.id, 'SENT', actor);
  await store.transitionQuote(chatId, hybridQuote.id, 'ACCEPTED', actor);

  // Fixed-bundle Offering pricing is a separate immutable Offering-level
  // snapshot and must survive Quote-to-Order conversion verbatim.
  const fixedBundleDraft = await store.createOffering(chatId, {
    idempotencyKey: 'b4-fixed-bundle-create-0001',
    name: 'Fixed bundle with installation',
    description: 'B4 fixed-bundle conversion fixture',
    pricingMode: 'FIXED_BUNDLE',
    fixedBundlePrice: '250.00',
    groups: [],
    components: [
      { componentKey: 'bundle-product', catalogItemId: 'b4-item', selectionMode: 'REQUIRED',
        quantityMode: 'FIXED', defaultQuantity: '1', priceTreatment: 'INCLUDED', displayOrder: 0 },
      { componentKey: 'bundle-installation', catalogItemId: 'b4-installation', selectionMode: 'REQUIRED',
        quantityMode: 'FIXED', defaultQuantity: '1', priceTreatment: 'CHARGEABLE', displayOrder: 1 },
    ],
  }, actor);
  const fixedBundleDraftVersion = fixedBundleDraft.versions.find(version => version.versionNumber === 1);
  const fixedBundleOffering = await store.publishOffering(chatId, fixedBundleDraft.id, {
    idempotencyKey: 'b4-fixed-bundle-publish-0001',
    expectedRecordVersion: fixedBundleDraftVersion.recordVersion,
  }, actor);
  const fixedBundleQuotePayload = {
    customerId: customer.id,
    offerings: [{ offeringId: fixedBundleOffering.id, versionNumber: 1 }],
    notes: 'B4 fixed-bundle conversion snapshot',
  };
  const fixedBundleQuoteKey = 'b4-fixed-bundle-quote-create-0001';
  const fixedBundleQuotes = await Promise.all([
    store.createQuote(chatId, { ...fixedBundleQuotePayload, idempotencyKey: fixedBundleQuoteKey }, actor),
    store.createQuote(chatId, { ...fixedBundleQuotePayload, idempotencyKey: fixedBundleQuoteKey }, actor),
  ]);
  assert.equal(new Set(fixedBundleQuotes.map(item => item.id)).size, 1,
    'concurrent Offering Quote creation must return one canonical Quote');
  assert.equal(fixedBundleQuotes.filter(item => item.replayed).length, 1);
  const fixedBundleQuote = fixedBundleQuotes.find(item => !item.replayed) || fixedBundleQuotes[0];
  assert.equal(fixedBundleQuote.offeringPricing.length, 1);
  assert.equal(fixedBundleQuote.offeringPricing[0].pricingMode, 'FIXED_BUNDLE');
  assert.equal(fixedBundleQuote.offeringPricing[0].amountMinor, 25000);
  await store.transitionQuote(chatId, fixedBundleQuote.id, 'SENT', actor);
  await store.transitionQuote(chatId, fixedBundleQuote.id, 'ACCEPTED', actor);

  // Mutate Catalog after acceptance. Conversion must preserve the accepted
  // Quote's snapshot, not substitute current Catalog names or prices.
  await store.saveCatalog(chatId, [
    { id: 'b4-item', name: 'B4 Item Revised After Acceptance', price: 99000, currency: 'ETB', stock: 25 },
    { id: 'b4-fractional', name: 'Bulk Grain Revised', price: 9000, currency: 'ETB', stock: 50, quantity_precision: 2, unit: 'kg' },
    { id: 'b4-installation', name: 'Installation Revised After Acceptance', price: 88000, currency: 'ETB', stock: 0, item_type: 'service', unit: 'visit' },
    { id: 'b4-service-info', name: 'Service information revised', price: 7000, currency: 'ETB', stock: 0, item_type: 'service', unit: 'visit' },
  ]);
  const hybridBookingsBefore = db.prepare('SELECT COUNT(*) AS n FROM service_bookings').get().n;
  const hybridInventoryBefore = db.prepare('SELECT COUNT(*) AS n FROM inventory_movements').get().n;
  const hybridLedgerBefore = db.prepare('SELECT COUNT(*) AS n FROM payment_ledger_entries').get().n;
  const hybridConverted = await store.createOrderFromAcceptedQuote(chatId, hybridQuote.id, {
    idempotencyKey: 'b4-hybrid-convert-0001',
    acceptanceEvidence: evidence,
  }, actor);
  assert.equal(hybridConverted.order.items.length, hybridQuote.items.length);
  const convertedProduct = hybridConverted.order.items.find(item => item.offering_component_key === 'main-product');
  const convertedService = hybridConverted.order.items.find(item => item.offering_component_key === 'installation-service');
  const convertedFollowup = hybridConverted.order.items.find(item => item.offering_component_key === 'installation-followup');
  const convertedInfo = hybridConverted.order.items.find(item => item.offering_component_key === 'service-info');
  assert.equal(convertedProduct.price, hybridProductSnapshot.unitPriceMinor);
  assert.equal(convertedProduct.description, hybridProductSnapshot.description);
  assert.equal(convertedProduct.offering_id, hybridProductSnapshot.offeringId);
  assert.equal(convertedProduct.offering_version_id, hybridProductSnapshot.offeringVersionId);
  assert.equal(convertedService.catalog_item_type, 'service');
  assert.equal(convertedService.order_line_id, hybridServiceSnapshot.id,
    'accepted Quote line identity must survive as the canonical seller Order line reference');
  assert.equal(convertedService.price, hybridServiceSnapshot.unitPriceMinor);
  assert.equal(convertedService.offering_component_key, hybridServiceSnapshot.offeringComponentKey);
  assert.equal(convertedService.offering_version_id, hybridServiceSnapshot.offeringVersionId);
  assert.equal(convertedFollowup.catalog_item_type, 'service');
  assert.equal(convertedFollowup.order_line_id, hybridFollowupSnapshot.id);
  assert.notEqual(convertedFollowup.order_line_id, convertedService.order_line_id);
  assert.equal(convertedInfo.price_treatment, 'DISPLAY_ONLY');
  assert.equal(convertedInfo.price, 0);
  assert.equal(hybridConverted.paymentState, 'UNPAID');

  const fixedBundleConverted = await store.createOrderFromAcceptedQuote(chatId, fixedBundleQuote.id, {
    idempotencyKey: 'b4-fixed-bundle-convert-0001',
    acceptanceEvidence: evidence,
  }, actor);
  assert.deepEqual(fixedBundleConverted.order.offering_pricing, fixedBundleQuote.offeringPricing,
    'seller Order must preserve the accepted Offering-level fixed-bundle snapshot exactly');
  assert.equal(fixedBundleConverted.order.offering_pricing[0].amountMinor, 25000);
  assert.equal(fixedBundleConverted.order.offering_pricing[0].pricingMode, 'FIXED_BUNDLE');
  assert.equal(fixedBundleConverted.paymentState, 'UNPAID');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM service_bookings').get().n, hybridBookingsBefore,
    'Quote conversion must not create a Service Booking');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM inventory_movements').get().n, hybridInventoryBefore,
    'Quote conversion must not reserve or move Inventory');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM payment_ledger_entries').get().n, hybridLedgerBefore,
    'creating an UNPAID Payment shell must not post a financial ledger entry');

  // Audit failure must roll back the Order, payment shell, and conversion row.
  const rollbackQuote = await store.createQuote(chatId, {
    customerId: customer.id, items: [{ productId: 'b4-item', quantity: 1 }],
  }, actor);
  await store.transitionQuote(chatId, rollbackQuote.id, 'SENT', actor);
  await store.transitionQuote(chatId, rollbackQuote.id, 'ACCEPTED', actor);
  const paymentsBeforeRollback = db.prepare('SELECT COUNT(*) AS n FROM payments').get().n;
  const ordersBeforeRollback = db.prepare('SELECT COUNT(*) AS n FROM orders').get().n;
  db.exec(`
    CREATE TRIGGER fail_b4_conversion_audit
    BEFORE INSERT ON audit_events
    WHEN NEW.action = 'b2b.quote.converted_to_order'
    BEGIN SELECT RAISE(ABORT, 'forced B4 audit failure'); END;
  `);
  try {
    await assert.rejects(
      () => store.createOrderFromAcceptedQuote(chatId, rollbackQuote.id, {
        idempotencyKey: 'b4-idempotency-rollback',
        acceptanceEvidence: evidence,
      }, actor),
      /forced B4 audit failure/,
    );
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM b2b_quote_order_conversions WHERE quote_id = ?').get(rollbackQuote.id).n, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM orders WHERE json_extract(order_json, '$.source_quote_id') = ?").get(rollbackQuote.id).n, 0);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM payments').get().n, paymentsBeforeRollback);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM orders').get().n, ordersBeforeRollback);
  } finally {
    db.exec('DROP TRIGGER IF EXISTS fail_b4_conversion_audit');
  }

  // Exercise the real authenticated HTTP route, not only the store function.
  const httpQuote = await store.createQuote(chatId, {
    customerId: customer.id, items: [{ productId: 'b4-item', quantity: 1 }],
  }, actor);
  await store.transitionQuote(chatId, httpQuote.id, 'SENT', actor);
  await store.transitionQuote(chatId, httpQuote.id, 'ACCEPTED', actor);
  const staffUser = await store.getOrCreateUserByTelegram(`tg-b4-staff-${Date.now()}`, 'B4 Staff');
  await store.ensureMembership(staffUser.id, chatId, 'staff');
  const ownerSession = await store.createSession({ userId: user.id, chatId, deviceName: 'B4 owner HTTP' });
  const staffSession = await store.createSession({ userId: staffUser.id, chatId, deviceName: 'B4 staff HTTP' });
  const otherUser = await store.getOrCreateUserByTelegram(`tg-b4-other-${Date.now()}`, 'B4 Other Owner');
  const otherTenant = await store.createTenantForUser({ userId: otherUser.id, sellerName: 'B4 Other Tenant', country: 'ET', currency: 'ETB' });
  const otherSession = await store.createSession({ userId: otherUser.id, chatId: otherTenant.chatId, deviceName: 'B4 other tenant HTTP' });

  const port = await new Promise((resolve, reject) => {
    const probe = createNetServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const value = probe.address().port;
      probe.close(error => error ? reject(error) : resolve(value));
    });
  });
  serverChild = spawn(process.execPath, [path.resolve('backend/server.js')], {
    cwd: path.resolve('.'),
    env: {
      ...process.env, PORT: String(port), NODE_ENV: 'test',
      SELLIFY_DATA_DIR: tmp, SELLIFY_DB_PATH: path.join(tmp, 'test.sqlite'),
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let serverStderr = '';
  serverChild.stderr.setEncoding('utf8');
  serverChild.stderr.on('data', chunk => { serverStderr += chunk; });
  let ready = false;
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try {
      if ((await fetch('http://127.0.0.1:' + port + '/health')).ok) {
        ready = true;
        break;
      }
    } catch {}
    if (serverChild.exitCode !== null) throw new Error('B4 HTTP backend exited: ' + serverChild.exitCode + ' ' + serverStderr);
    await sleep(50);
  }
  assert.equal(ready, true, 'B4 HTTP backend did not become ready: ' + serverStderr);

  const quoteCreatePayload = {
    customerId: customer.id,
    items: [{ productId: 'b4-item', quantity: 2 }],
    notes: 'B4 HTTP Quote creation idempotency',
  };
  async function createQuoteHttp(token, key, payload = quoteCreatePayload) {
    const response = await fetch('http://127.0.0.1:' + port
      + '/tenants/' + encodeURIComponent(chatId) + '/b2b/quotes', {
      method: 'POST',
      headers: {
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        'Content-Type': 'application/json',
        ...(key ? { 'Idempotency-Key': key } : {}),
      },
      body: JSON.stringify(payload),
    });
    return { response, body: await response.json().catch(() => ({})) };
  }
  const missingQuoteKey = await createQuoteHttp(ownerSession.token, null);
  assert.equal(missingQuoteKey.response.status, 400);
  assert.equal(missingQuoteKey.body.error.code, 'QUOTE_IDEMPOTENCY_KEY_REQUIRED');
  const quoteCreateKey = 'b4-http-quote-create-0001';
  const concurrentQuoteCreates = await Promise.all([
    createQuoteHttp(ownerSession.token, quoteCreateKey),
    createQuoteHttp(ownerSession.token, quoteCreateKey),
  ]);
  assert.deepEqual(concurrentQuoteCreates.map(item => item.response.status).sort(), [200, 201]);
  const createdQuoteResponse = concurrentQuoteCreates.find(item => item.response.status === 201);
  const replayedQuoteResponse = concurrentQuoteCreates.find(item => item.response.status === 200);
  assert.ok(createdQuoteResponse?.body.quote?.id);
  assert.equal(createdQuoteResponse.body.quote.replayed, false);
  assert.equal(replayedQuoteResponse.body.quote.replayed, true);
  assert.equal(replayedQuoteResponse.body.quote.id, createdQuoteResponse.body.quote.id);
  assert.equal(db.prepare(`
    SELECT COUNT(*) AS n FROM b2b_quote_creation_idempotency
    WHERE idempotency_key = ?
  `).get(quoteCreateKey).n, 1);
  const mismatchedQuoteReplay = await createQuoteHttp(ownerSession.token, quoteCreateKey, {
    ...quoteCreatePayload, items: [{ productId: 'b4-item', quantity: 3 }],
  });
  assert.equal(mismatchedQuoteReplay.response.status, 409);
  assert.equal(mismatchedQuoteReplay.body.error.code, 'QUOTE_IDEMPOTENCY_CONFLICT');

  const conversionPath = '/tenants/' + encodeURIComponent(chatId)
    + '/b2b/quotes/' + encodeURIComponent(httpQuote.id) + '/convert';
  const acceptanceEvidence = {
    accepted: true, evidenceType: 'customer_message',
    evidenceReference: 'customer-email:accepted-quote-http-regression',
  };
  async function convert(token, key, evidence = acceptanceEvidence, tenantPath = chatId, quoteId = httpQuote.id) {
    const response = await fetch('http://127.0.0.1:' + port
      + '/tenants/' + encodeURIComponent(tenantPath) + '/b2b/quotes/' + encodeURIComponent(quoteId) + '/convert', {
      method: 'POST',
      headers: {
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        'Content-Type': 'application/json',
        'Idempotency-Key': key,
      },
      body: JSON.stringify({ acceptanceEvidence: evidence }),
    });
    return { response, body: await response.json().catch(() => ({})) };
  }

  const unauthenticated = await convert(null, 'b4-http-unauth-0001');
  assert.equal(unauthenticated.response.status, 401);
  const forbidden = await convert(staffSession.token, 'b4-http-staff-0001');
  assert.equal(forbidden.response.status, 403);
  const httpInventoryBefore = db.prepare('SELECT COUNT(*) AS n FROM inventory_movements').get().n;
  const created = await convert(ownerSession.token, 'b4-http-owner-0001');
  assert.equal(created.response.status, 201);
  assert.equal(created.body.order.source_type, 'B2B_QUOTE');
  assert.equal(created.body.order.source_quote_id, httpQuote.id);
  assert.equal(created.body.paymentState, 'UNPAID');
  assert.ok(created.body.paymentId);
  const httpReplay = await convert(ownerSession.token, 'b4-http-owner-0001');
  assert.equal(httpReplay.response.status, 200);
  assert.equal(httpReplay.body.order.server_order_id, created.body.order.server_order_id);
  const hybridBookingsUrl = 'http://127.0.0.1:' + port + '/tenants/' + encodeURIComponent(chatId)
    + '/orders/' + encodeURIComponent(hybridConverted.order.server_order_id) + '/service-bookings';
  const hybridBookingPayload = {
    service_item_id: 'b4-installation',
    order_line_id: convertedService.order_line_id,
    requested_start: '2027-01-12T09:00:00+03:00',
    requested_end: '2027-01-12T10:00:00+03:00',
    appointment_mode: 'ON_SITE',
  };
  const hybridBookingKey = 'b4-hybrid-service-booking-0001';
  async function createHybridBooking(key, payload = hybridBookingPayload) {
    const response = await fetch(hybridBookingsUrl, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + ownerSession.token,
        'Content-Type': 'application/json',
        'Idempotency-Key': key,
      },
      body: JSON.stringify(payload),
    });
    return { response, body: await response.json().catch(() => ({})) };
  }
  const ambiguousHybridBookingPayload = { ...hybridBookingPayload };
  delete ambiguousHybridBookingPayload.order_line_id;
  const ambiguousHybridBooking = await createHybridBooking('b4-hybrid-service-booking-ambiguous-0001', ambiguousHybridBookingPayload);
  assert.equal(ambiguousHybridBooking.response.status, 409);
  assert.equal(ambiguousHybridBooking.body.error.code, 'SERVICE_BOOKING_ORDER_LINE_REQUIRED',
    'duplicate service Catalog items in an Offering require an exact component Order-line reference');

  const hybridBooking = await createHybridBooking(hybridBookingKey);
  assert.equal(hybridBooking.response.status, 201,
    'an accepted Quote service component must be bookable through the canonical Service Booking HTTP boundary');
  assert.equal(hybridBooking.body.booking.status, 'REQUESTED');
  assert.equal(hybridBooking.body.booking.order_line_id, convertedService.order_line_id,
    'the booking must retain the exact accepted Offering component Order line');
  const hybridBookingReplay = await createHybridBooking(hybridBookingKey);
  assert.equal(hybridBookingReplay.response.status, 200);
  assert.equal(hybridBookingReplay.body.replayed, true);
  assert.equal(hybridBookingReplay.body.booking.id, hybridBooking.body.booking.id);
  const followupBooking = await createHybridBooking('b4-hybrid-followup-booking-0001', {
    ...hybridBookingPayload,
    order_line_id: convertedFollowup.order_line_id,
    requested_start: '2027-01-14T09:00:00+03:00',
    requested_end: '2027-01-14T10:00:00+03:00',
  });
  assert.equal(followupBooking.response.status, 201);
  assert.equal(followupBooking.body.booking.order_line_id, convertedFollowup.order_line_id);
  assert.notEqual(followupBooking.body.booking.id, hybridBooking.body.booking.id);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM service_bookings WHERE server_order_id = ?')
    .get(hybridConverted.order.server_order_id).n, 2,
    'distinct Offering service components must create independently traceable operational requests');

  const displayOnlyBooking = await createHybridBooking('b4-display-only-booking-0001', {
    ...hybridBookingPayload,
    service_item_id: 'b4-service-info',
    order_line_id: convertedInfo.order_line_id,
    requested_start: '2027-01-13T09:00:00+03:00',
    requested_end: '2027-01-13T10:00:00+03:00',
  });
  assert.equal(displayOnlyBooking.response.status, 409);
  assert.equal(displayOnlyBooking.body.error.code, 'SERVICE_BOOKING_COMPONENT_NOT_ACTIONABLE',
    'DISPLAY_ONLY service components must not create operational bookings');

  const wrongComponentBooking = await createHybridBooking('b4-wrong-component-booking-0001', {
    ...hybridBookingPayload,
    order_line_id: convertedProduct.order_line_id,
  });
  assert.equal(wrongComponentBooking.response.status, 409);
  assert.equal(wrongComponentBooking.body.error.code, 'SERVICE_BOOKING_ORDER_LINE_INVALID',
    'a product Order line cannot be used as a Service Booking reference');

  const httpConflict = await convert(ownerSession.token, 'b4-http-owner-0001', {
    ...acceptanceEvidence, evidenceReference: 'different-http-evidence',
  });
  assert.equal(httpConflict.response.status, 409);
  const foreignTenant = await convert(otherSession.token, 'b4-http-foreign-0001');
  assert.ok(foreignTenant.response.status >= 400);
  const foreignQuote = await convert(ownerSession.token, 'b4-http-foreign-quote-0001', acceptanceEvidence, chatId, 'quote-from-another-tenant');
  assert.equal(foreignQuote.response.status, 404);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM inventory_movements').get().n, httpInventoryBefore);
  assert.equal(db.prepare('SELECT state FROM payments WHERE id = ?').get(created.body.paymentId).state, 'UNPAID');
  assert.equal((await store.getQuote(chatId, httpQuote.id)).orderConversion.orderId, created.body.order.server_order_id);

  assert.equal(db.prepare('SELECT version FROM schema_migrations WHERE version = 94').get()?.version, 94);
  assert.equal(db.prepare('SELECT version FROM schema_migrations WHERE version = 98').get()?.version, 98);
  console.log('B4 Accepted Quote → Order → Service Booking component handoff Store + HTTP Regression: PASS');
} finally {
  if (serverChild && serverChild.exitCode === null) {
    serverChild.kill('SIGTERM');
    await Promise.race([once(serverChild, 'exit'), sleep(2000)]);
  }
  await rm(tmp, { recursive: true, force: true });
}
