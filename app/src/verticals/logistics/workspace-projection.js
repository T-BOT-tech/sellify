// Phase 13.10.24 / C2.4 — Assignment-aware Logistics Operational Workspace Projection.
//
// Read-only projection over existing Order, Fulfillment Batch and Delivery
// Assignment state. It introduces no authorization, persistence, mutation,
// tracking, proof, routing, allocation or assignment authority.

import { buildFulfillmentBatchProgressProjection } from './fulfillment-batch-progress.js';

const ACTIVE_ASSIGNMENT = new Set(['ASSIGNED', 'ACCEPTED', 'OUT_FOR_DELIVERY']);
const TERMINAL_FULFILLMENT = new Set(['delivered', 'picked_up', 'cancelled', 'failed']);
const BATCH_UNASSIGNED_ASSIGNMENTS = new Set(['CANCELLED', 'REASSIGNED']);
function list(value) { return Array.isArray(value) ? value : []; }
function id(value) { return value == null ? null : String(value); }
function trackingReference(order) { return order?.tracking_reference ?? order?.trackingReference ?? null; }
function shipmentId(order) { return order?.shipment_id ?? order?.shipmentId ?? null; }

function assignmentFor(order, assignments) {
  const serverId = id(order?.server_order_id);
  const localId = id(order?.id);
  return list(assignments).find(a =>
    a?.batch_id == null &&
    ((serverId && id(a?.server_order_id) === serverId) ||
      (localId && id(a?.order_id) === localId))
  ) || null;
}

function recordFromOrder(order, assignment) {
  const status = String(order.fulfillment_status ?? '').toLowerCase() || null;
  const assignmentStatus = assignment?.status ? String(assignment.status).toUpperCase() : null;
  return Object.freeze({
    record_type: 'order_fulfillment',
    order_id: id(order.id),
    server_order_id: id(order.server_order_id),
    unresolved_order: false,
    fulfillment_type: order.fulfillment_type ?? assignment?.fulfillment_type ?? null,
    fulfillment_status: status,
    shipment_id: shipmentId(order),
    tracking_reference: trackingReference(order),
    assignment_id: id(assignment?.id),
    courier_user_id: id(assignment?.courier_user_id),
    assignment_status: assignmentStatus,
    proof_reference: assignment?.proof ?? order?.fulfillment_proof?.ref ?? null,
    exception: assignmentStatus === 'FAILED' || status === 'failed' ? 'FAILED' : null,
  });
}

function recordFromAssignment(assignment) {
  const assignmentStatus = String(assignment?.status || '').toUpperCase() || null;
  return Object.freeze({
    record_type: 'order_fulfillment',
    order_id: id(assignment?.order_id),
    server_order_id: id(assignment?.server_order_id),
    unresolved_order: true,
    fulfillment_type: assignment?.fulfillment_type ?? 'delivery',
    fulfillment_status: String(assignment?.fulfillment_status || '').toLowerCase() || null,
    shipment_id: id(assignment?.shipment_id),
    tracking_reference: assignment?.tracking_reference ?? null,
    assignment_id: id(assignment?.id),
    courier_user_id: id(assignment?.courier_user_id),
    assignment_status: assignmentStatus,
    proof_reference: assignment?.proof ?? assignment?.proof_reference ?? null,
    exception: assignmentStatus === 'FAILED' ? 'FAILED' : null,
  });
}

