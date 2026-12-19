import assert from 'node:assert/strict';
import {
  buildFulfillmentBatchProgressProjection,
  fulfillmentBatchProgressProjectionContract,
} from '../app/src/verticals/logistics/fulfillment-batch-progress.js';

const order = {
  server_order_id: 'order-1',
  items: [
    { order_line_id: 'line-1', item_id: 'product-1', catalog_item_type: 'product', qty: '5.25', quantity_precision: 2, unit: 'kg' },
    { order_line_id: 'line-2', item_id: 'service-1', catalog_item_type: 'service', qty: '1', quantity_precision: 0 },
    { order_line_id: 'line-3', item_id: 'product-2', catalog_item_type: 'product', qty: '1', quantity_precision: 0, price_treatment: 'DISPLAY_ONLY' },
    { order_line_id: 'line-4', item_id: 'product-3', catalog_item_type: 'product', qty: '3', quantity_precision: 0, unit: 'each' },
  ],
};
const batch = {
  id: 'batch-1', serverOrderId: 'order-1', fulfillmentId: 'fulfillment-1', organizationId: 'org-1', locationId: 'loc-1', status: 'OPEN', version: 1,
  logisticsAssignment: { assignmentId: 'assignment-1', status: 'DELIVERED', version: 4 },
  lines: [{
    id: 'batch-line-1', orderLineId: 'line-1', catalogItemId: 'product-1',
    allocatedQuantity: '2.25', quantityPrecision: 2, unitCode: 'kg',
    inventoryMovements: [{
      eventId: 'fulfillment-batch-sale:batch-1:batch-line-1',
      organizationId: 'org-1', productId: 'product-1', locationId: 'loc-1', quantity: -2.25, movementType: 'SALE',
      referenceType: 'fulfillment_batch', referenceId: 'batch-1',
      metadata: { orderId: 'order-1', fulfillmentId: 'fulfillment-1', batchId: 'batch-1', batchLineId: 'batch-line-1', orderLineId: 'line-1', logisticsAssignmentId: 'assignment-1', logisticsCommandKey: 'cmd-1', allocatedQuantity: '2.25', quantityPrecision: 2, unitCode: 'kg' },
    }],
  }],
};
const projection = buildFulfillmentBatchProgressProjection({ orders: [order], batches: [batch] });
assert.equal(projection.order_lines.length, 2, 'Service and DISPLAY_ONLY lines are excluded; unallocated physical lines remain visible');
const unallocated = projection.order_lines.find(line => line.orderLineId === 'line-4');
assert.equal(unallocated.status, 'NOT_ALLOCATED');
assert.equal(unallocated.unallocatedQuantityUnits, 3);
assert.equal(projection.order_lines[0].acceptedQuantityUnits, 525);
assert.equal(projection.order_lines[0].allocatedQuantityUnits, 225);
assert.equal(projection.order_lines[0].deliveredQuantityUnits, 225);
assert.equal(projection.order_lines[0].unallocatedQuantityUnits, 300);
assert.equal(projection.order_lines[0].status, 'PARTIALLY_DELIVERED');
assert.equal(projection.summary.overallOrderCompletionClaim, false);

const missingEvidence = buildFulfillmentBatchProgressProjection({
  orders: [order],
  batches: [{ ...batch, lines: [{ ...batch.lines[0], inventoryMovements: [] }] }],
});
assert.equal(missingEvidence.batches[0].lines[0].state, 'UNKNOWN_OR_INCONSISTENT');
assert.equal(missingEvidence.order_lines[0].status, 'UNKNOWN_OR_INCONSISTENT');

const duplicateEvidence = buildFulfillmentBatchProgressProjection({
  orders: [order],
  batches: [{ ...batch, lines: [{ ...batch.lines[0], inventoryMovements: [...batch.lines[0].inventoryMovements, ...batch.lines[0].inventoryMovements] }] }],
});
assert.equal(duplicateEvidence.batches[0].lines[0].state, 'UNKNOWN_OR_INCONSISTENT');

const active = buildFulfillmentBatchProgressProjection({
  orders: [order],
  batches: [{ ...batch, logisticsAssignment: { assignmentId: 'assignment-2', status: 'OUT_FOR_DELIVERY' }, lines: [{ ...batch.lines[0], inventoryMovements: [] }] }],
});
assert.equal(active.order_lines[0].status, 'IN_PROGRESS');

const cancelled = buildFulfillmentBatchProgressProjection({
  orders: [order],
  batches: [{ ...batch, status: 'CANCELLED', logisticsAssignment: null, lines: [{ ...batch.lines[0], inventoryMovements: [] }] }],
});
assert.equal(cancelled.order_lines[0].allocatedQuantityUnits, 0);
assert.equal(cancelled.order_lines[0].unallocatedQuantityUnits, 525);

const overAllocated = buildFulfillmentBatchProgressProjection({
  orders: [order],
  batches: [
    batch,
    { ...batch, id: 'batch-2', logisticsAssignment: null, lines: [{ ...batch.lines[0], id: 'batch-line-2', allocatedQuantity: '3.01', inventoryMovements: [] }] },
  ],
});
assert.equal(overAllocated.order_lines[0].status, 'UNKNOWN_OR_INCONSISTENT');

const courierScoped = buildFulfillmentBatchProgressProjection({
  orders: [],
  batches: [{
    ...batch,
    lines: [{ ...batch.lines[0], orderedQuantity: '5.25', orderedUnit: 'kg' }],
  }],
});
assert.equal(courierScoped.order_lines.length, 1,
  'courier-scoped batch snapshots must support exact progress without exposing unrelated Order lines');
assert.equal(courierScoped.order_lines[0].acceptedQuantityUnits, 525);
assert.equal(courierScoped.order_lines[0].deliveredQuantityUnits, 225);
assert.equal(courierScoped.order_lines[0].status, 'PARTIALLY_DELIVERED');

const wrongReference = buildFulfillmentBatchProgressProjection({
  orders: [order],
  batches: [{
    ...batch,
    lines: [{
      ...batch.lines[0],
      inventoryMovements: [{
        ...batch.lines[0].inventoryMovements[0],
        referenceType: 'fulfillment',
      }],
    }],
  }],
});
assert.equal(wrongReference.order_lines[0].status, 'UNKNOWN_OR_INCONSISTENT',
  'wrong Inventory reference lineage must not be accepted as verified delivery');

const exceptionWithPartialDelivery = buildFulfillmentBatchProgressProjection({
  orders: [order],
  batches: [
    batch,
    {
      ...batch, id: 'batch-exception',
      logisticsAssignment: { assignmentId: 'assignment-exception', status: 'FAILED' },
      lines: [{
        ...batch.lines[0], id: 'batch-line-exception', allocatedQuantity: '1.00',
        inventoryMovements: [], orderedQuantity: '5.25', orderedUnit: 'kg',
      }],
    },
  ],
});
assert.equal(exceptionWithPartialDelivery.order_lines[0].status, 'PARTIALLY_DELIVERED_WITH_EXCEPTION');

const contract = fulfillmentBatchProgressProjectionContract();
assert.equal(contract.inventory_authority, 'inventory');
assert.equal(contract.order_completion_authority, 'none');
console.log('C2.4 exact physical Fulfillment batch progress and Inventory evidence projection: PASS');
