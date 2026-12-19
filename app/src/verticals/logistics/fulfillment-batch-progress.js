// C2.4 — Read-only physical Fulfillment batch progress projection.
// Uses accepted Order-line snapshots, Fulfillment batch allocations, Logistics
// assignment states, and canonical Inventory movement evidence. It owns no
// persistence, authorization, mutation, or lifecycle.

const ACTIVE = new Set(['ASSIGNED', 'ACCEPTED', 'OUT_FOR_DELIVERY']);
const EXCEPTION = new Set(['FAILED', 'CANCELLED', 'REASSIGNED']);
function text(value) { return String(value ?? '').trim(); }
function precisionOf(value) {
  const n = Number(value ?? 0);
  return Number.isInteger(n) && n >= 0 && n <= 6 ? n : null;
}
function decimalUnits(value, precision) {
  const raw = text(value);
  if (!raw || !/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(raw) || precision === null) return null;
  const [whole, fraction = ''] = raw.split('.');
  if (fraction.length > precision) return null;
  const units = Number(whole) * (10 ** precision)
    + Number((fraction + '0'.repeat(precision)).slice(0, precision) || 0);
  return Number.isSafeInteger(units) ? units : null;
}
function physicalOrderLines(order) {
  return (Array.isArray(order?.items) ? order.items : []).filter(line =>
    text(line?.order_line_id) && text(line?.catalog_item_type).toLowerCase() === 'product'
    && text(line?.price_treatment ?? line?.priceTreatment ?? 'CHARGEABLE').toUpperCase() !== 'DISPLAY_ONLY'
  );
}
function groupKey(orderId, lineId) { return `${text(orderId)}::${text(lineId)}`; }
function movementMatches(batch, line, movement) {
  if (!movement || !line) return false;
  const precision = precisionOf(line.quantityPrecision);
  const units = decimalUnits(line.allocatedQuantity, precision);
  const metadata = movement.metadata && typeof movement.metadata === 'object' ? movement.metadata : {};
  const expectedEventId = `fulfillment-batch-sale:${batch.id}:${line.id}`;
  const allocatedQuantity = text(metadata.allocatedQuantity);
  const movementUnits = decimalUnits(allocatedQuantity, precision);
  const numericQuantity = Number(movement.quantity);
  const expectedSignedQuantity = precision === null ? '' : (-Number(allocatedQuantity)).toFixed(precision);
  return movement.eventId === expectedEventId
    && String(movement.organizationId) === String(batch.organizationId)
    && String(movement.productId) === String(line.catalogItemId)
    && String(movement.locationId) === String(batch.locationId)
    && String(movement.movementType).toUpperCase() === 'SALE'
    && String(movement.referenceType || '') === 'fulfillment_batch'
    && String(movement.referenceId || '') === String(batch.id)
    && Number.isFinite(numericQuantity) && numericQuantity < 0
    && numericQuantity.toFixed(precision) === expectedSignedQuantity
    && precisionOf(metadata.quantityPrecision) === precision
    && movementUnits === units
    && String(metadata.orderId || '') === String(batch.serverOrderId)
    && String(metadata.fulfillmentId || '') === String(batch.fulfillmentId)
    && String(metadata.batchId || '') === String(batch.id)
    && String(metadata.batchLineId || '') === String(line.id)
    && String(metadata.orderLineId || '') === String(line.orderLineId)
    && String(metadata.logisticsAssignmentId || '') === String(batch.logisticsAssignment?.assignmentId || '')
    && Boolean(String(metadata.logisticsCommandKey || ''))
    && String(metadata.unitCode || '').toLowerCase() === String(line.unitCode || '').toLowerCase();
}
function batchLineState(batch, line) {
  if (text(batch.status).toUpperCase() === 'CANCELLED') return 'CANCELLED';
  const status = text(batch.logisticsAssignment?.status).toUpperCase();
  const movements = Array.isArray(line.inventoryMovements) ? line.inventoryMovements : [];
  const expectedEventId = `fulfillment-batch-sale:${batch.id}:${line.id}`;
  const matching = movements.filter(movement => movementMatches(batch, line, movement));
  const expectedCount = movements.filter(movement => movement?.eventId === expectedEventId).length;
  if (status === 'DELIVERED') {
    return matching.length === 1 && expectedCount === 1 ? 'DELIVERED_VERIFIED' : 'UNKNOWN_OR_INCONSISTENT';
  }
  if (movements.length > 0 || expectedCount > 0) return 'UNKNOWN_OR_INCONSISTENT';
  if (EXCEPTION.has(status)) return 'EXCEPTION';
  if (ACTIVE.has(status)) return status;
  return 'ALLOCATED';
}
function normalizeBatchLine(batch, line) {
  return {
    batchId: text(batch.id), batchLineId: text(line.id), batchStatus: text(batch.status).toUpperCase(),
    orderLineId: text(line.orderLineId), catalogItemId: text(line.catalogItemId),
    unitCode: text(line.unitCode), allocatedQuantity: text(line.allocatedQuantity),
    quantityPrecision: precisionOf(line.quantityPrecision),
    state: batchLineState(batch, line),
  };
}

