import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const tmp = await mkdtemp(path.join(os.tmpdir(), 'sellify-11-3-po-'));
process.env.SELLIFY_DATA_DIR = tmp;
process.env.SELLIFY_DB_PATH = path.join(tmp, 'test.sqlite');

const store = await import('../backend/lib/store-sqlite.js');
const authz = await import('../backend/lib/authorization.js');
const user = await store.getOrCreateUserByTelegram(`tg-${Date.now()}`, 'PO Test');
const tenant = await store.createTenantForUser({ userId: user.id, sellerName: 'PO Test', country: 'ET', currency: 'ETB' });
const chatId = tenant.chatId;

const customer = await store.upsertCustomer(chatId, { id: `customer-${Date.now()}`, customerType: 'business', name: 'Acme Ltd' });
await store.saveCatalog(chatId, [{ id: 'cement', name: 'Cement', price: 12500, currency: 'ETB', stock: 100 }]);
const rule = await store.upsertCustomerPricing(chatId, { customerId: customer.id, productId: 'cement', priceMinor: 11000, currency: 'ETB' }, { userId: user.id });

const quote = await store.createQuote(chatId, {
  customerId: customer.id,
  items: [{ productId: 'cement', quantity: 3 }],
  notes: 'Approved commercial quote',
}, { userId: user.id });
await store.transitionQuote(chatId, quote.id, 'SENT', { userId: user.id });
await store.transitionQuote(chatId, quote.id, 'ACCEPTED', { userId: user.id });

const po = await store.createPurchaseOrder(chatId, {
  quoteId: quote.id,
  buyerReference: 'ACME-PO-001',
  notes: 'Buyer purchase order',
}, { userId: user.id });
assert.equal(po.status, 'DRAFT');
assert.equal(po.currency, 'ETB');
assert.equal(po.customerId, customer.id);
assert.equal(po.quoteId, quote.id);
assert.equal(po.subtotalMinor, 33000);
assert.equal(po.totalMinor, 33000);
assert.equal(po.items[0].unitPriceMinor, 11000);
assert.equal(po.items[0].quoteItemId, quote.items[0].id);
assert.deepEqual(po.items[0].pricingEvaluation, quote.items[0].pricingEvaluation,
  'Quote-derived PO retains the accepted line pricing evidence snapshot');
assert.equal(po.buyerReference, 'ACME-PO-001');
assert.equal(rule.id, quote.items[0].pricingRuleId);

await assert.rejects(
  () => store.createPurchaseOrder(chatId, { quoteId: quote.id }, { userId: user.id }),
  error => error?.code === 'PO_ALREADY_EXISTS' && error?.statusCode === 409
);

// Mandatory creation audit failure must roll back the PO header and item rows.
const secondQuote = await store.createQuote(chatId, {
  customerId: customer.id, items: [{ productId: 'cement', quantity: 1 }],
}, { userId: user.id });
await store.transitionQuote(chatId, secondQuote.id, 'SENT', { userId: user.id });
await store.transitionQuote(chatId, secondQuote.id, 'ACCEPTED', { userId: user.id });
const auditDb = store.getDatabaseForTests();
auditDb.exec(`
  CREATE TRIGGER fail_b2b_po_audit_insert
  BEFORE INSERT ON audit_events
  WHEN NEW.entity_type = 'purchase_order'
  BEGIN SELECT RAISE(ABORT, 'forced purchase order audit failure'); END;
`);
try {
  await assert.rejects(
    () => store.createPurchaseOrder(chatId, { quoteId: secondQuote.id }, { userId: user.id }),
    /forced purchase order audit failure/
  );
  assert.equal(auditDb.prepare('SELECT COUNT(*) AS n FROM purchase_orders WHERE quote_id = ?').get(secondQuote.id).n, 0);
  assert.equal(auditDb.prepare('SELECT COUNT(*) AS n FROM purchase_order_items WHERE purchase_order_id IN (SELECT id FROM purchase_orders WHERE quote_id = ?)').get(secondQuote.id).n, 0);
} finally {
  auditDb.exec('DROP TRIGGER IF EXISTS fail_b2b_po_audit_insert');
}



