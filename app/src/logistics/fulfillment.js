// logistics/fulfillment.js
// FUX-44 — Core Fulfillment frontend authority binding.
//
// The Logistics UI expresses intent; the backend Core Fulfillment API owns
// status transitions and terminal inventory consequences. This module keeps
// only local UI state and a projection of the canonical response.
//
// Invariant:
// UI intent -> canonical fulfillment command -> backend authority
// Offline/network-unknown -> durable command outbox -> reconciliation
// Never mark a local order delivered/picked_up without a canonical response.

import { config, orders, fulfillmentBatches, setFulfillmentBatches } from '../state.js';
export { fulfillmentBatches };
import { saveJSON } from '../storage/json.js';
import { STORAGE_KEYS } from '../constants.js';
import { authHeaders } from '../auth/tenant.js';
import { enqueueCommand, getPendingCommands, getFailedCommands, dismissFailedCommand } from '../sync/outbox.js';
import { t } from '../ui/i18n.js';
import { showToast } from '../ui/toast.js';
import { renderLogistics } from './ui.js';

export let deliveryAssignments = [];
let deliveryAssignmentRefreshSequence = 0;
let deliveryAssignmentRefreshInFlight = null;
let fulfillmentBatchRefreshSequence = 0;
let fulfillmentBatchRefreshInFlight = null;
let deliveryAssignmentOutboxFlushInFlight = null;

export function canonicalDeliveryAssignment(order) {
  if (!order?.server_order_id) return null;
  return deliveryAssignments.find(a =>
    a.batch_id == null && String(a.server_order_id) === String(order.server_order_id)
  ) || null;
}

function deliveryAssignmentsEndpoint() {
  return `/tenants/${encodeURIComponent(config.chatId)}/delivery-assignments`;
}

function fulfillmentBatchesEndpoint() {
  return `/tenants/${encodeURIComponent(config.chatId)}/fulfillment-batches`;
}

function deliveryAssignmentCommandTypes() {
  return ['delivery.assignment.assign', 'delivery.assignment.transition'];
}

function commandCreatedAt(command) {
  const value = command?.occurredAt || command?.createdAt || command?.created_at || command?.timestamp || 0;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : Number(value) || 0;
}

export function dismissDeliveryAssignmentCommandFailure(eventId) {
  const result = dismissFailedCommand(eventId);
  setFulfillmentBatches(fulfillmentBatches.map(decorateFulfillmentBatch));
  renderLogistics();
  return result;
}

export function getDeliveryAssignmentCommandState({ batchId = null, serverOrderId = null } = {}) {
  const aggregateType = batchId ? 'fulfillment_batch' : 'delivery_assignment';
  const aggregateId = String(batchId || serverOrderId || '');
  const activeTenant = String(config.chatId || '');
  if (!aggregateId) return null;
  const entries = [];
  for (const commandType of deliveryAssignmentCommandTypes()) {
    for (const command of getPendingCommands(commandType) || []) {
      if (String(command.tenantChatId || '') === activeTenant && String(command.aggregateType || '') === aggregateType && String(command.aggregateId || '') === aggregateId) {
        entries.push({ command, syncStatus: 'queued' });
      }
    }
    for (const command of getFailedCommands(commandType) || []) {
      if (String(command.aggregateType || '') === aggregateType && String(command.aggregateId || '') === aggregateId) {
        entries.push({ command, syncStatus: 'failed' });
      }
    }
  }
  entries.sort((a, b) => commandCreatedAt(a.command) - commandCreatedAt(b.command));
  const latest = entries.at(-1);
  if (!latest) return null;
  const payload = latest.command.payload || {};
  return {
    syncStatus: latest.syncStatus,
    syncTarget: String(payload.action || (payload.courierUserId ? 'ASSIGNED' : 'ASSIGN')).toUpperCase(),
    syncError: latest.command.lastError || latest.command.error || null,
    syncCommandId: latest.command.id || latest.command.eventId || null,
  };
}