function recordFromBatch(batch, orderList) {
  const assignment = batch?.logisticsAssignment || null;
  const assignmentStatus = String(assignment?.status || '').toUpperCase() || null;
  const executionStatus = String(batch?.executionStatus || (
    !assignmentStatus || BATCH_UNASSIGNED_ASSIGNMENTS.has(assignmentStatus) ? 'UNASSIGNED' : assignmentStatus
  )).toUpperCase();
  const serverOrderId = id(batch?.serverOrderId);
  const matchedOrder = list(orderList).find(order => id(order?.server_order_id) === serverOrderId) || null;
  const syncStatus = String(batch?.syncStatus || 'confirmed').toLowerCase();
  return Object.freeze({
    record_type: 'fulfillment_batch',
    batch_id: id(batch?.id),
    order_id: id(batch?.order?.id ?? matchedOrder?.id),
    server_order_id: serverOrderId,
    unresolved_order: !(batch?.order?.id || matchedOrder),
    fulfillment_type: batch?.fulfillmentType ?? 'delivery',
    fulfillment_status: String(batch?.fulfillmentStatus || '').toLowerCase() || null,
    batch_status: String(batch?.status || '').toUpperCase() || null,
    execution_status: executionStatus,
    assignment_id: id(assignment?.assignmentId),
    assignment_version: assignment?.version == null ? null : Number(assignment.version),
    courier_user_id: id(assignment?.courierUserId),
    assignment_status: assignmentStatus,
    location_id: id(batch?.locationId),
    scheduled_at: batch?.scheduledAt ?? batch?.order?.scheduledTime ?? null,
    destination: batch?.destination ?? null,
    tracking_reference: batch?.trackingReference ?? null,
    lines: Object.freeze(list(batch?.lines).map(line => Object.freeze({ ...line }))),
    physical_progress: batch?.physicalProgress || null,
    proof_reference: assignment?.proof ?? null,
    sync_status: syncStatus,
    sync_target: batch?.syncTarget ?? null,
    sync_error: batch?.syncError ?? null,
    exception: executionStatus === 'FAILED' || syncStatus === 'failed' ? 'FAILED' : null,
    batch,
  });
}

