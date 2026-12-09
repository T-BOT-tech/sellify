import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';


// Frontend permission parity and allocation UI contract: manager is allowed by
// the backend policy, so the client must not hide the same AR/invoice actions.
const frontendPermissions = await import('../app/src/auth/permissions.js');
for (const action of [
  'b2b:ar:view', 'b2b:ar:create', 'b2b:ar:manage', 'b2b:ar:allocate',
  'b2b:invoice:view', 'b2b:invoice:create', 'b2b:invoice:manage',
]) assert.equal(frontendPermissions.hasPermission('manager', action), true, `manager frontend permission missing: ${action}`);
assert.equal(frontendPermissions.hasPermission('cashier', 'b2b:ar:allocate'), false);
assert.equal(frontendPermissions.hasPermission('cashier', 'b2b:ar:view'), false);
const receivableUiSource = await readFile(new URL('../app/src/b2b/accounts-receivable.js', import.meta.url), 'utf8');
assert.match(receivableUiSource, /listPayments\(\{ state: 'VERIFIED'/);
assert.match(receivableUiSource, /listPayments\(\{ state: 'RECONCILED'/);
assert.match(receivableUiSource, /payment\.customerId/);
assert.match(receivableUiSource, /payment\.currency/);
assert.match(receivableUiSource, /payment\.orderId/);
assert.match(receivableUiSource, /r\.sourceType/);
assert.match(receivableUiSource, /r\.sourceId/);
assert.match(receivableUiSource, /b2b:ar:allocate/);
assert.match(receivableUiSource, /\/allocate/);

const tmp = await mkdtemp(path.join(os.tmpdir(), 'sellify-11-3-ar-'));
process.env.SELLIFY_DATA_DIR = tmp;
process.env.SELLIFY_DB_PATH = path.join(tmp, 'test.sqlite');

const store = await import('../backend/lib/store-sqlite.js');
const authz = await import('../backend/lib/authorization.js');
const user = await store.getOrCreateUserByTelegram(`tg-${Date.now()}`, 'AR Test');
const tenant = await store.createTenantForUser({ userId: user.id, sellerName: 'AR Test', country: 'ET', currency: 'ETB' });
const chatId = tenant.chatId;
await store.saveCatalog(chatId, [
  { id: 'p1', name: 'AR Product', price: 25000, currency: 'ETB' },
  { id: 'p2', name: 'Audit Product', price: 1000, currency: 'ETB' },
  { id: 'p4', name: 'Allocation Audit Product', price: 1000, currency: 'ETB' },
  { id: 'p5', name: 'Concurrent Allocation Product', price: 5000, currency: 'ETB' },
  { id: 'p6', name: 'Second Order Product', price: 5000, currency: 'ETB' },
  { id: 'p7', name: 'Other Customer Product', price: 5000, currency: 'ETB' },
]);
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


 
async function verifiedPayment(customerId, paymentOrderId, amountMinor) {
  const created = await store.createPayment(chatId, {
    orderId: paymentOrderId, customerId, amountMinor, currency: 'ETB',
  }, { userId: user.id });
  await store.transitionPayment(chatId, created.id, 'RECEIVED', { userId: user.id });
  await store.transitionPayment(chatId, created.id, 'VERIFIED', { userId: user.id });
  return created;
}

const sameCustomerOrder = await store.saveQueuedOrders(chatId, [{
  id: `same-customer-order-${Date.now()}`, customer_id: customer.id, currency: 'ETB',
  items: [{ id: 'p6', name: 'Second Order Product', price: 5000, qty: 1 }], total: 5000,
}]);
assert.equal(sameCustomerOrder[0].status, 'synced');
const sameCustomerReceivable = await store.createReceivable(chatId, {
  sourceType: 'order', sourceId: sameCustomerOrder[0].order_id,
}, { userId: user.id });
const wrongOrderPayment = await verifiedPayment(customer.id, orderId, 5000);
await assert.rejects(
  () => store.allocatePaymentToReceivable(chatId, sameCustomerReceivable.id, {
    paymentId: wrongOrderPayment.id, amountMinor: 5000,
  }, { userId: user.id }),
  error => error?.code === 'PAYMENT_ORDER_MISMATCH' && error?.statusCode === 409,
);
assert.equal((await store.getReceivable(chatId, sameCustomerReceivable.id)).outstandingMinor, 5000);

const otherCustomer = await store.upsertCustomer(chatId, {
  id: `business-other-${Date.now()}`, customerType: 'business', name: 'Other AR Buyer',
});
const otherTerms = await store.createCreditTerms(chatId, {
  customerId: otherCustomer.id, creditLimitMinor: 100000, paymentDueDays: 30, requiresPo: false,
}, { userId: user.id });
await store.transitionCreditTerms(chatId, otherTerms.id, 'APPROVED', { userId: user.id });
const otherOrder = await store.saveQueuedOrders(chatId, [{
  id: `other-customer-order-${Date.now()}`, customer_id: otherCustomer.id, currency: 'ETB',
  items: [{ id: 'p7', name: 'Other Customer Product', price: 5000, qty: 1 }], total: 5000,
}]);
assert.equal(otherOrder[0].status, 'synced');
const otherReceivable = await store.createReceivable(chatId, {
  sourceType: 'order', sourceId: otherOrder[0].order_id,
}, { userId: user.id });
const wrongCustomerPayment = await verifiedPayment(customer.id, orderId, 5000);
await assert.rejects(
  () => store.allocatePaymentToReceivable(chatId, otherReceivable.id, {
    paymentId: wrongCustomerPayment.id, amountMinor: 5000,
  }, { userId: user.id }),
  error => error?.code === 'PAYMENT_CUSTOMER_MISMATCH' && error?.statusCode === 409,
);
assert.equal((await store.getReceivable(chatId, otherReceivable.id)).outstandingMinor, 5000);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ar_payment_allocations').get().n, 2,
  'rejected cross-order and cross-customer allocations must not create allocation rows');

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
// Use two distinct verified payments so the existing (receivable_id, payment_id)
// uniqueness constraint cannot mask a stale receivable-balance race.
const concurrentPaymentA = await verifiedPayment(customer.id, concurrentOrder[0].order_id, 5000);
const concurrentPaymentB = await verifiedPayment(customer.id, concurrentOrder[0].order_id, 5000);
const competing = await Promise.allSettled([
  store.allocatePaymentToReceivable(chatId, concurrentReceivable.id, { paymentId: concurrentPaymentA.id, amountMinor: 3000 }, { userId: user.id }),
  store.allocatePaymentToReceivable(chatId, concurrentReceivable.id, { paymentId: concurrentPaymentB.id, amountMinor: 3000 }, { userId: user.id }),
]);
assert.equal(competing.filter(result => result.status === 'fulfilled').length, 1);
assert.equal(competing.filter(result => result.status === 'rejected').length, 1);
assert.equal((await store.getReceivable(chatId, concurrentReceivable.id)).outstandingMinor, 2000);
assert.equal(db.prepare('SELECT COALESCE(SUM(amount_minor),0) AS n FROM ar_payment_allocations WHERE receivable_id = ?').get(concurrentReceivable.id).n, 3000);


// Approved quote-origin PO -> receivable -> verified customer payment.
// This deliberately uses a payment without an order_id: the PO-backed receivable
// is customer-credit debt, not an Order-backed receivable.
await store.saveCatalog(chatId, [{ id: 'ar-po-product', name: 'PO AR Product', price: 12000, currency: 'ETB', stock: 20 }]);
const poQuote = await store.createQuote(chatId, {
  customerId: customer.id, items: [{ productId: 'ar-po-product', quantity: 2 }],
}, { userId: user.id });
await store.transitionQuote(chatId, poQuote.id, 'SENT', { userId: user.id });
await store.transitionQuote(chatId, poQuote.id, 'ACCEPTED', { userId: user.id });
const approvedSourcePo = await store.createPurchaseOrder(chatId, { quoteId: poQuote.id }, { userId: user.id });
await store.transitionPurchaseOrder(chatId, approvedSourcePo.id, 'SUBMITTED', { userId: user.id });
await store.transitionPurchaseOrder(chatId, approvedSourcePo.id, 'APPROVED', { userId: user.id });
const poReceivable = await store.createReceivable(chatId, {
  sourceType: 'purchase_order', sourceId: approvedSourcePo.id, notes: 'PO-backed Net 30',
}, { userId: user.id });
assert.equal(poReceivable.sourceType, 'purchase_order');
assert.equal(poReceivable.sourceId, approvedSourcePo.id);
assert.equal(poReceivable.customerId, customer.id);
assert.equal(poReceivable.creditTermsId, terms.id);
assert.equal(poReceivable.amountMinor, approvedSourcePo.totalMinor);
assert.equal(poReceivable.outstandingMinor, approvedSourcePo.totalMinor);
assert.equal(poReceivable.currency, approvedSourcePo.currency);
await assert.rejects(
  () => store.createReceivable(chatId, { sourceType: 'purchase_order', sourceId: approvedSourcePo.id }, { userId: user.id }),
  error => error?.code === 'AR_EXISTS' && error?.statusCode === 409
);
const poPaymentPartial = await store.createPayment(chatId, {
  customerId: customer.id, amountMinor: 9000, currency: approvedSourcePo.currency,
}, { userId: user.id });
await store.transitionPayment(chatId, poPaymentPartial.id, 'RECEIVED', { userId: user.id });
await store.transitionPayment(chatId, poPaymentPartial.id, 'VERIFIED', { userId: user.id });
const poPartial = await store.allocatePaymentToReceivable(chatId, poReceivable.id, {
  paymentId: poPaymentPartial.id, amountMinor: 9000,
}, { userId: user.id });
assert.equal(poPartial.status, 'PARTIAL');
assert.equal(poPartial.outstandingMinor, approvedSourcePo.totalMinor - 9000);
const wrongPoCustomerPayment = await store.createPayment(chatId, {
  customerId: otherCustomer.id, amountMinor: 1000, currency: 'ETB',
}, { userId: user.id });
await store.transitionPayment(chatId, wrongPoCustomerPayment.id, 'RECEIVED', { userId: user.id });
await store.transitionPayment(chatId, wrongPoCustomerPayment.id, 'VERIFIED', { userId: user.id });
await assert.rejects(
  () => store.allocatePaymentToReceivable(chatId, poReceivable.id, {
    paymentId: wrongPoCustomerPayment.id, amountMinor: 1000,
  }, { userId: user.id }),
  error => error?.code === 'PAYMENT_CUSTOMER_MISMATCH' && error?.statusCode === 409
);
assert.equal((await store.getReceivable(chatId, poReceivable.id)).outstandingMinor, approvedSourcePo.totalMinor - 9000);

const poPaymentFinal = await store.createPayment(chatId, {
  customerId: customer.id, amountMinor: approvedSourcePo.totalMinor - 9000, currency: approvedSourcePo.currency,
}, { userId: user.id });
await store.transitionPayment(chatId, poPaymentFinal.id, 'RECEIVED', { userId: user.id });
await store.transitionPayment(chatId, poPaymentFinal.id, 'VERIFIED', { userId: user.id });
const poPaid = await store.allocatePaymentToReceivable(chatId, poReceivable.id, {
  paymentId: poPaymentFinal.id, amountMinor: approvedSourcePo.totalMinor - 9000,
}, { userId: user.id });
assert.equal(poPaid.status, 'PAID');
assert.equal(poPaid.outstandingMinor, 0);
const poLedger = await store.listReceivableLedger(chatId, poReceivable.id);
assert.deepEqual(poLedger.map(entry => entry.entryType), ['CHARGE', 'PAYMENT', 'PAYMENT']);
assert.equal(db.prepare('SELECT COALESCE(SUM(amount_minor),0) AS n FROM ar_payment_allocations WHERE receivable_id = ?').get(poReceivable.id).n, approvedSourcePo.totalMinor);

// A PO from another organization is not visible to this receivable authority.
const otherTenant = await store.createTenantForUser({
  userId: user.id, sellerName: 'AR Isolation Tenant', businessType: 'retail', country: 'ET', currency: 'ETB',
});
await assert.rejects(
  () => store.createReceivable(otherTenant.chatId, {
    sourceType: 'purchase_order', sourceId: approvedSourcePo.id,
  }, { userId: user.id }),
  error => error?.code === 'PO_NOT_FOUND' && error?.statusCode === 404
);
assert.equal(await store.getReceivable(otherTenant.chatId, poReceivable.id), null);

// PO-sourced receivable creation must roll back its row and CHARGE ledger if
// the mandatory audit insert fails.
const failedPoQuote = await store.createQuote(chatId, {
  customerId: customer.id, items: [{ productId: 'ar-po-product', quantity: 1 }],
}, { userId: user.id });
await store.transitionQuote(chatId, failedPoQuote.id, 'SENT', { userId: user.id });
await store.transitionQuote(chatId, failedPoQuote.id, 'ACCEPTED', { userId: user.id });
const failedPo = await store.createPurchaseOrder(chatId, { quoteId: failedPoQuote.id }, { userId: user.id });
await store.transitionPurchaseOrder(chatId, failedPo.id, 'SUBMITTED', { userId: user.id });
await store.transitionPurchaseOrder(chatId, failedPo.id, 'APPROVED', { userId: user.id });
db.exec(`
  CREATE TRIGGER fail_b2b_po_ar_audit_insert
  BEFORE INSERT ON audit_events
  WHEN NEW.entity_type = 'accounts_receivable'
  BEGIN SELECT RAISE(ABORT, 'forced PO receivable audit failure'); END;
`);
try {
  await assert.rejects(
    () => store.createReceivable(chatId, { sourceType: 'purchase_order', sourceId: failedPo.id }, { userId: user.id }),
    /forced PO receivable audit failure/
  );
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM accounts_receivable WHERE source_type = ? AND source_id = ?').get('purchase_order', failedPo.id).n, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ar_ledger_entries WHERE metadata_json LIKE ?").get(`%${failedPo.id}%`).n, 0);
} finally {
  db.exec('DROP TRIGGER IF EXISTS fail_b2b_po_ar_audit_insert');
}

await rm(tmp, { recursive: true, force: true });
console.log('Phase 11.3 B2B Accounts Receivable Regression: PASS');