function decorateFulfillmentBatch(batch) {
  const sync = getDeliveryAssignmentCommandState({ batchId: batch?.id });
  return sync ? { ...batch, ...sync } : { ...batch, syncStatus: 'confirmed', syncTarget: null, syncError: null, syncCommandId: null };
}

function batchExecutionStatus(batch, assignment = batch?.logisticsAssignment) {
  const assignmentStatus = String(assignment?.status || '').toUpperCase();
  if (String(batch?.status || '').toUpperCase() === 'CANCELLED') return 'CANCELLED';
  if (!assignmentStatus || ['CANCELLED', 'REASSIGNED'].includes(assignmentStatus)) return 'UNASSIGNED';
  return assignmentStatus;
}

async function flushDeliveryAssignmentOutbox() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  if (deliveryAssignmentOutboxFlushInFlight) return deliveryAssignmentOutboxFlushInFlight;
  const pending = deliveryAssignmentCommandTypes().some(commandType => (getPendingCommands(commandType) || []).length > 0);
  if (!pending) return false;
  const promise = (async () => {
    const { flushCommandOutbox } = await import('../sync/outbox.js');
    for (const commandType of deliveryAssignmentCommandTypes()) {
      await flushCommandOutbox(commandType);
    }
    return true;
  })().finally(() => {
    if (deliveryAssignmentOutboxFlushInFlight === promise) deliveryAssignmentOutboxFlushInFlight = null;
  });
  deliveryAssignmentOutboxFlushInFlight = promise;
  return promise;
}

export async function listLogisticsStaff() {
  if (!config.chatId || !config.sessionToken) return [];
  const response = await fetch(
    `${(config.syncUrl || window.location.origin).replace(/\/$/, '')}/tenants/${encodeURIComponent(config.chatId)}/memberships`,
    { headers: { ...authHeaders() } },
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error?.message || `Membership request failed (${response.status})`);
  return Array.isArray(data.memberships) ? data.memberships : [];
}

export async function refreshDeliveryAssignments(filters = {}) {
  if (!config.chatId || !config.sessionToken) return deliveryAssignments;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return deliveryAssignments;
  if (!filters.skipOutboxFlush) await flushDeliveryAssignmentOutbox();
  const tenantId = String(config.chatId);
  const sessionToken = String(config.sessionToken);
  const query = new URLSearchParams();
  if (filters.status) query.set('status', filters.status);
  if (filters.locationId) query.set('locationId', filters.locationId);
  if (filters.courierUserId) query.set('courierUserId', filters.courierUserId);
  const queryString = query.toString();
  const requestKey = tenantId + ':' + sessionToken + ':' + queryString;
  if (deliveryAssignmentRefreshInFlight?.key === requestKey) return deliveryAssignmentRefreshInFlight.promise;
  const sequence = ++deliveryAssignmentRefreshSequence;
  const promise = (async () => {
    try {
      const response = await fetch(
        `${(config.syncUrl || window.location.origin).replace(/\/$/, '')}${deliveryAssignmentsEndpoint()}${queryString ? `?${queryString}` : ''}`,
        { headers: { ...authHeaders() } },
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) return deliveryAssignments;
      if (sequence !== deliveryAssignmentRefreshSequence
          || String(config.chatId) !== tenantId
          || String(config.sessionToken) !== sessionToken) return deliveryAssignments;
      deliveryAssignments = Array.isArray(data.assignments) ? data.assignments : [];
      renderLogistics();
    } catch {
      // Preserve the last canonical response on transport failure.
    } finally {
      if (deliveryAssignmentRefreshInFlight?.sequence === sequence) deliveryAssignmentRefreshInFlight = null;
    }
    return deliveryAssignments;
  })();
  deliveryAssignmentRefreshInFlight = { key: requestKey, sequence, promise };
  return promise;
}

