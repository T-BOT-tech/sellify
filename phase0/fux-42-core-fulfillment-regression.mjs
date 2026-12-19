import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sellify-fux42-'));
process.env.SELLIFY_DATA_DIR = dataDir;
process.env.SELLIFY_DB_PATH = path.join(dataDir, 'sellify.sqlite');

const {
  getOrCreateTenant,
  saveQueuedOrders,
  getOrders,
  createServiceBooking,
  saveCatalog,
  getOrderFulfillment,
  appendInventoryMovement,
  transitionOrderFulfillment,
  transitionDeliveryAssignment,
  getDatabaseForTests,
  getOrCreateUserByTelegram,
  coreFulfillmentContract,
} = await import('../backend/lib/store-sqlite.js');

const chatId = 'fux42-chat';
const tenant = await getOrCreateTenant(chatId);
await saveCatalog(chatId, [
  { id: 'product-1', name: 'Test item', price: 500, stock: 5 },
  { id: 'service-type-alias', name: 'Legacy type service', price: 700, type: 'service', stock: 9 },
  { id: 'service-canonical', name: 'Canonical service', price: 800, item_type: 'service', stock: 11 },
]);
const initialInventory = await (await import('../backend/lib/store-sqlite.js')).getInventoryBalances(chatId);
assert.equal(initialInventory.find(row => row.productId === 'service-type-alias'), undefined,
  'legacy type=service records must not seed canonical opening-balance movements');
assert.equal(initialInventory.find(row => row.productId === 'service-canonical'), undefined,
  'canonical item_type=service records must not seed canonical opening-balance movements');
const normalizedCatalog = await (await import('../backend/lib/store-sqlite.js')).getCatalog(chatId);
assert.equal(normalizedCatalog.products.find(item => item.id === 'service-type-alias')?.item_type, 'service',
  'legacy type alias must normalize into canonical item_type');
await appendInventoryMovement(chatId, { productId: 'product-1', quantity: 5, movementType: 'PURCHASE', eventId: 'fux42-opening-purchase' });
const queuedOrderInput = {
  id: 'local-fux42-1',
  items: [
    { item_id: 'product-1', name: 'Test item', qty: 1, price: 500, item_type: 'service', type: 'service' },
    { item_id: 'service-type-alias', name: 'Legacy type service', qty: 1, price: 700, item_type: 'product', type: 'product' },
  ],
  fulfillment_type: 'delivery',
  delivery_address: 'Jimma',
  scheduled_time: '2026-09-24T12:00:00Z',
};
const syncResult = await saveQueuedOrders(chatId, [queuedOrderInput]);
assert.equal(syncResult[0].status, 'synced');
const orderId = syncResult[0].order_id;
const canonicalSellerOrder = (await getOrders(chatId)).find(order => order.server_order_id === orderId);
assert.ok(canonicalSellerOrder?.items?.[0]?.order_line_id,
  'server-synced seller Order lines must receive immutable server-owned identities');
const productLine = canonicalSellerOrder.items.find(item => item.item_id === 'product-1');
const serviceLine = canonicalSellerOrder.items.find(item => item.item_id === 'service-type-alias');
assert.equal(productLine.catalog_item_type, 'product',
  'server must snapshot canonical Product type even when a client labels the line as Service');
assert.equal(serviceLine.catalog_item_type, 'service',
  'server must snapshot canonical Service type even when a client labels the line as Product');
const serviceBookingActor = { userId: 'fux42-service-user', deviceId: 'fux42-service-device', locationId: null };
await assert.rejects(
  createServiceBooking(chatId, orderId, {
    idempotency_key: 'fux42-product-line-booking',
    service_item_id: 'product-1',
    order_line_id: productLine.order_line_id,
    requested_start: '2027-02-01T09:00:00Z',
    requested_end: '2027-02-01T10:00:00Z',
    appointment_mode: 'ON_SITE',
  }, serviceBookingActor),
  error => error.code === 'SERVICE_BOOKING_ORDER_LINE_INVALID',
  'a client-supplied item_type must not turn a canonical Product into a bookable Service',
);
const posServiceBooking = await createServiceBooking(chatId, orderId, {
  idempotency_key: 'fux42-service-line-booking',
  service_item_id: 'service-type-alias',
  order_line_id: serviceLine.order_line_id,
  requested_start: '2027-02-02T09:00:00Z',
  requested_end: '2027-02-02T10:00:00Z',
  appointment_mode: 'ON_SITE',
}, serviceBookingActor);
assert.equal(posServiceBooking.booking.order_line_id, serviceLine.order_line_id,
  'a canonical Service line in a normal seller Order must retain exact booking traceability');
