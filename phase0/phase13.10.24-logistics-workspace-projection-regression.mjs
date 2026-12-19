import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildLogisticsOperationalWorkspaceProjection,
  logisticsOperationalWorkspaceProjectionContract,
} from '../app/src/verticals/logistics/workspace-projection.js';

const assignment = {
  id: 'assignment-1',
  server_order_id: 'server-order-1',
  courier_user_id: 'courier-1',
  status: 'OUT_FOR_DELIVERY',
  tracking_reference: 'TRACK-1',
};
const assignmentOnly = buildLogisticsOperationalWorkspaceProjection({ orders: [], assignments: [assignment] });
assert.equal(assignmentOnly.dispatch.length, 1);
assert.equal(assignmentOnly.tracking.length, 1);
assert.equal(assignmentOnly.dispatch[0].server_order_id, 'server-order-1');
assert.equal(assignmentOnly.dispatch[0].unresolved_order, true);
assert.equal(assignmentOnly.dispatch[0].fulfillment_status, null);
assert.equal(assignmentOnly.dispatch[0].assignment_status, 'OUT_FOR_DELIVERY');
assert.equal(assignmentOnly.workload.by_courier['courier-1'], 1);

const matched = buildLogisticsOperationalWorkspaceProjection({
  orders: [{ id: 'local-1', server_order_id: 'server-order-1', fulfillment_type: 'delivery', fulfillment_status: 'out_for_delivery' }],
  assignments: [assignment],
});
assert.equal(matched.dispatch.length, 1, 'matched assignment must not be duplicated');
assert.equal(matched.dispatch[0].unresolved_order, false);

const batchProjection = buildLogisticsOperationalWorkspaceProjection({
  orders: [
    { id: 'local-batched-order', server_order_id: 'server-batched-order', fulfillment_type: 'delivery', fulfillment_status: 'pending', items: [
      { order_line_id: 'line-1', item_id: 'product-1', catalog_item_type: 'product', qty: '5.25', quantity_precision: 2, unit: 'kg' },
      { order_line_id: 'line-2', item_id: 'product-2', catalog_item_type: 'product', qty: '1', quantity_precision: 0, unit: 'each' },
    ] },
    { id: 'local-parent-order', server_order_id: 'server-parent-order', fulfillment_type: 'delivery', fulfillment_status: 'out_for_delivery' },
  ],
  assignments: [
    { id: 'parent-assignment', server_order_id: 'server-parent-order', courier_user_id: 'courier-parent', status: 'OUT_FOR_DELIVERY' },
    { id: 'batch-assignment', server_order_id: 'server-batched-order', batch_id: 'batch-delivered', courier_user_id: 'courier-batch', status: 'DELIVERED' },
  ],
  batches: [
    {
      id: 'batch-delivered', serverOrderId: 'server-batched-order', fulfillmentId: 'fulfillment-batched', organizationId: 'org-1', status: 'OPEN',
      fulfillmentType: 'delivery', executionStatus: 'DELIVERED', locationId: 'loc-1',
      lines: [{ id: 'batch-line-1', orderLineId: 'line-1', catalogItemId: 'product-1', itemName: 'Accepted Product', allocatedQuantity: '2.25', orderedQuantity: '5.25', orderedUnit: 'kg', quantityPrecision: 2, unitCode: 'kg', inventoryMovements: [{ eventId: 'fulfillment-batch-sale:batch-delivered:batch-line-1', organizationId: 'org-1', productId: 'product-1', locationId: 'loc-1', quantity: -2.25, movementType: 'SALE', referenceType: 'fulfillment_batch', referenceId: 'batch-delivered', metadata: { orderId: 'server-batched-order', fulfillmentId: 'fulfillment-batched', batchId: 'batch-delivered', batchLineId: 'batch-line-1', orderLineId: 'line-1', logisticsAssignmentId: 'batch-assignment', logisticsCommandKey: 'cmd-batch-delivered', allocatedQuantity: '2.25', quantityPrecision: 2, unitCode: 'kg' } }] }],
      logisticsAssignment: { assignmentId: 'batch-assignment', courierUserId: 'courier-batch', status: 'DELIVERED', version: 3, proof: { type: 'photo', reference: 'proof://batch-delivered' } },
      order: { id: 'local-batched-order', customerName: 'Buyer' },
    },
    {
      id: 'batch-unassigned', serverOrderId: 'server-batched-order', organizationId: 'org-1', status: 'OPEN',
      fulfillmentType: 'delivery', executionStatus: 'UNASSIGNED', locationId: 'loc-1',
      lines: [{ id: 'batch-line-2', orderLineId: 'line-2', catalogItemId: 'product-2', itemName: 'Included Item', allocatedQuantity: '1', orderedQuantity: '1', orderedUnit: 'each', quantityPrecision: 0, unitCode: 'each', inventoryMovements: [] }],
      logisticsAssignment: null, order: { id: 'local-batched-order', customerName: 'Buyer' },
    },
    {
      id: 'batch-unresolved', serverOrderId: 'server-unresolved-order', organizationId: 'org-1', status: 'OPEN',
      fulfillmentType: 'delivery', executionStatus: 'FAILED', locationId: 'loc-1',
      lines: [{ id: 'batch-line-3', orderLineId: 'line-3', catalogItemId: 'product-3', itemName: null, allocatedQuantity: '1', orderedQuantity: '1', orderedUnit: 'each', quantityPrecision: 0, unitCode: 'each', inventoryMovements: [] }],
      logisticsAssignment: { assignmentId: 'batch-failed-assignment', courierUserId: 'courier-old', status: 'FAILED', version: 2 },
      syncStatus: 'failed', syncError: 'stale assignment version',
      order: { id: null, customerName: null },
    },
  ],
});
assert.equal(batchProjection.contract_version, '1.2');
assert.equal(batchProjection.batch_records.length, 3, 'multiple batches for one Order remain distinct work items');
assert.deepEqual(
  batchProjection.batch_records.filter(record => record.server_order_id === 'server-batched-order').map(record => record.batch_id).sort(),
  ['batch-delivered', 'batch-unassigned'],
);
assert.equal(batchProjection.batch_records.find(record => record.batch_id === 'batch-delivered').batch_status, 'OPEN',
  'a delivered batch does not rewrite its canonical allocation status');