export async function refreshFulfillmentBatches(filters = {}) {
  if (!config.chatId || !config.sessionToken) return fulfillmentBatches.map(decorateFulfillmentBatch);
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    setFulfillmentBatches(fulfillmentBatches.map(decorateFulfillmentBatch));
    return fulfillmentBatches;
  }
  if (!filters.skipOutboxFlush) await flushDeliveryAssignmentOutbox();
  const tenantId = String(config.chatId);
  const sessionToken = String(config.sessionToken);
  const query = new URLSearchParams();
  if (filters.locationId || config.locationId) query.set('locationId', filters.locationId || config.locationId);
  if (filters.executionStatus) query.set('executionStatus', filters.executionStatus);
  if (filters.courierUserId) query.set('courierUserId', filters.courierUserId);
  if (filters.limit) query.set('limit', String(filters.limit));
  const queryString = query.toString();
  const requestKey = tenantId + ':' + sessionToken + ':' + queryString;
  if (fulfillmentBatchRefreshInFlight?.key === requestKey) return fulfillmentBatchRefreshInFlight.promise;
  const sequence = ++fulfillmentBatchRefreshSequence;
  const promise = (async () => {
    try {
      const response = await fetch(
        `${(config.syncUrl || window.location.origin).replace(/\/$/, '')}${fulfillmentBatchesEndpoint()}${queryString ? `?${queryString}` : ''}`,
        { headers: { ...authHeaders() } },
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) return fulfillmentBatches;
      if (sequence !== fulfillmentBatchRefreshSequence
          || String(config.chatId) !== tenantId
          || String(config.sessionToken) !== sessionToken) return fulfillmentBatches;
      setFulfillmentBatches((Array.isArray(data.batches) ? data.batches : []).map(decorateFulfillmentBatch));
      saveJSON(STORAGE_KEYS.fulfillmentBatches, fulfillmentBatches);
      renderLogistics();
    } catch {
      // Keep the last canonical batch projection and any local QUEUED/FAILED overlay.
    } finally {
      if (fulfillmentBatchRefreshInFlight?.sequence === sequence) fulfillmentBatchRefreshInFlight = null;
    }
    return fulfillmentBatches;
  })();
  fulfillmentBatchRefreshInFlight = { key: requestKey, sequence, promise };
  return promise;
}

function assignmentEndpoint(serverOrderId, batchId = null) {
  const base = `/tenants/${encodeURIComponent(config.chatId)}/orders/${encodeURIComponent(serverOrderId)}`;
  return batchId
    ? `${base}/fulfillment/batches/${encodeURIComponent(batchId)}/delivery-assignment`
    : `${base}/delivery-assignment`;
}

function normalizeAssignmentResponse(assignment) {
  if (!assignment) return null;
  let proof = assignment.proof_json ?? assignment.proof ?? null;
  if (typeof proof === 'string') {
    try { proof = JSON.parse(proof); } catch { proof = null; }
  }
  return {
    assignmentId: String(assignment.id || assignment.assignmentId || ''),
    courierUserId: String(assignment.courier_user_id || assignment.courierUserId || ''),
    courierName: assignment.courier_name || assignment.courierName || null,
    status: String(assignment.status || '').toUpperCase(),
    version: Number(assignment.version || 1),
    proof,
    updatedAt: assignment.updated_at || assignment.updatedAt || null,
  };
}