export function buildLogisticsOperationalWorkspaceProjection({ orders = [], assignments = [], batches = [], progressOrders = orders } = {}) {
  const orderList = list(orders).filter(order => order && typeof order === 'object');
  const assignmentList = list(assignments).filter(assignment => assignment && typeof assignment === 'object' && assignment.batch_id == null);
  const batchList = list(batches).filter(batch =>
    batch && typeof batch === 'object' &&
    String(batch.fulfillmentType || '').toLowerCase() === 'delivery' &&
    String(batch.status || '').toUpperCase() !== 'CANCELLED'
  );
  const batchProgress = buildFulfillmentBatchProgressProjection({
    orders: list(progressOrders).filter(order => order && typeof order === 'object'),
    batches: list(batches).filter(batch => batch && typeof batch === 'object'),
  });
  const physicalProgressByBatchId = new Map(batchProgress.batches.map(batch => [String(batch.id), batch]));
  const enrichedBatchList = batchList.map(batch => ({
    ...batch,
    physicalProgress: physicalProgressByBatchId.get(String(batch.id)) || null,
  }));
  const batchRecords = enrichedBatchList.map(batch => recordFromBatch(batch, orderList));
  const batchManagedOrderIds = new Set(batchRecords.map(record => record.server_order_id).filter(Boolean));
  const parentOrders = orderList.filter(order => !batchManagedOrderIds.has(id(order.server_order_id)));
  const matchedIds = new Set();
  const parentRecords = parentOrders.map(order => {
    const assignment = assignmentFor(order, assignmentList);
    if (assignment?.id != null) matchedIds.add(String(assignment.id));
    return recordFromOrder(order, assignment);
  });

  // Keep canonical parent assignment evidence visible if its Order projection
  // is absent. Batch assignments are represented only by their batch record.
  for (const assignment of assignmentList) {
    if (assignment.id != null && matchedIds.has(String(assignment.id))) continue;
    const hasOrder = parentOrders.some(order =>
      (order.server_order_id != null && id(order.server_order_id) === id(assignment.server_order_id)) ||
      (order.id != null && id(order.id) === id(assignment.order_id))
    );
    if (!hasOrder) parentRecords.push(recordFromAssignment(assignment));
  }

  const records = [...parentRecords, ...batchRecords];
  const active = records.filter(record => {
    if (record.record_type === 'fulfillment_batch') {
      return record.execution_status === 'UNASSIGNED' || ACTIVE_ASSIGNMENT.has(record.assignment_status);
    }
    return ACTIVE_ASSIGNMENT.has(record.assignment_status) ||
      (record.fulfillment_status && !TERMINAL_FULFILLMENT.has(record.fulfillment_status));
  });
  const exceptions = records.filter(record => record.exception);
  const proof = records.filter(record => record.proof_reference);
  const tracking = records.filter(record =>
    record.record_type === 'fulfillment_batch' ||
    record.shipment_id || record.tracking_reference || record.fulfillment_status || record.assignment_status
  );
  const workloadByCourier = Object.freeze(Object.fromEntries(Object.entries(active.reduce((counts, record) => {
    const key = record.courier_user_id || 'unassigned';
    counts[key] = (counts[key] || 0) + 1;
    return counts;
  }, {}))));
  const batchCounts = Object.freeze({
    total: batchRecords.length,
    unassigned: batchRecords.filter(record => record.execution_status === 'UNASSIGNED').length,
    assigned: batchRecords.filter(record => record.execution_status === 'ASSIGNED').length,
    accepted: batchRecords.filter(record => record.execution_status === 'ACCEPTED').length,
    out_for_delivery: batchRecords.filter(record => record.execution_status === 'OUT_FOR_DELIVERY').length,
    delivered: batchRecords.filter(record => record.execution_status === 'DELIVERED').length,
    failed: batchRecords.filter(record => record.execution_status === 'FAILED').length,
    queued: batchRecords.filter(record => ['queued', 'reconciling'].includes(record.sync_status)).length,
    failed_commands: batchRecords.filter(record => record.sync_status === 'failed').length,
  });

  return Object.freeze({
    contract_version: '1.2',
    dispatch: Object.freeze(active),
    tracking: Object.freeze(tracking),
    proof: Object.freeze(proof),
    exceptions: Object.freeze(exceptions),
    batch_records: Object.freeze(batchRecords),
    batch_progress: batchProgress,
    batch_counts: batchCounts,
    workload: Object.freeze({
      active_count: active.length,
      assigned_count: active.filter(r => r.assignment_status === 'ASSIGNED').length,
      accepted_count: active.filter(r => r.assignment_status === 'ACCEPTED').length,
      out_for_delivery_count: active.filter(r => r.assignment_status === 'OUT_FOR_DELIVERY').length,
      unassigned_batch_count: batchCounts.unassigned,
      delivered_batch_count: batchCounts.delivered,
      failed_batch_count: batchCounts.failed,
      queued_batch_command_count: batchCounts.queued,
      by_courier: workloadByCourier,
    }),
    authority: 'existing_core_order_fulfillment_batch_and_logistics_assignment_projection',
    authorization: 'backend/lib/authorization.js',
    persistence: 'none',
    mutation_authority: 'none',
    tracking_authority: 'existing_shipment_tracking_and_domain_state',
    proof_authority: 'existing_logistics_proof_contract',
    batch_allocation_authority: 'backend/lib/store-sqlite.js fulfillment_batches',
    assignment_authority: 'app/src/logistics/fulfillment.js',
  });
}

export function logisticsOperationalWorkspaceProjectionContract() {
  return Object.freeze({
    version: '1.2',
    input: 'existing Core Order + Fulfillment Batch + Delivery Assignment projections',
    views: Object.freeze(['dispatch', 'tracking', 'proof', 'exceptions', 'workload']),
    authority: 'existing_core_order_fulfillment_batch_and_logistics_assignment_projection',
    authorization: 'backend/lib/authorization.js',
    persistence: 'none',
    mutation_authority: 'none',
    duplicate_tracking_store: false,
    duplicate_proof_store: false,
    duplicate_assignment_authority: false,
    supports_multiple_batches_per_order: true,
    parent_completion_not_inferred: true,
    physical_progress_projection: 'app/src/verticals/logistics/fulfillment-batch-progress.js',
    batch_progress_read_only: true,
    inventory_authority: 'existing Inventory ledger',
    order_completion_authority: 'none',
    preserves_unmatched_assignments: true,
  });
}