const initialOrderLineIds = canonicalSellerOrder.items.map(item => item.order_line_id);
assert.equal(new Set(initialOrderLineIds).size, initialOrderLineIds.length,
  'every canonical seller Order line must have a distinct identity');
const syncRetry = await saveQueuedOrders(chatId, [queuedOrderInput]);
assert.equal(syncRetry[0].status, 'synced');
assert.equal(syncRetry[0].order_id, orderId,
  'retrying the same local Order must recover the same canonical Order');
const retriedSellerOrder = (await getOrders(chatId)).find(order => order.server_order_id === orderId);
assert.deepEqual(retriedSellerOrder.items.map(item => item.order_line_id), initialOrderLineIds,
  'idempotent Order sync must preserve server-assigned Order-line identities');

let fulfillment = await getOrderFulfillment(chatId, orderId);
assert.equal(fulfillment, null);

const actor = {
  userId: 'fux42-user',
  deviceId: 'fux42-device',
  locationId: null,
};

const originalProof = { type: 'photo', reference: 'proof-fux42' };
fulfillment = await transitionOrderFulfillment(chatId, orderId, 'out_for_delivery', actor, {
  idempotencyKey: 'fux42-command-1',
  proof: originalProof,
});
assert.equal(fulfillment.status, 'out_for_delivery');
assert.equal(fulfillment.fulfillmentType, 'delivery');
assert.equal(fulfillment.destination, 'Jimma');
assert.equal(fulfillment.organizationId, tenant.organizationId);

const replay = await transitionOrderFulfillment(chatId, orderId, 'out_for_delivery', actor, {
  idempotencyKey: 'fux42-command-1',
  proof: originalProof,
});
assert.equal(replay.id, fulfillment.id);
assert.equal(replay.status, 'out_for_delivery');

await assert.rejects(
  transitionOrderFulfillment(chatId, orderId, 'delivered', actor, {
    idempotencyKey: 'fux42-proof-overwrite',
    proof: { type: 'photo', reference: 'tampered-proof' },
  }),
  (error) => error?.code === 'DELIVERY_PROOF_IMMUTABLE' && error?.statusCode === 409,
);
const unchangedProof = await getOrderFulfillment(chatId, orderId);
assert.deepEqual(unchangedProof.proof, originalProof,
  'a rejected proof replacement must leave the previously captured proof unchanged');

fulfillment = await transitionOrderFulfillment(chatId, orderId, 'delivered', actor, {
  idempotencyKey: 'fux42-command-2',
  proof: originalProof,
});
assert.equal(fulfillment.status, 'delivered');
const balances = await (await import('../backend/lib/store-sqlite.js')).getInventoryBalances(chatId);
const productBalance = balances.find((row) => row.productId === 'product-1');
assert.equal(productBalance?.quantity, 9);
assert.deepEqual(fulfillment.proof, { type: 'photo', reference: 'proof-fux42' });

// Legacy orders may already carry proof in order_json before a fulfillment row
// exists. A conflicting first fulfillment command must not seed a row with the
// caller's replacement proof and conceal that legacy evidence.
const legacyProof = { type: 'photo', reference: 'legacy-proof-fux42' };
const legacySyncResult = await saveQueuedOrders(chatId, [{
  id: 'local-fux42-legacy-proof',
  items: [{ item_id: 'product-1', name: 'Test item', qty: 1, price: 500 }],
  fulfillment_type: 'delivery',
  delivery_address: 'Jimma',
  fulfillment_proof: legacyProof,
}]);
assert.equal(legacySyncResult[0].status, 'synced');
const legacyOrderId = legacySyncResult[0].order_id;
await assert.rejects(
  transitionOrderFulfillment(chatId, legacyOrderId, 'out_for_delivery', actor, {
    idempotencyKey: 'fux42-legacy-proof-overwrite',
    proof: { type: 'photo', reference: 'replacement-legacy-proof' },
  }),
  (error) => error?.code === 'DELIVERY_PROOF_IMMUTABLE' && error?.statusCode === 409,
);
assert.equal(await getOrderFulfillment(chatId, legacyOrderId), null,
  'a rejected legacy-proof replacement must not leave a partially created fulfillment');