async function submitDeliveryAssignmentCommand({ order = null, batch = null, method, action = null, courierUserId = null, input = {} }) {
  const serverOrderId = String(batch?.serverOrderId || order?.server_order_id || '');
  const batchId = batch?.id ? String(batch.id) : null;
  if (!serverOrderId || !config.chatId || !config.sessionToken) return null;
  const normalizedAction = action ? String(action).toUpperCase() : null;
  const expectedVersion = method === 'PATCH' && batchId
    ? Number(input.expectedVersion ?? batch?.logisticsAssignment?.version)
    : (input.expectedVersion == null ? null : Number(input.expectedVersion));
  if (method === 'PATCH' && batchId && !Number.isInteger(expectedVersion)) {
    throw new Error('Refresh the batch assignment before submitting this action.');
  }
  const scope = batchId ? `:batch:${batchId}` : '';
  const currentAssignment = batch?.logisticsAssignment ||
    deliveryAssignments.find(item => String(item.server_order_id) === serverOrderId && item.batch_id == null) || null;
  const currentAssignmentId = String(currentAssignment?.assignmentId || currentAssignment?.id || '');
  const currentAssignmentVersion = Number(currentAssignment?.version || input.expectedVersion || 1);
  const idempotencyKey = String(input.idempotencyKey || (
    method === 'POST'
      ? `delivery-assignment:${serverOrderId}${scope}:${currentAssignmentId || 'none'}:v${currentAssignmentVersion}:${courierUserId || 'auto'}:${crypto.randomUUID()}`
      : `delivery:${serverOrderId}${scope}:${currentAssignmentId || 'unknown'}:${normalizedAction}:v${expectedVersion ?? currentAssignmentVersion}`
  ));
  const endpoint = assignmentEndpoint(serverOrderId, batchId);
  const payload = method === 'POST'
    ? { locationId: input.locationId || batch?.locationId || config.locationId || null, idempotencyKey, ...(courierUserId ? { courierUserId: String(courierUserId) } : {}) }
    : { ...input, action: normalizedAction, ...(expectedVersion == null ? {} : { expectedVersion }), idempotencyKey };
  const commandType = method === 'POST' ? 'delivery.assignment.assign' : 'delivery.assignment.transition';
  const aggregateType = batchId ? 'fulfillment_batch' : 'delivery_assignment';
  const aggregateId = batchId || serverOrderId;
  const queueCommand = () => enqueueCommand({
    commandType, endpoint, method, payload, idempotencyKey, aggregateType, aggregateId,
  });
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (offline) {
    queueCommand();
    if (batchId) setFulfillmentBatches(fulfillmentBatches.map(item => item.id === batchId ? decorateFulfillmentBatch(item) : item));
    renderLogistics();
    showToast('Delivery action queued locally — not yet accepted by the server.');
    return { queued: true, unknown: true, idempotencyKey };
  }
  try {
    const response = await fetch(
      `${(config.syncUrl || window.location.origin).replace(/\/$/, '')}${endpoint}`,
      {
        method,
        headers: { 'Content-Type': 'application/json', ...authHeaders(), 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify(payload),
      },
    );
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data?.error?.message || `Delivery assignment request failed (${response.status})`);
      error.status = response.status;
      error.code = data?.error?.code;
      if (response.status === 408 || response.status === 429 || response.status >= 500) {
        queueCommand();
        renderLogistics();
        showToast('Delivery action outcome is unknown — queued for idempotent reconciliation.');
        return { queued: true, unknown: true, idempotencyKey };
      }
      throw error;
    }
    const assignment = data?.assignment || null;
    if (!assignment) {
      queueCommand();
      renderLogistics();
      showToast('Server response did not confirm the delivery action — queued for reconciliation.');
      return { queued: true, unknown: true, idempotencyKey };
    }
    if (batchId) {
      const normalized = normalizeAssignmentResponse(assignment);
      setFulfillmentBatches(fulfillmentBatches.map(item => item.id === batchId
        ? decorateFulfillmentBatch({
          ...item,
          logisticsAssignment: normalized,
          executionStatus: batchExecutionStatus(item, normalized),
        })
        : item));
    } else {
      deliveryAssignments = [
        ...deliveryAssignments.filter(item => String(item.server_order_id) !== serverOrderId || item.batch_id != null),
        assignment,
      ];
    }
    renderLogistics();
    return assignment;
  } catch (error) {
    if (error?.status && error.status !== 408 && error.status !== 429 && error.status < 500) throw error;
    queueCommand();
    renderLogistics();
    showToast('Delivery action outcome is unknown — queued for idempotent reconciliation.');
    return { queued: true, unknown: true, idempotencyKey };
  }
}

