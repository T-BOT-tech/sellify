import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const directory = await mkdtemp(path.join(os.tmpdir(), 'sellify-order-pricing-ar-gate-'));
process.env.SELLIFY_DATA_DIR = directory;
process.env.SELLIFY_DB_PATH = path.join(directory, 'test.sqlite');

try {
  const store = await import('../backend/lib/store-sqlite.js');
  const user = await store.getOrCreateUserByTelegram(`pricing-ar-${Date.now()}`, 'Pricing AR Gate');
  const tenant = await store.createTenantForUser({
    userId: user.id,
    sellerName: 'Pricing AR Gate',
    country: 'ET',
    currency: 'ETB',
    timezone: 'Africa/Addis_Ababa',
  });
  const tenantRecord = await store.getTenant(tenant.chatId);
  const actor = {
    userId: user.id,
    role: 'owner',
    organizationId: tenantRecord.organizationId,
    chatId: tenant.chatId,
  };

  await store.saveCatalog(tenant.chatId, [
    { id: 'ar-gate-product', name: 'AR Gate Product', price: 250, currency: 'ETB', stock: 10 },
  ]);
  const customer = await store.upsertCustomer(tenant.chatId, {
    id: 'ar-gate-business-customer',
    customerType: 'business',
    name: 'AR Gate Business Customer',
  });
  const terms = await store.createCreditTerms(tenant.chatId, {
    customerId: customer.id,
    creditLimitMinor: 100000,
    paymentDueDays: 30,
    requiresPo: false,
  }, { userId: user.id });
  await store.transitionCreditTerms(tenant.chatId, terms.id, 'APPROVED', { userId: user.id });

  const [serverVerifiedResult] = await store.saveQueuedOrders(tenant.chatId, [{
    id: 'ar-gate-server-verified-b2b',
    customer_id: customer.id,
    currency: 'ETB',
    items: [{ id: 'ar-gate-product', name: 'AR Gate Product', price: 250, qty: 1, currency: 'ETB' }],
  }]);
  assert.equal(serverVerifiedResult.status, 'synced');
  assert.equal(serverVerifiedResult.pricing_review_status, 'VERIFIED');
  const serverVerifiedOrder = (await store.getOrders(tenant.chatId))
    .find(order => order.id === 'ar-gate-server-verified-b2b');
  assert.equal(serverVerifiedOrder.pricing_review.source, 'SERVER_PRICING');
  assert.equal(serverVerifiedOrder.pricing_review.profile, 'POS');
  const serverVerifiedReceivable = await store.createReceivable(
    tenant.chatId, { sourceType: 'order', sourceId: serverVerifiedResult.order_id }, actor,
  );
  assert.equal(serverVerifiedReceivable.amountMinor, 250);

  async function createMismatchedOrder(id, price) {
    const [result] = await store.saveQueuedOrders(tenant.chatId, [{
      id,
      customer_id: customer.id,
      currency: 'ETB',
      items: [{
        id: 'ar-gate-product',
        name: 'AR Gate Product',
        price,
        qty: 1,
        currency: 'ETB',
      }],
    }]);
    assert.equal(result.status, 'synced');
    assert.equal(result.pricing_review_status, 'REVIEW_REQUIRED');
    return result;
  }

  const accepted = await createMismatchedOrder('ar-gate-accepted-after-review', 300);
  await assert.rejects(
    store.createReceivable(tenant.chatId, { sourceType: 'order', sourceId: accepted.order_id }, actor),
    error => error?.code === 'ORDER_PRICING_REVIEW_REQUIRED' && error?.statusCode === 409,
    'an unreviewed submitted order price must not create Accounts Receivable',
  );
  const acceptedDecision = await store.reviewOrderPricing(
    tenant.chatId,
    accepted.order_id,
    'ACCEPT_AS_SUBMITTED',
    'Reviewed the submitted B2B order price and accepted it.',
    actor,
  );
  assert.equal(acceptedDecision.pricing_review.status, 'APPROVED');
  const acceptedReceivable = await store.createReceivable(
    tenant.chatId,
    { sourceType: 'order', sourceId: accepted.order_id },
    actor,
  );
  assert.equal(acceptedReceivable.sourceId, accepted.order_id);
  assert.equal(acceptedReceivable.amountMinor, 300);
  assert.equal(acceptedReceivable.currency, 'ETB');

  const rejected = await createMismatchedOrder('ar-gate-rejected-after-review', 325);
  await store.reviewOrderPricing(
    tenant.chatId,
    rejected.order_id,
    'REJECT',
    'Submitted price rejected because it is unsupported by available evidence.',
    actor,
  );
  await assert.rejects(
    store.createReceivable(tenant.chatId, { sourceType: 'order', sourceId: rejected.order_id }, actor),
    error => error?.code === 'ORDER_PRICING_REVIEW_REJECTED' && error?.statusCode === 409,
    'a rejected submitted order price must not create Accounts Receivable',
  );

  const legacy = await createMismatchedOrder('ar-gate-legacy-unassessed', 275);
  const db = store.getDatabaseForTests();
  const legacyRow = db.prepare(
    'SELECT local_id, order_json FROM orders WHERE chat_id = ? AND server_order_id = ?'
  ).get(tenant.chatId, legacy.order_id);
  const legacyJson = JSON.parse(legacyRow.order_json);
  delete legacyJson.pricing_review;
  db.prepare('UPDATE orders SET order_json = ? WHERE chat_id = ? AND local_id = ?')
    .run(JSON.stringify(legacyJson), tenant.chatId, legacyRow.local_id);

  await assert.rejects(
    store.createReceivable(tenant.chatId, { sourceType: 'order', sourceId: legacy.order_id }, actor),
    error => error?.code === 'ORDER_PRICING_REVIEW_REQUIRED' && error?.statusCode === 409,
    'legacy orders without pricing provenance must not create Accounts Receivable',
  );
  const legacyDecision = await store.reviewOrderPricing(
    tenant.chatId,
    legacy.order_id,
    'ACCEPT_AS_SUBMITTED',
    'Reviewed legacy order price and explicitly accepted the submitted amount.',
    actor,
  );
  assert.equal(legacyDecision.pricing_review.source, 'LEGACY_UNATTRIBUTED');
  assert.equal(legacyDecision.pricing_review.status, 'APPROVED');
  const legacyReceivable = await store.createReceivable(
    tenant.chatId,
    { sourceType: 'order', sourceId: legacy.order_id },
    actor,
  );
  assert.equal(legacyReceivable.sourceId, legacy.order_id);

  await assert.rejects(
    store.createReceivable(tenant.chatId, { sourceType: 'order', sourceId: accepted.order_id }, actor),
    error => error?.code === 'AR_EXISTS' && error?.statusCode === 409,
    'authorized review must not weaken receivable source idempotency',
  );

  assert.equal(
    db.prepare('SELECT COUNT(*) AS n FROM accounts_receivable WHERE organization_id = ?').get(tenantRecord.organizationId).n,
    3,
    'only server-verified or explicitly approved orders should create receivables',
  );
  const audit = db.prepare(
    "SELECT COUNT(*) AS n FROM audit_events WHERE action = 'order.pricing_reviewed' AND entity_id IN (?, ?, ?)"
  ).get(accepted.order_id, rejected.order_id, legacy.order_id);
  assert.equal(audit.n, 3, 'all pricing decisions must retain their canonical audit events');

  console.log('Order pricing review → Accounts Receivable gate regression: PASS');
} finally {
  await rm(directory, { recursive: true, force: true });
}