const legacyProofFulfillment = await transitionOrderFulfillment(chatId, legacyOrderId, 'out_for_delivery', actor, {
  idempotencyKey: 'fux42-legacy-proof-preserve',
  proof: legacyProof,
});
assert.deepEqual(legacyProofFulfillment.proof, legacyProof,
  'the matching legacy proof may be carried forward without replacement');

// Exercise the separate courier-assignment lifecycle against a persisted proof.
// The generic fulfillment test above cannot catch an overwrite through this API.
const assignmentProofSync = await saveQueuedOrders(chatId, [{
  id: 'local-fux42-assignment-proof',
  items: [{ item_id: 'product-1', name: 'Test item', qty: 1, price: 500 }],
  fulfillment_type: 'delivery',
  delivery_address: 'Jimma',
}]);
assert.equal(assignmentProofSync[0].status, 'synced');
const assignmentProofOrderId = assignmentProofSync[0].order_id;
const db = getDatabaseForTests();

// Legacy rows may predate canonical item_type and carry only type='service'.
// Their order history must still lock identity against conversion to a product.
const legacyServiceOrder = await saveQueuedOrders(chatId, [{
  id: 'local-fux42-legacy-service-history',
  items: [{ item_id: 'service-type-alias', name: 'Legacy type service', qty: 1, price: 700 }],
}]);
assert.equal(legacyServiceOrder[0].status, 'synced');
const legacyServiceRow = db.prepare('SELECT product_json FROM catalog_products WHERE chat_id = ? AND product_id = ?')
  .get(chatId, 'service-type-alias');
const legacyServicePayload = JSON.parse(legacyServiceRow.product_json);
delete legacyServicePayload.item_type;
legacyServicePayload.type = 'service';
db.prepare('UPDATE catalog_products SET product_json = ? WHERE chat_id = ? AND product_id = ?')
  .run(JSON.stringify(legacyServicePayload), chatId, 'service-type-alias');
await assert.rejects(
  appendInventoryMovement(chatId, { productId: 'service-type-alias', quantity: 1, movementType: 'PURCHASE', eventId: 'fux42-legacy-service-movement' }),
  error => error?.code === 'SERVICE_HAS_NO_INVENTORY' && error?.statusCode === 422,
  'legacy type=service records must remain excluded from physical inventory movements',
);
const catalogBeforeTypeChange = (await (await import('../backend/lib/store-sqlite.js')).getCatalog(chatId)).products;
await assert.rejects(
  saveCatalog(chatId, catalogBeforeTypeChange.map(item => item.id === 'service-type-alias'
    ? { ...item, item_type: 'product', type: 'product' }
    : item)),
  error => error?.code === 'CATALOG_ITEM_TYPE_LOCKED' && error?.statusCode === 409,
  'legacy type=service identity must remain locked when existing order history is present',
);
const assignmentProof = { type: 'photo', reference: 'assignment-proof-original' };
const assignmentProofFulfillmentId = 'fux42-assignment-proof-fulfillment';
const assignmentProofAssignmentId = 'fux42-assignment-proof-assignment';
const assignmentCourier = await getOrCreateUserByTelegram('fux42-assignment-courier', 'FUX-42 Assignment Courier');
const assignmentMembershipId = 'fux42-assignment-courier-membership';
const assignmentNow = new Date().toISOString();
db.prepare("INSERT INTO memberships (id,user_id,chat_id,role,status,created_at) VALUES (?,?,?,'staff','active',?)")
  .run(assignmentMembershipId, String(assignmentCourier.id), chatId, assignmentNow);
db.prepare(`INSERT INTO membership_roles
  (id,membership_id,role_id,status,scope_type,scope_id,source,created_at)
  VALUES (?,?,?,'active','ORGANIZATION',?,'FUX_42_PROOF_IMMUTABILITY',?)`)
  .run('fux42-assignment-courier-role', assignmentMembershipId, 'logistics_courier',
    String(tenant.organizationId), assignmentNow);