export async function assignDeliveryCourierForOrder(order, courierUserId = null, input = {}) {
  return submitDeliveryAssignmentCommand({ order, method: 'POST', courierUserId, input });
}

export async function transitionDeliveryAssignmentForOrder(order, action, input = {}) {
  return submitDeliveryAssignmentCommand({ order, method: 'PATCH', action, input });
}

export async function assignDeliveryCourierForBatch(batch, courierUserId = null, input = {}) {
  return submitDeliveryAssignmentCommand({ batch, method: 'POST', courierUserId, input });
}

export async function transitionDeliveryAssignmentForBatch(batch, action, input = {}) {
  return submitDeliveryAssignmentCommand({ batch, method: 'PATCH', action, input });
}

export async function reconcileQueuedDeliveryAssignments() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  await flushDeliveryAssignmentOutbox();
  await Promise.all([
    refreshDeliveryAssignments({ skipOutboxFlush: true }),
    refreshFulfillmentBatches({ skipOutboxFlush: true }),
  ]);
}

export let selectedFulfillmentType = null;
export function setSelectedFulfillmentType(next) { selectedFulfillmentType = next; }

export function isLogisticsEnabled() {
  return !!config.logisticsEnabled;
}

export function nextFulfillmentStatus(order) {
  if (order.fulfillment_type === 'delivery') {
    if (order.fulfillment_status === 'pending') return 'out_for_delivery';
    if (order.fulfillment_status === 'out_for_delivery') return 'delivered';
  } else if (order.fulfillment_type === 'pickup') {
    if (order.fulfillment_status === 'pending') return 'ready_for_pickup';
    if (order.fulfillment_status === 'ready_for_pickup') return 'picked_up';
  }
  return null;
}

export function isFulfillmentFinal(status) {
  return status === 'delivered' || status === 'picked_up';
}

export function fulfillmentStatusLabel(status) {
  return t('whFulfill_' + status) || status;
}

function fulfillmentEndpoint(order) {
  return `/tenants/${encodeURIComponent(config.chatId)}/orders/${encodeURIComponent(order.server_order_id)}/fulfillment`;
}

function fulfillmentCommandKey(order, next) {
  return `fulfillment:${String(order.server_order_id)}:${String(next)}`;
}

function canonicalFulfillmentPatch(order, fulfillment) {
  if (!fulfillment?.status) return false;
  order.fulfillment_status = fulfillment.status;
  order.fulfillment_sync_status = 'confirmed';
  if (fulfillment.fulfillment_type) order.fulfillment_type = fulfillment.fulfillment_type;
  if (fulfillment.destination_json) {
    try {
      const destination = typeof fulfillment.destination_json === 'string'
        ? JSON.parse(fulfillment.destination_json)
        : fulfillment.destination_json;
      if (destination?.address) order.delivery_address = destination.address;
    } catch {}
  }
  return true;
}

function queueFulfillmentCommand(order, next, reason = 'offline') {
  if (!config.chatId || !config.sessionToken || !order.server_order_id) return null;
  const command = enqueueCommand({
    commandType: 'fulfillment.transition',
    endpoint: fulfillmentEndpoint(order),
    method: 'POST',
    payload: {
      status: next,
      locationId: config.locationId || null,
    },
    idempotencyKey: fulfillmentCommandKey(order, next),
    aggregateType: 'order',
    aggregateId: String(order.server_order_id),
  });
  if (command) {
    order.fulfillment_sync_status = 'queued';
    order.fulfillment_sync_target = next;
    order.fulfillment_sync_reason = reason;
    saveJSON(STORAGE_KEYS.orders, orders);
    renderLogistics();
  }
  return command;
}