assert.equal(batchProjection.batch_records.find(record => record.batch_id === 'batch-delivered').execution_status, 'DELIVERED');
assert.equal(batchProjection.batch_records.find(record => record.batch_id === 'batch-delivered').proof_reference.reference, 'proof://batch-delivered');
assert.equal(batchProjection.batch_records.find(record => record.batch_id === 'batch-delivered').physical_progress.lines[0].state, 'DELIVERED_VERIFIED');
assert.equal(batchProjection.batch_progress.order_lines.find(line => line.orderLineId === 'line-1').status, 'PARTIALLY_DELIVERED');
assert.equal(batchProjection.batch_progress.summary.overallOrderCompletionClaim, false);
assert.equal(batchProjection.batch_records.find(record => record.batch_id === 'batch-unresolved').unresolved_order, true);
assert.equal(batchProjection.batch_records.find(record => record.batch_id === 'batch-unresolved').exception, 'FAILED');
assert.equal(batchProjection.batch_counts.unassigned, 1);
assert.equal(batchProjection.batch_counts.delivered, 1);
assert.equal(batchProjection.batch_counts.failed, 1);
assert.equal(batchProjection.batch_counts.failed_commands, 1);
assert.equal(batchProjection.exceptions.some(record => record.batch_id === 'batch-unresolved'), true);
assert.equal(batchProjection.proof.some(record => record.batch_id === 'batch-delivered'), true);
assert.equal(batchProjection.dispatch.some(record => record.record_type === 'order_fulfillment'
  && record.server_order_id === 'server-batched-order'), false,
  'batch-managed Orders must not also show a misleading parent delivery card');
assert.equal(batchProjection.dispatch.some(record => record.batch_id === 'batch-unassigned'), true,
  'unassigned batch work must remain visible to dispatchers');
assert.equal(batchProjection.dispatch.some(record => record.server_order_id === 'server-parent-order'), true,
  'parent-only delivery Orders must preserve existing workspace behavior');

for (const status of ['CANCELLED', 'REASSIGNED']) {
  const result = buildLogisticsOperationalWorkspaceProjection({
    orders: [], assignments: [{ ...assignment, id: status, status }],
  });
  assert.equal(result.exceptions.length, 0, status + ' is not a delivery exception');
  assert.equal(result.dispatch.length, 0);
}
const failed = buildLogisticsOperationalWorkspaceProjection({
  orders: [], assignments: [{ ...assignment, id: 'failed', status: 'FAILED' }],
});
assert.equal(failed.exceptions.length, 1);
assert.equal(failed.exceptions[0].exception, 'FAILED');

const contract = logisticsOperationalWorkspaceProjectionContract();
assert.equal(contract.preserves_unmatched_assignments, true);
assert.equal(contract.duplicate_assignment_authority, false);
assert.equal(contract.supports_multiple_batches_per_order, true);
assert.equal(contract.parent_completion_not_inferred, true);
assert.equal(contract.batch_progress_read_only, true);
assert.equal(contract.inventory_authority, 'existing Inventory ledger');
assert.equal(contract.order_completion_authority, 'none');
assert.equal(contract.version, '1.2');

const ui = fs.readFileSync(new URL('../app/src/logistics/ui.js', import.meta.url), 'utf8');
assert.ok(ui.indexOf('const visibleAssignments =') < ui.indexOf('const workspace = buildLogisticsOperationalWorkspaceProjection('),
  'visible assignments must be declared before workspace projection');
