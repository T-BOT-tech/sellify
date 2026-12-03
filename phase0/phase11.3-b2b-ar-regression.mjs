import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const tmp = await mkdtemp(path.join(os.tmpdir(), 'sellify-11-3-ar-'));
process.env.SELLIFY_DATA_DIR = tmp;
process.env.SELLIFY_DB_PATH = path.join(tmp, 'test.sqlite');

const store = await import('../backend/lib/store-sqlite.js');
const authz = await import('../backend/lib/authorization.js');
const user = await store.getOrCreateUserByTelegram(`tg-${Date.now()}`, 'AR Test');
const tenant = await store.createTenantForUser({ userId: user.id, sellerName: 'AR Test', country: 'ET', currency: 'ETB' });
const chatId = tenant.chatId;
const customer = await store.upsertCustomer(chatId, { id: `business-${Date.now()}`, customerType: 'business', name: 'AR Buyer' });
const terms = await store.createCreditTerms(chatId, { customerId: customer.id, creditLimitMinor: 100000, paymentDueDays: 30, requiresPo: false }, { userId: user.id });
await store.transitionCreditTerms(chatId, terms.id, 'APPROVED', { userId: user.id });

const sync = await store.saveQueuedOrders(chatId, [{
  id: `local-${Date.now()}`, customer_id: customer.id, currency: 'ETB',
  items: [{ id: 'p1', name: 'AR Product', price: 25000, qty: 2 }], total: 50000,
}]);
assert.equal(sync[0].status, 'synced');
const orderId = sync[0].order_id;

const ar = await store.createReceivable(chatId, { sourceType: 'order', sourceId: orderId, notes: 'Net 30' }, { userId: user.id });
assert.equal(ar.status, 'OPEN');
assert.equal(ar.amountMinor, 50000);
assert.equal(ar.outstandingMinor, 50000);
assert.equal(ar.currency, 'ETB');

await assert.rejects(
  () => store.createReceivable(chatId, { sourceType: 'order', sourceId: orderId }, { userId: user.id }),
  error => error?.code === 'AR_EXISTS' && error?.statusCode === 409
);

// A failed mandatory creation audit must roll back both the receivable and its CHARGE ledger entry.
const failedAuditOrder = await store.saveQueuedOrders(chatId, [{
  id: `audit-failure-${Date.now()}`, customer_id: customer.id, currency: 'ETB',
  items: [{ id: 'p2', name: 'Audit Product', price: 1000, qty: 1 }], total: 1000,
}]);
assert.equal(failedAuditOrder[0].status, 'synced');
const db = store.getDatabaseForTests();
db.exec(`
  CREATE TRIGGER fail_b2b_ar_audit_insert
  BEFORE INSERT ON audit_events
  WHEN NEW.entity_type = 'accounts_receivable'
  BEGIN SELECT RAISE(ABORT, 'forced receivable audit failure'); END;
`);
try {
  await assert.rejects(
    () => store.createReceivable(chatId, { sourceType: 'order', sourceId: failedAuditOrder[0].order_id }, { userId: user.id }),
    /forced receivable audit failure/
  );
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM accounts_receivable WHERE source_id = ?').get(failedAuditOrder[0].order_id).n, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ar_ledger_entries WHERE metadata_json LIKE ?").get(`%audit-failure%`).n, 0);
} finally {
  db.exec('DROP TRIGGER IF EXISTS fail_b2b_ar_audit_insert');
}

const payment = await store.createPayment(chatId, { orderId, customerId: customer.id, amountMinor: 20000, currency: 'ETB' }, { userId: user.id });
await store.transitionPayment(chatId, payment.id, 'RECEIVED', { userId: user.id });
await store.transitionPayment(chatId, payment.id, 'VERIFIED', { userId: user.id });
const partial = await store.allocatePaymentToReceivable(chatId, ar.id, { paymentId: payment.id, amountMinor: 20000 }, { userId: user.id });
assert.equal(partial.status, 'PARTIAL');
assert.equal(partial.outstandingMinor, 30000);

const payment2 = await store.createPayment(chatId, { orderId, customerId: customer.id, amountMinor: 30000, currency: 'ETB' }, { userId: user.id });
await store.transitionPayment(chatId, payment2.id, 'RECEIVED', { userId: user.id });
await store.transitionPayment(chatId, payment2.id, 'VERIFIED', { userId: user.id });
const paid = await store.allocatePaymentToReceivable(chatId, ar.id, { paymentId: payment2.id, amountMinor: 30000 }, { userId: user.id });
assert.equal(paid.status, 'PAID');
assert.equal(paid.outstandingMinor, 0);

await assert.rejects(
  () => store.transitionReceivable(chatId, ar.id, 'OPEN', { userId: user.id }),
  error => error?.code === 'INVALID_AR_TRANSITION' && error?.statusCode === 409
);

const ledger = await store.listReceivableLedger(chatId, ar.id);
assert.equal(ledger.length, 3);
assert.equal(ledger[0].entryType, 'CHARGE');
assert.equal(ledger[1].entryType, 'PAYMENT');
assert.equal(ledger[2].entryType, 'PAYMENT');