export function buildFulfillmentBatchProgressProjection({ orders = [], batches = [] } = {}) {
  const orderList = Array.isArray(orders) ? orders : [];
  const batchList = Array.isArray(batches) ? batches : [];
  const groups = new Map();
  let inconsistentCount = 0;

  // Seed every accepted physical Product line, including lines with no batch.
  for (const order of orderList) {
    const orderId = text(order?.server_order_id);
    if (!orderId) continue;
    for (const line of physicalOrderLines(order)) {
      const lineId = text(line.order_line_id);
      const precision = precisionOf(line.quantity_precision ?? line.quantityPrecision);
      const acceptedUnits = decimalUnits(line.qty ?? line.quantity, precision);
      const key = groupKey(orderId, lineId);
      groups.set(key, {
        orderId, orderLineId: lineId,
        catalogItemId: text(line.product_id ?? line.item_id ?? line.itemId),
        unitCode: text(line.unit),
        precision, acceptedUnits, allocatedUnits: 0, deliveredUnits: 0,
        states: [], inconsistent: precision === null || acceptedUnits === null,
      });
    }
  }

  // When a courier receives only assigned batch work, the server still
  // supplies the immutable accepted quantity/unit snapshot for each allocated
  // line. Use it to verify that batch without exposing unrelated Order lines.
  for (const batch of batchList) {
    if (text(batch?.status).toUpperCase() === 'CANCELLED') continue;
    for (const line of Array.isArray(batch?.lines) ? batch.lines : []) {
      const orderId = text(batch?.serverOrderId);
      const lineId = text(line?.orderLineId);
      const key = groupKey(orderId, lineId);
      if (!orderId || !lineId || groups.has(key)) continue;
      const precision = precisionOf(line.quantityPrecision);
      const acceptedUnits = decimalUnits(line.orderedQuantity, precision);
      groups.set(key, {
        orderId, orderLineId: lineId,
        catalogItemId: text(line.catalogItemId),
        unitCode: text(line.orderedUnit || line.unitCode),
        precision, acceptedUnits, allocatedUnits: 0, deliveredUnits: 0,
        states: [], inconsistent: precision === null || acceptedUnits === null || !text(line.catalogItemId),
      });
    }
  }

  const batchRows = [];
  for (const batch of batchList) {
    const lines = Array.isArray(batch.lines) ? batch.lines : [];
    const projectedLines = lines.map(line => normalizeBatchLine(batch, line));
    const cancelled = text(batch.status).toUpperCase() === 'CANCELLED';
    batchRows.push(Object.freeze({
      id: text(batch.id), serverOrderId: text(batch.serverOrderId),
      locationId: text(batch.locationId), status: text(batch.status).toUpperCase(),
      version: Number(batch.version || 1), assignment: batch.logisticsAssignment || null,
      lines: Object.freeze(projectedLines), cancelled,
    }));
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const projected = projectedLines[i];
      if (projected.state === 'UNKNOWN_OR_INCONSISTENT') inconsistentCount++;
      if (cancelled) {
        if ((line.inventoryMovements || []).length) inconsistentCount++;
        continue;
      }
      const key = groupKey(batch.serverOrderId, line.orderLineId);
      const group = groups.get(key);
      if (!group) { inconsistentCount++; continue; }
      const allocatedUnits = decimalUnits(line.allocatedQuantity, group.precision);
      const snapshotAcceptedUnits = line.orderedQuantity == null
        ? group.acceptedUnits
        : decimalUnits(line.orderedQuantity, group.precision);
      const snapshotUnit = text(line.orderedUnit || line.unitCode);
      if (allocatedUnits === null || snapshotAcceptedUnits !== group.acceptedUnits
        || group.catalogItemId !== text(line.catalogItemId)
        || (group.unitCode && snapshotUnit && snapshotUnit.toLowerCase() !== group.unitCode.toLowerCase())
        || (group.unitCode && text(line.unitCode) && text(line.unitCode).toLowerCase() !== group.unitCode.toLowerCase())
        || (precisionOf(line.quantityPrecision) !== group.precision)) {
        group.inconsistent = true;
        inconsistentCount++;
        continue;
      }
      group.allocatedUnits += allocatedUnits;
      group.states.push(projected.state);
      if (projected.state === 'DELIVERED_VERIFIED') group.deliveredUnits += allocatedUnits;
      if (projected.state === 'UNKNOWN_OR_INCONSISTENT') group.inconsistent = true;
    }
  }

  const orderLineProgress = [...groups.values()].map(group => {
    const remaining = group.acceptedUnits - group.allocatedUnits;
    const invalid = group.inconsistent || remaining < 0 || group.deliveredUnits > group.allocatedUnits;
    const status = invalid ? 'UNKNOWN_OR_INCONSISTENT'
      : group.deliveredUnits >= group.acceptedUnits && group.acceptedUnits > 0 ? 'DELIVERED_VERIFIED'
        : group.deliveredUnits > 0 && group.states.some(state => state === 'EXCEPTION') ? 'PARTIALLY_DELIVERED_WITH_EXCEPTION'
          : group.deliveredUnits > 0 ? 'PARTIALLY_DELIVERED'
            : group.states.some(state => state === 'EXCEPTION') ? 'EXCEPTION'
              : group.states.some(state => ACTIVE.has(state)) ? 'IN_PROGRESS'
                : group.allocatedUnits > 0 ? 'ALLOCATED' : 'NOT_ALLOCATED';
    return Object.freeze({
      orderId: group.orderId, orderLineId: group.orderLineId,
      catalogItemId: group.catalogItemId, unitCode: group.unitCode,
      quantityPrecision: group.precision,
      acceptedQuantityUnits: group.acceptedUnits,
      allocatedQuantityUnits: group.allocatedUnits,
      deliveredQuantityUnits: group.deliveredUnits,
      unallocatedQuantityUnits: invalid ? null : remaining,
      status,
    });
  });
  const summary = Object.freeze({
    batchCount: batchRows.length,
    activeBatchCount: batchRows.filter(batch => !batch.cancelled).length,
    verifiedDeliveredBatchCount: batchRows.filter(batch => batch.lines.length > 0
      && batch.lines.every(line => line.state === 'DELIVERED_VERIFIED')).length,
    exceptionLineCount: batchRows.reduce((count, batch) => count
      + batch.lines.filter(line => line.state === 'EXCEPTION').length, 0),
    inconsistentLineCount: inconsistentCount,
    physicalOrderLineCount: orderLineProgress.length,
    verifiedDeliveredOrderLineCount: orderLineProgress.filter(line => line.status === 'DELIVERED_VERIFIED').length,
    overallOrderCompletionClaim: false,
  });
  return Object.freeze({
    contract_version: '1.0',
    batches: Object.freeze(batchRows),
    order_lines: Object.freeze(orderLineProgress),
    summary,
    authority: 'existing_commerce_fulfillment_logistics_and_inventory_records',
    persistence: 'none', mutation_authority: 'none', order_completion_authority: 'none',
  });
}
export function fulfillmentBatchProgressProjectionContract() {
  return Object.freeze({
    version: '1.0',
    inputs: Object.freeze(['accepted_order_line_snapshots', 'fulfillment_batch_allocations', 'logistics_assignments', 'inventory_ledger_evidence']),
    output: Object.freeze(['batch_progress', 'order_line_physical_progress', 'aggregate_summary']),
    inventory_authority: 'inventory', fulfillment_authority: 'existing_core_fulfillment',
    logistics_authority: 'existing_delivery_assignments', order_completion_authority: 'none',
    persistence: 'none', mutation_authority: 'none',
  });
}