async function requestCanonicalFulfillment(order, next) {
  const idempotencyKey = fulfillmentCommandKey(order, next);
  const response = await fetch(
    `${(config.syncUrl || window.location.origin).replace(/\/$/, '')}${fulfillmentEndpoint(order)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders(),
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify({
        status: next,
        locationId: config.locationId || null,
      }),
    },
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data?.error?.message || `Fulfillment request failed (${response.status})`);
    error.status = response.status;
    error.code = data?.error?.code;
    throw error;
  }
  return data?.fulfillment || null;
}

function hasReachedFulfillmentTarget(type, canonicalStatus, targetStatus) {
  const progression = type === 'delivery'
    ? ['pending', 'out_for_delivery', 'delivered']
    : type === 'pickup'
      ? ['pending', 'ready_for_pickup', 'picked_up']
      : [];
  const currentIndex = progression.indexOf(String(canonicalStatus || '').toLowerCase());
  const targetIndex = progression.indexOf(String(targetStatus || '').toLowerCase());
  return targetIndex >= 0 && currentIndex >= targetIndex;
}

export async function reconcileQueuedFulfillments() {
  if (!config.chatId || !config.sessionToken || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
  const queued = orders.filter(order =>
    order.fulfillment_sync_status === 'queued' &&
    order.server_order_id
  );
  for (const order of queued) {
    try {
      const response = await fetch(
        `${(config.syncUrl || window.location.origin).replace(/\/$/, '')}${fulfillmentEndpoint(order)}`,
        { headers: { ...authHeaders() } },
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.fulfillment?.status) continue;
      // A GET of the current canonical state is not proof that the queued
      // transition succeeded. Keep the durable command pending until the
      // canonical state reaches the requested target.
      const expectedStatus = String(order.fulfillment_sync_target || nextFulfillmentStatus(order) || '').toLowerCase();
      const canonicalStatus = String(data.fulfillment.status || '').toLowerCase();
      if (!hasReachedFulfillmentTarget(data.fulfillment.fulfillment_type || order.fulfillment_type, canonicalStatus, expectedStatus)) continue;
      canonicalFulfillmentPatch(order, data.fulfillment);
      delete order.fulfillment_sync_target;
      delete order.fulfillment_sync_reason;
    } catch {
      // Keep QUEUED/UNKNOWN until a later reconciliation succeeds.
    }
  }
  saveJSON(STORAGE_KEYS.orders, orders);
  renderLogistics();
}

export async function advanceFulfillmentOrder(orderId) {
  const order = orders.find(o => String(o.id) === String(orderId));
  if (!order) return;

  const next = nextFulfillmentStatus(order);
  if (!next) return;

  // Core fulfillment requires a canonical server order. An unsynced local
  // order cannot be given a fake fulfillment transition locally.
  if (!order.server_order_id) {
    showToast('Sync this order before advancing fulfillment.');
    return;
  }

  const queued = order.fulfillment_sync_status === 'queued';
  if (queued) return;

  // Offline is an explicit QUEUED state, not a successful fulfillment state.
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    queueFulfillmentCommand(order, next, 'offline');
    showToast('Fulfillment action queued for sync.');
    return;
  }

  try {
    const fulfillment = await requestCanonicalFulfillment(order, next);
    if (!canonicalFulfillmentPatch(order, fulfillment)) {
      throw new Error('Server returned no canonical fulfillment state.');
    }
    delete order.fulfillment_sync_reason;
    saveJSON(STORAGE_KEYS.orders, orders);
    renderLogistics();
  } catch (error) {
    // A lost network response is UNKNOWN. Reusing the same idempotency key
    // makes a later retry safe if the server actually committed it.
    if (!error.status || error.status >= 500) {
      queueFulfillmentCommand(order, next, 'unknown');
      showToast('Fulfillment status is unknown; retry queued for sync.');
      return;
    }
    showToast(error.message || 'Could not update fulfillment.');
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', async () => {
    try {
      const { flushCommandOutbox } = await import('../sync/outbox.js');
      await flushCommandOutbox('fulfillment.transition');
    } finally {
      await reconcileQueuedFulfillments();
      await reconcileQueuedDeliveryAssignments();
    }
  });
}