assert.equal(db.prepare('SELECT version FROM schema_migrations WHERE version = 18').get()?.version, 18);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ar_payment_allocations').get().n, 2);

const buyer = { userId: 'buyer-1', role: 'buyer', organizationId: tenant.organizationId };
assert.equal(authz.authorize(buyer, tenant.organizationId, null, 'b2b_receivables', 'b2b:ar:view'), authz.AUTHZ.DENY);
const manager = { userId: 'manager-1', role: 'manager', organizationId: tenant.organizationId };
assert.equal(authz.authorize(manager, tenant.organizationId, null, 'b2b_receivables', 'b2b:ar:view'), authz.AUTHZ.ALLOW);
assert.equal(authz.authorize(manager, tenant.organizationId, null, 'b2b_receivables', 'b2b:ar:allocate'), authz.AUTHZ.ALLOW);


 // Allocation audit failure must roll back the allocation row, balance update and ledger.
const rollbackOrder = await store.saveQueuedOrders(chatId, [{
  id: `allocation-audit-failure-${Date.now()}`, customer_id: customer.id, currency: 'ETB',
  items: [{ id: 'p4', name: 'Allocation Audit Product', price: 1000, qty: 1 }], total: 1000,
}]);
assert.equal(rollbackOrder[0].status, 'synced');
const rollbackReceivable = await store.createReceivable(chatId, {
  sourceType: 'order', sourceId: rollbackOrder[0].order_id,
}, { userId: user.id });
const rollbackPayment = await store.createPayment(chatId, {
  orderId: rollbackOrder[0].order_id, customerId: customer.id, amountMinor: 1000, currency: 'ETB',
}, { userId: user.id });
await store.transitionPayment(chatId, rollbackPayment.id, 'RECEIVED', { userId: user.id });
await store.transitionPayment(chatId, rollbackPayment.id, 'VERIFIED', { userId: user.id });
db.exec(`
  CREATE TRIGGER fail_b2b_ar_allocation_audit_insert
  BEFORE INSERT ON audit_events
  WHEN NEW.action = 'b2b.receivable.payment-allocated'
  BEGIN SELECT RAISE(ABORT, 'forced allocation audit failure'); END;
`);
try {
  await assert.rejects(
    () => store.allocatePaymentToReceivable(chatId, rollbackReceivable.id, {
      paymentId: rollbackPayment.id, amountMinor: 1000,
    }, { userId: user.id }),
    /forced allocation audit failure/
  );
  assert.equal((await store.getReceivable(chatId, rollbackReceivable.id)).outstandingMinor, 1000);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ar_payment_allocations WHERE payment_id = ?').get(rollbackPayment.id).n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ar_ledger_entries WHERE receivable_id = ?').get(rollbackReceivable.id).n, 1,
    'only the original CHARGE ledger entry should remain');
} finally {
  db.exec('DROP TRIGGER IF EXISTS fail_b2b_ar_allocation_audit_insert');
}

// Competing allocations must serialize against the current outstanding balance.
const concurrentOrder = await store.saveQueuedOrders(chatId, [{
  id: `allocation-concurrency-${Date.now()}`, customer_id: customer.id, currency: 'ETB',
  items: [{ id: 'p5', name: 'Concurrent Allocation Product', price: 5000, qty: 1 }], total: 5000,
}]);
assert.equal(concurrentOrder[0].status, 'synced');
const concurrentReceivable = await store.createReceivable(chatId, {
  sourceType: 'order', sourceId: concurrentOrder[0].order_id,
}, { userId: user.id });
const concurrentPayment = await store.createPayment(chatId, {
  orderId: concurrentOrder[0].order_id, customerId: customer.id, amountMinor: 5000, currency: 'ETB',
}, { userId: user.id });
await store.transitionPayment(chatId, concurrentPayment.id, 'RECEIVED', { userId: user.id });
await store.transitionPayment(chatId, concurrentPayment.id, 'VERIFIED', { userId: user.id });
const competing = await Promise.allSettled([
  store.allocatePaymentToReceivable(chatId, concurrentReceivable.id, { paymentId: concurrentPayment.id, amountMinor: 3000 }, { userId: user.id }),
  store.allocatePaymentToReceivable(chatId, concurrentReceivable.id, { paymentId: concurrentPayment.id, amountMinor: 3000 }, { userId: user.id }),
]);
assert.equal(competing.filter(result => result.status === 'fulfilled').length, 1);
assert.equal(competing.filter(result => result.status === 'rejected').length, 1);
assert.equal((await store.getReceivable(chatId, concurrentReceivable.id)).outstandingMinor, 2000);
assert.equal(db.prepare('SELECT COALESCE(SUM(amount_minor),0) AS n FROM ar_payment_allocations WHERE payment_id = ?').get(concurrentPayment.id).n, 3000);

await rm(tmp, { recursive: true, force: true });
console.log('Phase 11.3 B2B Accounts Receivable Regression: PASS');