assert.match(ui, /data-assignment-only="1"/, 'assignment-only records must render actionable Logistics cards');
assert.doesNotMatch(ui, /if \(pending\.length === 0 && done\.length === 0\)[\s\S]{0,120}return;/,
  'assignment workspace must not be hidden by the legacy order-only empty state');

const fulfillment = fs.readFileSync(new URL('../app/src/logistics/fulfillment.js', import.meta.url), 'utf8');
assert.match(fulfillment, /deliveryAssignmentRefreshSequence/);
assert.match(fulfillment, /String\(config\.chatId\) !== tenantId/);
assert.match(fulfillment, /String\(config\.sessionToken\) !== sessionToken/);

const serviceBookings = fs.readFileSync(new URL('../app/src/logistics/service-bookings.js', import.meta.url), 'utf8');
assert.match(serviceBookings, /workspace\.dataset\.refreshSequence/);
assert.match(serviceBookings, /String\(config\.chatId\) !== tenantId/);
assert.match(serviceBookings, /String\(config\.sessionToken\) !== sessionToken/);
assert.match(serviceBookings, /mountedServiceBookingsWorkspace/,
  'Service Booking refresh must not be coupled to every Logistics list render');
const applyLogistics = ui.slice(ui.indexOf('export function applyLogisticsUI'), ui.indexOf('export function renderOrderFulfillmentPicker'));
assert.doesNotMatch(applyLogistics, /refreshDeliveryAssignments\(/,
  'general app renders must not trigger assignment network requests');
assert.match(ui, /assignmentRefreshTenant/,
  'opening Logistics must trigger a tenant-scoped initial assignment refresh');
assert.match(ui, /renderFulfillmentBatchCard/);
const workspaceProjection = fs.readFileSync(new URL('../app/src/verticals/logistics/workspace-projection.js', import.meta.url), 'utf8');
assert.match(workspaceProjection, /buildFulfillmentBatchProgressProjection/,
  'the existing workspace projection must consume the canonical read-only batch progress projection');
assert.match(ui, /data-fulfillment-batch-progress="1"/,
  'physical component progress must be visible in the operator workspace');
assert.match(ui, /does not declare overall Order completion/,
  'physical progress must not claim overall Order completion');
assert.match(ui, /UNKNOWN_OR_INCONSISTENT/,
  'missing or inconsistent Inventory evidence must remain visible as unknown');
assert.match(ui, /data-batch-id/);
assert.match(ui, /workspace\.batch_records/);
assert.match(ui, /delivery-sync-dismiss-btn/);
assert.match(ui, /refreshLogisticsWorkspaceData/);

assert.match(fulfillment, /export async function refreshFulfillmentBatches/);
assert.match(fulfillment, /delivery\.assignment\.assign/);
assert.match(fulfillment, /delivery\.assignment\.transition/);
assert.match(fulfillment, /enqueueCommand/);
assert.match(fulfillment, /expectedVersion/);
assert.match(fulfillment, /getDeliveryAssignmentCommandState/);
assert.match(fulfillment, /STORAGE_KEYS\.fulfillmentBatches/);
assert.match(fulfillment, /reconcileQueuedDeliveryAssignments/);
assert.match(fulfillment, /not yet accepted by the server/);

const outbox = fs.readFileSync(new URL('../app/src/sync/outbox.js', import.meta.url), 'utf8');
assert.match(outbox, /error\.status === 408/);
assert.match(outbox, /error\.status === 429/);
assert.match(outbox, /dismissFailedCommand/);
assert.match(outbox, /e\.status !== 'dismissed'/);

const store = fs.readFileSync(new URL('../backend/lib/store-sqlite.js', import.meta.url), 'utf8');
assert.match(store, /export async function listFulfillmentBatches/);
assert.match(store, /latest_da\.courier_user_id = \?/);
assert.match(store, /assignmentsByBatchId/);
assert.match(store, /getLogisticsCourierScope/);

const server = fs.readFileSync(new URL('../backend/server.js', import.meta.url), 'utf8');
assert.match(server, /handleTenantFulfillmentBatchesList/);
assert.match(server, /fulfillment-batches\$/);

const state = fs.readFileSync(new URL('../app/src/state.js', import.meta.url), 'utf8');
assert.match(state, /export let fulfillmentBatches/);
assert.match(state, /setFulfillmentBatches/);
const tenant = fs.readFileSync(new URL('../app/src/auth/tenant.js', import.meta.url), 'utf8');
assert.match(tenant, /\['fulfillmentBatches', \(\) => fulfillmentBatches, setFulfillmentBatches/);

console.log('Phase 13.10.24 Logistics workspace projection regression: PASS');