db.prepare(`INSERT INTO fulfillments
  (id,server_order_id,organization_id,location_id,fulfillment_type,status,destination_json,proof_json,
   created_by_user_id,updated_by_user_id,created_at,updated_at,version)
  VALUES (?,?,?,NULL,'delivery','out_for_delivery',?,?,?, ?,?,?,1)`)
  .run(assignmentProofFulfillmentId, assignmentProofOrderId, String(tenant.organizationId),
    JSON.stringify('Jimma'), JSON.stringify(assignmentProof), String(assignmentCourier.id), String(assignmentCourier.id), assignmentNow, assignmentNow);
db.prepare(`INSERT INTO delivery_assignments
  (id,fulfillment_id,organization_id,location_id,courier_user_id,status,assignment_key,
   assigned_by_user_id,assigned_at,updated_at,version,last_command_key)
  VALUES (?,?,?,NULL,?,'OUT_FOR_DELIVERY',?,?,?, ?,1,NULL)`)
  .run(assignmentProofAssignmentId, assignmentProofFulfillmentId, String(tenant.organizationId),
    String(assignmentCourier.id), 'fux42-assignment-proof-key', String(assignmentCourier.id), assignmentNow, assignmentNow);
const assignmentCourierActor = {
  userId: String(assignmentCourier.id),
  role: 'logistics_courier',
  roles: ['logistics_courier'],
  chatId,
};
await assert.rejects(
  transitionDeliveryAssignment(chatId, assignmentProofOrderId, 'DELIVERED', assignmentCourierActor, {
    idempotencyKey: 'fux42-assignment-proof-overwrite',
    proof: { type: 'photo', reference: 'assignment-proof-tampered' },
  }),
  error => error?.code === 'DELIVERY_PROOF_IMMUTABLE' && error?.statusCode === 409,
  'the courier assignment lifecycle must reject replacement of captured delivery proof',
);
const assignmentProofAfterRejection = db.prepare('SELECT status, proof_json FROM fulfillments WHERE id = ?')
  .get(assignmentProofFulfillmentId);
assert.equal(assignmentProofAfterRejection.status, 'out_for_delivery',
  'rejected assignment proof replacement must not advance fulfillment status');
assert.deepEqual(JSON.parse(assignmentProofAfterRejection.proof_json), assignmentProof,
  'rejected assignment proof replacement must preserve persisted evidence');
assert.equal(db.prepare('SELECT status FROM delivery_assignments WHERE id = ?')
  .get(assignmentProofAssignmentId).status, 'OUT_FOR_DELIVERY',
  'rejected assignment proof replacement must not advance courier assignment status');

await assert.rejects(
  transitionOrderFulfillment(chatId, orderId, 'pending', actor, { idempotencyKey: 'fux42-invalid' }),
  (error) => error?.code === 'INVALID_FULFILLMENT_TRANSITION' && error?.statusCode === 409,
);

await assert.rejects(
  transitionOrderFulfillment(chatId, orderId, 'delivered', { ...actor, locationId: 'foreign-location' }, { idempotencyKey: 'fux42-foreign-location' }),
  (error) => error?.code === 'LOCATION_SCOPE_DENIED' && error?.statusCode === 400,
);

const contract = coreFulfillmentContract();
assert.equal(contract.entity, 'fulfillments');
assert.equal(contract.order_authority, 'orders');
assert.equal(contract.transition_authority, 'server');
assert.equal(contract.marketplace_fulfillment_reuse, false);
assert.equal(contract.payment_authority, 'unchanged; delivery does not mutate payment state or payment ledger');
assert.match(contract.delivery_transitions, /pending -> out_for_delivery -> delivered/);

console.log('FUX-42 Core Fulfillment Authority Regression: PASS');
console.log('Canonical Order -> Core Fulfillment: PASS');
console.log('Server transition authority: PASS');
console.log('Idempotent replay: PASS');
console.log('Invalid transition rejection: PASS');
console.log('Organization/location scope: PASS');
console.log('Terminal fulfillment inventory consequence: PASS');
console.log('Marketplace fulfillment remains separate: PASS');