const submitted = await store.transitionPurchaseOrder(chatId, po.id, 'SUBMITTED', { userId: user.id });
assert.equal(submitted.status, 'SUBMITTED');
assert.ok(submitted.submittedAt);

const approved = await store.transitionPurchaseOrder(chatId, po.id, 'APPROVED', { userId: user.id });
assert.equal(approved.status, 'APPROVED');
assert.equal(approved.approvedByUserId, user.id);
assert.ok(approved.approvedAt);

await assert.rejects(
  () => store.transitionPurchaseOrder(chatId, po.id, 'REJECTED', { userId: user.id }, 'too late'),
  error => error?.code === 'INVALID_PO_TRANSITION' && error?.statusCode === 409
);

const listed = await store.listPurchaseOrders(chatId, { customerId: customer.id });
assert.equal(listed.length, 1);
assert.equal(listed[0].id, po.id);

const db = store.getDatabaseForTests();
assert.ok(db);
assert.equal(db.prepare('SELECT version FROM schema_migrations WHERE version = 16').get()?.version, 16);
assert.throws(
  () => db.prepare('UPDATE purchase_order_items SET quantity = 99 WHERE purchase_order_id = ?').run(po.id),
  error => String(error?.message || '').includes('submitted purchase order items are immutable')
);

const buyer = { userId: 'buyer-1', role: 'buyer', organizationId: tenant.organizationId };
assert.equal(authz.authorize(buyer, tenant.organizationId, null, 'b2b_purchase_orders', 'b2b:po:create'), authz.AUTHZ.ALLOW);
assert.equal(authz.authorize(buyer, tenant.organizationId, null, 'b2b_purchase_orders', 'b2b:po:approve'), authz.AUTHZ.DENY);
const manager = { userId: 'manager-1', role: 'manager', organizationId: tenant.organizationId };
assert.equal(authz.authorize(manager, tenant.organizationId, null, 'b2b_purchase_orders', 'b2b:po:approve'), authz.AUTHZ.ALLOW);

// Create and submit a second Purchase Order after the original single-order
// assertions, then race its two possible terminal decisions.
const concurrentPo = await store.createPurchaseOrder(chatId, {
  quoteId: secondQuote.id,
  buyerReference: 'ACME-PO-CONCURRENT-001',
}, { userId: user.id });
await store.transitionPurchaseOrder(chatId, concurrentPo.id, 'SUBMITTED', { userId: user.id });

// Submit competing terminal transitions together. BEGIN IMMEDIATE and the
// expected-state update ensure only one transition can win.
const competingTransitions = await Promise.all([
  store.transitionPurchaseOrder(chatId, concurrentPo.id, 'APPROVED', { userId: user.id })
    .then(result => ({ ok: true, status: result.status }))
    .catch(error => ({ ok: false, code: error?.code || 'UNKNOWN', statusCode: error?.statusCode || 500 })),
  store.transitionPurchaseOrder(chatId, concurrentPo.id, 'REJECTED', { userId: user.id })
    .then(result => ({ ok: true, status: result.status }))
    .catch(error => ({ ok: false, code: error?.code || 'UNKNOWN', statusCode: error?.statusCode || 500 })),
]);
assert.equal(competingTransitions.filter(result => result.ok).length, 1,
  'only one concurrent terminal Purchase Order transition may succeed');
assert.equal(competingTransitions.filter(result => !result.ok).length, 1);
assert.ok(['INVALID_PO_TRANSITION', 'PO_STATE_CONFLICT'].includes(
  competingTransitions.find(result => !result.ok).code
));
const finalConcurrentPo = await store.getPurchaseOrder(chatId, concurrentPo.id);
assert.ok(['APPROVED', 'REJECTED'].includes(finalConcurrentPo.status));

await rm(tmp, { recursive: true, force: true });



console.log('Phase 11.3 B2B PO Approval Regression: PASS');
