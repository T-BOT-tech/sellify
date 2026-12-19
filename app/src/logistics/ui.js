// logistics/ui.js
// Phase 6 extraction (see modularization plan §5): the Logistics tab list
// and the Order-tab fulfillment-type picker — moved out of main.js
// unchanged.
//
// NOTE on the `../main.js` import below: switchTab still lives in main.js
// at this phase. Importing it back from main.js creates a harmless
// circular import, the same temporary pattern storage/json.js established
// — see that file for the fuller explanation. See fulfillment.js for the
// matching note on the circular import in the other direction.
import { escapeHtml, escapeAttr } from '../utils/index.js';
import { config, currentStaff, orders, products, warehouseLocations } from '../state.js';
import {
  deliveryAssignments, fulfillmentBatches, isLogisticsEnabled, selectedFulfillmentType, setSelectedFulfillmentType,
  nextFulfillmentStatus, isFulfillmentFinal, fulfillmentStatusLabel, canonicalDeliveryAssignment,
  refreshDeliveryAssignments, refreshFulfillmentBatches, transitionDeliveryAssignmentForOrder,
  assignDeliveryCourierForOrder, transitionDeliveryAssignmentForBatch, assignDeliveryCourierForBatch,
  getDeliveryAssignmentCommandState, dismissDeliveryAssignmentCommandFailure, listLogisticsStaff
} from './fulfillment.js';
// Phase 8 fix (see modularization plan §5, Phase 8): these used to come
// from '../main.js', which only re-exported them from their real owning
// module. That made main.js and every feature file that needed a toast,
// a translation, or a render call import each other in a cycle. Now
// imported directly from source, so main.js only imports feature code —
// nothing imports main.js back except window-bridge.js.
import { t } from '../ui/i18n.js';
import { switchTab } from '../ui/tabs.js';
import { buildLogisticsOperationalWorkspaceProjection } from '../verticals/logistics/workspace-projection.js';
import { getLogisticsWorkspaceComposition } from '../verticals/logistics/workspace-contract.js';
import { serviceBookingsWorkspaceShell, mountServiceBookingsWorkspace } from './service-bookings.js';
import { logisticsSchedulingWorkspaceShell, mountLogisticsSchedulingWorkspace } from './scheduling.js';

function canOpenAppointmentsWorkspace() {
  const contextualRoles = Array.isArray(config.contextualRoles) ? config.contextualRoles : [];
  const actorRoles = new Set([
    String(config.currentStaffRole || config.authRole || config.tenantRole || '').toLowerCase(),
    ...(Array.isArray(config.authRoles) ? config.authRoles.map(role => String(role).toLowerCase()) : []),
    ...contextualRoles.map(item => String(item?.role || '').toLowerCase()),
  ]);
  const assignedServiceProvider = contextualRoles.some(item =>
    String(item?.role || '').toLowerCase() === 'service_provider'
    && String(item?.scopeType || '').toUpperCase() === 'RESOURCE'
    && !!String(item?.scopeId || '').trim()
  );
  const serviceOperator = ['owner', 'manager', 'logistics_manager', 'logistics_dispatcher']
    .some(role => actorRoles.has(role));
  const hasServiceOfferings = Array.isArray(products) && products.some(item =>
    String(item?.item_type || item?.type || '').toLowerCase() === 'service'
  );
  return assignedServiceProvider || (serviceOperator && hasServiceOfferings);
}

export function applyLogisticsUI() {
  const enabled = isLogisticsEnabled();
  const navBtn = document.getElementById('navLogistics');
  if (navBtn) navBtn.style.display = enabled ? '' : 'none';

  const appointmentsEnabled = canOpenAppointmentsWorkspace();
  const appointmentsNav = document.getElementById('navAppointments');
  if (appointmentsNav) appointmentsNav.style.display = appointmentsEnabled ? '' : 'none';
  const activeAppointments = document.getElementById('tab-appointments');
  if (!appointmentsEnabled && activeAppointments && activeAppointments.style.display === 'block') {
    switchTab('order');
  }

  const activeLogistics = document.getElementById('tab-logistics');
  if (!enabled && activeLogistics && activeLogistics.style.display === 'block') {
    switchTab('order');
  }
  renderOrderFulfillmentPicker();
}

export function renderOrderFulfillmentPicker() {
  const wrap = document.getElementById('fulfillmentPickerWrap');
  if (!wrap) return;
  if (!isLogisticsEnabled()) {
    wrap.style.display = 'none';
    setSelectedFulfillmentType(null);
    return;
  }
  wrap.style.display = 'block';
  document.querySelectorAll('.fulfillment-type-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.ftype === selectedFulfillmentType);
  });
  document.getElementById('fulfillmentDeliveryFields').style.display = (selectedFulfillmentType === 'delivery') ? 'block' : 'none';
  document.getElementById('fulfillmentPickupFields').style.display = (selectedFulfillmentType === 'pickup') ? 'block' : 'none';

  const locSel = document.getElementById('fulfillmentPickupLocation');
  if (locSel) {
    locSel.innerHTML = `<option value="">—</option>` + warehouseLocations.map(l => `<option value="${escapeAttr(l.name)}">${escapeHtml(l.name)}</option>`).join('');
  }
}

export function setFulfillmentType(type) {
  setSelectedFulfillmentType(selectedFulfillmentType === type ? null : type);
  renderOrderFulfillmentPicker();
}

function renderDeliveryWorkloadSummary(assignments, batches = []) {
  const active = (Array.isArray(assignments) ? assignments : []).filter(a =>
    !['CANCELLED', 'FAILED', 'REASSIGNED', 'DELIVERED'].includes(String(a.status || '').toUpperCase())
  );
  const counts = active.reduce((acc, a) => {
    const key = String(a.status || 'ASSIGNED').toUpperCase();
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
  const byCourier = active.reduce((acc, a) => {
    const key = String(a.courier_name || a.courier_user_id || 'Unassigned');
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
  const batchList = Array.isArray(batches) ? batches : [];
  const batchCounts = {
    total: batchList.length,
    unassigned: batchList.filter(batch => batch.executionStatus === 'UNASSIGNED').length,
    active: batchList.filter(batch => ['ASSIGNED', 'ACCEPTED', 'OUT_FOR_DELIVERY'].includes(batch.executionStatus)).length,
    delivered: batchList.filter(batch => batch.executionStatus === 'DELIVERED').length,
    failed: batchList.filter(batch => batch.executionStatus === 'FAILED').length,
    queued: batchList.filter(batch => ['queued', 'reconciling'].includes(batch.syncStatus)).length,
  };
  const statusSummary = ['ASSIGNED', 'ACCEPTED', 'OUT_FOR_DELIVERY']
    .filter(status => counts[status])
    .map(status => `${status.replaceAll('_', ' ')}: ${counts[status]}`)
    .join(' · ');
  const courierSummary = Object.entries(byCourier)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([name, count]) => `${escapeHtml(name)}: ${count}`)
    .join(' · ');
  if (!active.length && !batchCounts.total) return '';
  return `
    <div class="logistics-meta" style="margin-bottom:10px;padding:8px 10px;">
      <strong>Delivery workload</strong>
      ${statusSummary ? `<span style="margin-left:8px;">${escapeHtml(statusSummary)}</span>` : ''}
      ${courierSummary ? `<div style="margin-top:4px;">By courier: ${courierSummary}</div>` : ''}
      ${batchCounts.total ? `<div style="margin-top:4px;">Batches: ${batchCounts.total} · Unassigned: ${batchCounts.unassigned} · Active: ${batchCounts.active} · Delivered: ${batchCounts.delivered} · Failed: ${batchCounts.failed}${batchCounts.queued ? ` · Queued: ${batchCounts.queued}` : ''}</div>` : ''}
    </div>`;
}

let logisticsDispatchFilters = { status: '', courierUserId: '' };

function currentStaffRole() {
  const contextual = Array.isArray(config.contextualRoles) ? config.contextualRoles : [];
  const authRoles = new Set(Array.isArray(config.authRoles) ? config.authRoles : []);
  if (contextual.some(r => r && r.role === 'logistics_courier') || authRoles.has('logistics_courier')) return 'logistics_courier';
  if (contextual.some(r => r && r.role === 'logistics_dispatcher') || authRoles.has('logistics_dispatcher')) return 'logistics_dispatcher';
  if (contextual.some(r => r && r.role === 'logistics_manager') || authRoles.has('logistics_manager')) return 'logistics_manager';
  if (contextual.some(r => r && r.role === 'logistics_viewer') || authRoles.has('logistics_viewer')) return 'logistics_viewer';
  if (authRoles.has('owner')) return 'owner';
  if (authRoles.has('manager')) return 'manager';
  return config.currentStaffRole || config.authRole || config.tenantRole || 'staff';
}

function logisticsWorkspaceRole() {
  return String(currentStaffRole()).toLowerCase();
}

function currentCourierUserId() {
  return String(config.authUser?.id || config.userId || '').trim();
}

function renderWorkspaceModeHeader(role, assignments, batches = []) {
  const activeAssignments = (Array.isArray(assignments) ? assignments : [])
    .filter(a => !['CANCELLED', 'FAILED', 'REASSIGNED', 'DELIVERED'].includes(String(a.status || '').toUpperCase()));
  const activeBatches = (Array.isArray(batches) ? batches : [])
    .filter(batch => ['UNASSIGNED', 'ASSIGNED', 'ACCEPTED', 'OUT_FOR_DELIVERY'].includes(String(batch.executionStatus || '').toUpperCase()));
  const activeCount = activeAssignments.length + activeBatches.length;
  const label = role === 'logistics_courier'
    ? 'My deliveries'
    : role === 'logistics_viewer'
      ? 'Delivery tracking'
      : 'Logistics operations';
  const subtitle = role === 'logistics_courier'
    ? 'Complete each step from assignment to proof. The server remains authoritative.'
    : role === 'logistics_viewer'
      ? 'Operational visibility without dispatch or execution controls.'
      : 'Dispatch, batch allocation, assignment, tracking, exceptions and workload in one workspace.';
  return `
    <section class="logistics-workspace-head" aria-label="Logistics workspace">
      <div>
        <h3 style="margin:0;">${escapeHtml(label)}</h3>
        <div class="logistics-meta">${escapeHtml(subtitle)}</div>
      </div>
      <div class="logistics-workspace-stats">
        <span><strong>${activeCount}</strong> active work items</span>
        <button type="button" class="btn-secondary" id="logistics-refresh">Refresh</button>
      </div>
    </section>`;
}

function formatProgressUnits(units, precision) {
  if (units == null || !Number.isSafeInteger(Number(units))) return 'unknown';
  const places = Number.isInteger(Number(precision)) ? Number(precision) : 0;
  const scale = 10 ** places;
  const whole = Math.floor(Number(units) / scale);
  const fraction = String(Number(units) % scale).padStart(places, '0');
  return places ? `${whole}.${fraction}` : String(whole);
}

function proofReferenceLabel(proof) {
  if (!proof) return '';
  if (typeof proof === 'string') return proof;
  return String(proof.reference || proof.url || proof.id || proof.type || 'Recorded');
}

function renderOperationalWorkspaceSummary(workspace, views, showOrderLineProgress = true) {
  const sections = [];
  if (views.includes('dispatch')) sections.push(`<span>Dispatch: ${workspace.dispatch.length}</span>`);
  if (views.includes('tracking')) sections.push(`<span>Tracking: ${workspace.tracking.length}</span>`);
  if (views.includes('proof')) sections.push(`<span>Proof: ${workspace.proof.length}</span>`);
  if (views.includes('exceptions')) sections.push(`<span>Exceptions: ${workspace.exceptions.length}</span>`);
  if (views.includes('workload')) sections.push(`<span>Active workload: ${workspace.workload.active_count}</span>`);
  if (workspace.batch_counts?.total) {
    sections.push(`<span>Batches: ${workspace.batch_counts.total} (${workspace.batch_counts.unassigned} unassigned, ${workspace.batch_counts.delivered} delivered)</span>`);
  }

  const trackingRows = views.includes('tracking')
    ? workspace.tracking.slice(0, 8).map(record =>
      `<div class="logistics-meta"><strong>${escapeHtml(record.batch_id || record.server_order_id || record.order_id || 'Order')}</strong> ·
       ${escapeHtml(record.execution_status || record.fulfillment_status || record.assignment_status || 'unknown')}
       ${record.unresolved_order ? ' · Order details not loaded' : ''}
       ${record.shipment_id ? ' · Shipment ' + escapeHtml(record.shipment_id) : ''}
       ${record.tracking_reference ? ' · Tracking ' + escapeHtml(record.tracking_reference) : ''}</div>`).join('')
    : '';

  const proofRows = views.includes('proof')
    ? workspace.proof.slice(0, 8).map(record =>
      `<div class="logistics-meta"><strong>${escapeHtml(record.batch_id || record.server_order_id || record.order_id || 'Order')}</strong> ·
       Proof ${escapeHtml(proofReferenceLabel(record.proof_reference))}</div>`).join('')
    : '';

  const exceptionRows = views.includes('exceptions')
    ? workspace.exceptions.slice(0, 8).map(record =>
      `<div class="logistics-meta"><strong>${escapeHtml(record.batch_id || record.server_order_id || record.order_id || 'Order')}</strong> ·
       ${escapeHtml(record.exception)}</div>`).join('')
    : '';
  const physicalProgressRows = showOrderLineProgress && views.includes('tracking')
    ? (workspace.batch_progress?.order_lines || []).slice(0, 10).map(line => {
      const unit = escapeHtml(line.unitCode || '');
      return `<div class="logistics-meta">
        <strong>Order ${escapeHtml(line.orderId)} · line ${escapeHtml(line.orderLineId)}</strong> ·
        ${escapeHtml(line.status)} · Accepted ${formatProgressUnits(line.acceptedQuantityUnits, line.quantityPrecision)} ${unit} ·
        Allocated ${formatProgressUnits(line.allocatedQuantityUnits, line.quantityPrecision)} ${unit} ·
        Verified delivered ${formatProgressUnits(line.deliveredQuantityUnits, line.quantityPrecision)} ${unit} ·
        Unallocated ${formatProgressUnits(line.unallocatedQuantityUnits, line.quantityPrecision)} ${unit}
      </div>`;
    }).join('')
    : '';

  if (!sections.length) return '';
  return `
    <section class="logistics-workspace-summary" data-logistics-workspace-projection="1"
             style="margin-bottom:10px;">
      <div class="logistics-meta" style="display:flex;gap:10px;flex-wrap:wrap;">
        <strong>Logistics workspace</strong> ${sections.join(' · ')}
      </div>
      ${trackingRows ? `<div class="settings-section-label">Tracking</div>${trackingRows}` : ''}
      ${proofRows ? `<div class="settings-section-label">Proof</div>${proofRows}` : ''}
      ${exceptionRows ? `<div class="settings-section-label">Exceptions</div>${exceptionRows}` : ''}
    </section>`;
}

function renderFulfillmentBatchCard(batch, workspaceRole, courierId) {
  const assignment = batch?.logisticsAssignment || null;
  const status = String(batch?.executionStatus || 'UNASSIGNED').toUpperCase();
  const assignmentStatus = String(assignment?.status || '').toUpperCase();
  const syncStatus = String(batch?.syncStatus || 'confirmed').toLowerCase();
  const syncPending = ['queued', 'reconciling', 'failed'].includes(syncStatus);
  const canDispatch = ['owner', 'manager', 'logistics_manager', 'logistics_dispatcher'].includes(workspaceRole);
  const canCourierAct = workspaceRole === 'logistics_courier'
    && assignment && String(assignment.courierUserId || '') === String(courierId || '');
  const destination = batch?.destination;
  const destinationLabel = typeof destination === 'string'
    ? destination
    : destination?.address || destination?.details || destination?.label || '';
  const customerName = batch?.order?.customerName || '';
  const customerPhone = batch?.order?.customerPhone || '';
  const scheduled = batch?.scheduledAt || batch?.order?.scheduledTime || '';
  const physicalLineProgress = new Map((batch?.physicalProgress?.lines || []).map(line => [String(line.batchLineId), line]));
  const lineSummary = (Array.isArray(batch?.lines) ? batch.lines : []).map(line => {
    const progress = physicalLineProgress.get(String(line.id));
    const progressState = progress?.state || 'UNKNOWN_OR_INCONSISTENT';
    return `${escapeHtml(line.allocatedQuantity || '')} ${escapeHtml(line.unitCode || '')} · ${escapeHtml(line.itemName || 'Item details unavailable')} · ${escapeHtml(progressState)}`;
  }).join('<br>');
  const courierLabel = assignment?.courierName || assignment?.courierUserId || '';
  const syncLabel = syncStatus === 'queued'
    ? `Queued locally — ${escapeHtml(batch.syncTarget || 'delivery action')} not yet accepted by server`
    : syncStatus === 'reconciling'
      ? 'Server outcome is being reconciled'
      : syncStatus === 'failed'
        ? `Sync failed: ${escapeHtml(batch.syncError || 'Refresh and resolve before retrying')}`
        : '';
  const syncDismiss = syncStatus === 'failed' && batch.syncCommandId
    ? `<button type="button" class="btn-secondary delivery-sync-dismiss-btn" data-command-id="${escapeAttr(batch.syncCommandId)}">Dismiss failure notice</button>`
    : '';
  const dispatchControls = canDispatch && status !== 'DELIVERED' && !syncPending
    ? `<div class="logistics-meta" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
        <select class="delivery-courier-select" data-order-id="${escapeAttr(batch.serverOrderId)}" data-batch-id="${escapeAttr(batch.id)}"><option value="">Choose courier…</option></select>
        ${status === 'FAILED' ? `<input class="delivery-reassign-reason" data-batch-id="${escapeAttr(batch.id)}" placeholder="Reason for reassignment" style="max-width:180px;">` : ''}
        <button type="button" class="btn-secondary delivery-assign-btn" data-order-id="${escapeAttr(batch.serverOrderId)}" data-batch-id="${escapeAttr(batch.id)}">${status === 'FAILED' ? 'Resolve & reassign' : (status === 'UNASSIGNED' ? 'Assign' : 'Reassign')}</button>
      </div>`
    : '';
  const courierControls = canCourierAct && !syncPending
    ? `<div class="logistics-meta" style="display:flex;gap:6px;flex-wrap:wrap;">
        ${assignmentStatus === 'ASSIGNED' ? `<button type="button" class="btn-secondary delivery-action-btn" data-action="ACCEPTED" data-order-id="${escapeAttr(batch.serverOrderId)}" data-batch-id="${escapeAttr(batch.id)}">Accept</button>` : ''}
        ${assignmentStatus === 'ACCEPTED' ? `<button type="button" class="btn-secondary delivery-action-btn" data-action="OUT_FOR_DELIVERY" data-order-id="${escapeAttr(batch.serverOrderId)}" data-batch-id="${escapeAttr(batch.id)}">Start delivery</button>` : ''}
        ${assignmentStatus === 'OUT_FOR_DELIVERY' ? `<input class="delivery-proof-input" data-order-id="${escapeAttr(batch.serverOrderId)}" data-batch-id="${escapeAttr(batch.id)}" placeholder="Proof / reference" style="max-width:150px;"><button type="button" class="btn-secondary delivery-action-btn" data-action="DELIVERED" data-order-id="${escapeAttr(batch.serverOrderId)}" data-batch-id="${escapeAttr(batch.id)}">Complete</button>` : ''}
      </div>`
    : '';
  const proofLabel = proofReferenceLabel(assignment?.proof);
  return `
    <article class="logistics-card" data-fulfillment-batch="${escapeAttr(batch.id)}" data-batch-id="${escapeAttr(batch.id)}">
      <div class="logistics-top">
        <span class="logistics-type"><svg class="icon icon-sm"><use href="#i-truck"/></svg> Delivery batch</span>
        <span class="logistics-status status-${escapeAttr(status.toLowerCase())}">${escapeHtml(status.replaceAll('_', ' '))}</span>
      </div>
      <div class="logistics-meta">Order ${escapeHtml(batch.serverOrderId)} · Batch ${escapeHtml(batch.id)} · Allocation ${escapeHtml(batch.status)}</div>
      <div class="logistics-items">${lineSummary || 'No batch-line details available'}</div>
      ${customerName ? `<div class="logistics-meta">${escapeHtml(customerName)}${customerPhone ? ' · ' + escapeHtml(customerPhone) : ''}</div>` : ''}
      ${destinationLabel ? `<div class="logistics-meta">${escapeHtml(destinationLabel)}</div>` : ''}
      ${scheduled ? `<div class="logistics-meta">Scheduled: ${escapeHtml(scheduled)}</div>` : ''}
      ${courierLabel ? `<div class="logistics-meta">Courier: ${escapeHtml(courierLabel)}</div>` : ''}
      ${batch.trackingReference ? `<div class="logistics-meta">Tracking: ${escapeHtml(batch.trackingReference)}</div>` : ''}
      ${proofLabel ? `<div class="logistics-meta">Proof: ${escapeHtml(proofLabel)}</div>` : ''}
      ${syncLabel ? `<div class="logistics-meta" role="status">${syncLabel}</div>` : ''}
      ${syncDismiss}
      ${dispatchControls}
      ${courierControls}
    </article>`;
}



async function refreshLogisticsWorkspaceData(filters = {}) {
  await Promise.all([
    refreshDeliveryAssignments({
      status: filters.status || '',
      courierUserId: filters.courierUserId || '',
    }),
    refreshFulfillmentBatches({
      locationId: config.locationId || null,
      courierUserId: filters.courierUserId || '',
    }),
  ]);
}

export function renderAppointments() {
  const workspace = document.getElementById('appointmentsWorkspace');
  if (!workspace) return;
  workspace.innerHTML = serviceBookingsWorkspaceShell();
  mountServiceBookingsWorkspace(workspace);
}

export function renderLogistics() {
  const list = document.getElementById('logisticsList');
  if (!list) return;
  const logisticsTab = document.getElementById('tab-logistics');
  const refreshTenantKey = config.chatId && config.sessionToken
    ? String(config.chatId) + ':' + String(config.sessionToken) + ':' + String(config.locationId || '')
    : '';
  if (logisticsTab?.style.display === 'block' && refreshTenantKey
      && list.dataset.assignmentRefreshTenant !== refreshTenantKey) {
    list.dataset.assignmentRefreshTenant = refreshTenantKey;
    refreshLogisticsWorkspaceData(logisticsDispatchFilters);
  }
  const canonicalAssignments = Array.isArray(deliveryAssignments) ? deliveryAssignments : [];
  const canonicalBatches = Array.isArray(fulfillmentBatches) ? fulfillmentBatches : [];
  const workspaceRole = logisticsWorkspaceRole();
  const courierId = currentCourierUserId();
  const courierMode = workspaceRole === 'logistics_courier';
  const batchOnlyFilter = ['UNASSIGNED', 'DELIVERED', 'FAILED'].includes(String(logisticsDispatchFilters.status || '').toUpperCase());
  const batchManagedOrderIds = new Set(canonicalBatches
    .filter(batch => String(batch.fulfillmentType || '').toLowerCase() === 'delivery'
      && String(batch.status || '').toUpperCase() !== 'CANCELLED')
    .map(batch => String(batch.serverOrderId || '')).filter(Boolean));
  const pending = orders.filter(o => {
    if (batchOnlyFilter) return false;
    if (batchManagedOrderIds.has(String(o.server_order_id || ''))) return false;
    if (!o.fulfillment_type || isFulfillmentFinal(o.fulfillment_status)) return false;
    if (!courierMode || o.fulfillment_type !== 'delivery') return true;
    const assignment = canonicalDeliveryAssignment(o);
    return !!assignment && String(assignment.courier_user_id || '') === courierId;
  });
  const done = orders.filter(o => {
    if (batchOnlyFilter) return false;
    if (batchManagedOrderIds.has(String(o.server_order_id || ''))) return false;
    if (!o.fulfillment_type || !isFulfillmentFinal(o.fulfillment_status)) return false;
    if (!courierMode || o.fulfillment_type !== 'delivery') return true;
    const assignment = canonicalDeliveryAssignment(o);
    return !!assignment && String(assignment.courier_user_id || '') === courierId;
  }).slice(0, 20);

  const renderCard = (o) => {
    const isDelivery = o.fulfillment_type === 'delivery';
    const next = nextFulfillmentStatus(o);
    const assignment = canonicalDeliveryAssignment(o);
    const commandState = isDelivery ? getDeliveryAssignmentCommandState({ serverOrderId: o.server_order_id }) : null;
    const syncPending = ['queued', 'failed'].includes(String(commandState?.syncStatus || '').toLowerCase());
    const syncLine = commandState?.syncStatus === 'queued'
      ? `<div class="logistics-meta" role="status">Queued locally — ${escapeHtml(commandState.syncTarget || 'delivery action')} not yet accepted by server</div>`
      : commandState?.syncStatus === 'failed'
        ? `<div class="logistics-meta" role="status">Sync failed: ${escapeHtml(commandState.syncError || 'Refresh and resolve before retrying')} <button type="button" class="btn-secondary delivery-sync-dismiss-btn" data-command-id="${escapeAttr(commandState.syncCommandId)}">Dismiss failure notice</button></div>`
        : '';
    const authRoles = new Set([
      ...(Array.isArray(config.authRoles) ? config.authRoles : []),
      ...(Array.isArray(config.contextualRoles) ? config.contextualRoles.map(r => r.role) : []),
    ]);
    const canDispatch = authRoles.has('owner') || authRoles.has('manager') || authRoles.has('logistics_manager') || authRoles.has('logistics_dispatcher');
    const canCourierAct = authRoles.has('logistics_courier');
    const assignmentLine = isDelivery && assignment
      ? `<div class="logistics-meta"><svg class="icon icon-sm"><use href="#i-truck"/></svg> ${escapeHtml(assignment.courier_name || assignment.courier_user_id || 'Assigned courier')} · ${escapeHtml(assignment.status)}</div>`
      : '';
    const assignmentControls = isDelivery && canDispatch && !syncPending
      ? `<div class="logistics-meta" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
          <select class="delivery-courier-select" data-order-id="${escapeAttr(o.id)}"><option value="">Assign courier…</option></select>
          <button type="button" class="btn-secondary delivery-assign-btn" data-order-id="${escapeAttr(o.id)}">${assignment ? 'Reassign' : 'Assign'}</button>
        </div>`
      : '';
    const courierControls = isDelivery && canCourierAct && assignment && !syncPending
      ? `<div class="logistics-meta" style="display:flex;gap:6px;flex-wrap:wrap;">
          ${assignment.status === 'ASSIGNED' ? `<button type="button" class="btn-secondary delivery-action-btn" data-action="ACCEPTED" data-order-id="${escapeAttr(o.id)}">Accept</button>` : ''}
          ${assignment.status === 'ACCEPTED' ? `<button type="button" class="btn-secondary delivery-action-btn" data-action="OUT_FOR_DELIVERY" data-order-id="${escapeAttr(o.id)}">Start delivery</button>` : ''}
          ${assignment.status === 'OUT_FOR_DELIVERY' ? `<input class="delivery-proof-input" data-order-id="${escapeAttr(o.id)}" placeholder="Proof / reference" style="max-width:150px;"><button type="button" class="btn-secondary delivery-action-btn" data-action="DELIVERED" data-order-id="${escapeAttr(o.id)}">Complete</button>` : ''}
        </div>`
      : '';
    const itemsSummary = (o.items || []).map(i => `${i.qty}× ${escapeHtml(i.name)}`).join(', ');
    const destLine = isDelivery
      ? (o.delivery_address ? `<svg class="icon icon-sm"><use href="#i-pin"/></svg> ${escapeHtml(o.delivery_address)}` : '')
      : (o.pickup_location ? `<svg class="icon icon-sm"><use href="#i-pin"/></svg> ${escapeHtml(o.pickup_location)}` : '');
    const scheduledLine = o.scheduled_time ? `<svg class="icon icon-sm"><use href="#i-clock"/></svg> ${escapeHtml(o.scheduled_time)}` : '';
    const customerLine = o.customer_name ? `<svg class="icon icon-sm"><use href="#i-user"/></svg> ${escapeHtml(o.customer_name)}${o.customer_phone ? ' · ' + escapeHtml(o.customer_phone) : ''}` : '';
    return `
      <div class="logistics-card">
        <div class="logistics-top">
          <span class="logistics-type"><svg class="icon icon-sm"><use href="#i-${isDelivery ? 'truck' : 'store'}"/></svg> ${t(isDelivery ? 'whDelivery' : 'whPickup')}</span>
          <span class="logistics-status status-${o.fulfillment_status}">${fulfillmentStatusLabel(o.fulfillment_status)}</span>
        </div>
        <div class="logistics-items">${itemsSummary}</div>
        ${customerLine ? `<div class="logistics-meta">${customerLine}</div>` : ''}
        ${destLine ? `<div class="logistics-meta">${destLine}</div>` : ''}
        ${scheduledLine ? `<div class="logistics-meta">${scheduledLine}</div>` : ''}
        ${assignmentLine}
        ${syncLine}
        ${assignmentControls}
        ${courierControls}
        ${next ? `<button type="button" class="btn-secondary" style="width:auto; margin:8px 0 0; padding:8px 14px;" onclick="advanceFulfillmentOrder('${o.id}')">${t('whAdvanceTo')} ${fulfillmentStatusLabel(next)}</button>` : ''}
      </div>`;
  };

  const filterBar = `
    <div class="logistics-meta" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
      <select id="logistics-status-filter">
        <option value="">All active statuses</option>
        <option value="ASSIGNED">Assigned</option>
        <option value="ACCEPTED">Accepted</option>
        <option value="OUT_FOR_DELIVERY">Out for delivery</option>
        <option value="UNASSIGNED">Unassigned batches</option>
        <option value="DELIVERED">Delivered batches</option>
        <option value="FAILED">Failed batches</option>
      </select>
      <select id="logistics-courier-filter"><option value="">All couriers</option></select>
      <button type="button" class="btn-secondary" id="logistics-filter-apply">Filter</button>
      <button type="button" class="btn-secondary" id="logistics-filter-clear">Clear</button>
    </div>`;
  const contextualLogisticsRoles = Array.isArray(config.contextualRoles) ? config.contextualRoles : [];
  const organizationWideProgress = ['owner', 'manager'].includes(workspaceRole)
    || contextualLogisticsRoles.some(grant =>
      ['logistics_manager', 'logistics_dispatcher', 'logistics_viewer'].includes(String(grant.role || '').toLowerCase())
      && String(grant.scopeType || '').toUpperCase() === 'ORGANIZATION'
    );
  const progressLocationIds = [...new Set([
    ...(config.locationId ? [String(config.locationId)] : []),
    ...contextualLogisticsRoles
      .filter(grant => ['logistics_manager', 'logistics_dispatcher', 'logistics_viewer'].includes(String(grant.role || '').toLowerCase())
        && String(grant.scopeType || '').toUpperCase() === 'LOCATION')
      .map(grant => String(grant.scopeId || '')).filter(Boolean),
  ])];
  const visibleAssignments = courierMode
    ? canonicalAssignments.filter(a => a.batch_id == null && String(a.courier_user_id || '') === courierId)
    : canonicalAssignments.filter(a => a.batch_id == null);
  // Enforce the known role scope again at the batch boundary. A shared
  // serverOrderId must never pull sibling lines into a location/courier view.
  const visibleBatches = courierMode
    ? canonicalBatches.filter(batch => String(batch.logisticsAssignment?.courierUserId || '') === courierId)
    : organizationWideProgress || !progressLocationIds.length
      ? canonicalBatches
      : canonicalBatches.filter(batch => progressLocationIds.includes(String(batch.locationId || '')))
  .map(batch => ({
    ...batch,
    // A missing accepted snapshot must remain invalid; prevent projection
    // fallback to an unscoped Order quantity.
    lines: Array.isArray(batch.lines) ? batch.lines.map(line => ({
      ...line, orderedQuantity: line.orderedQuantity == null ? '' : line.orderedQuantity,
    })) : batch.lines,
  }));
  const workspaceOrders = courierMode
    ? orders.filter(order => {
      const assignment = canonicalDeliveryAssignment(order);
      return !!assignment && String(assignment.courier_user_id || '') === courierId;
    })
    : orders;
  const contextualLogisticsRoles = Array.isArray(config.contextualRoles) ? config.contextualRoles : [];
  const organizationWideProgress = ['owner', 'manager'].includes(workspaceRole)
    || contextualLogisticsRoles.some(grant =>
      ['logistics_manager', 'logistics_dispatcher', 'logistics_viewer'].includes(String(grant.role || '').toLowerCase())
      && String(grant.scopeType || '').toUpperCase() === 'ORGANIZATION'
    );
  const progressLocationIds = [...new Set([
    ...(config.locationId ? [String(config.locationId)] : []),
    ...contextualLogisticsRoles
      .filter(grant => ['logistics_manager', 'logistics_dispatcher', 'logistics_viewer'].includes(String(grant.role || '').toLowerCase())
        && String(grant.scopeType || '').toUpperCase() === 'LOCATION')
      .map(grant => String(grant.scopeId || '')).filter(Boolean),
  ])];
  const visibleBatchOrderIds = new Set(visibleBatches.map(batch => String(batch.serverOrderId || '')).filter(Boolean));
  const progressOrders = courierMode ? []
    : organizationWideProgress ? orders
      : progressLocationIds.length
        ? orders.filter(order => progressLocationIds.includes(String(order.location_id || order.locationId || '')))
        : orders.filter(order => visibleBatchOrderIds.has(String(order.server_order_id || '')));
  const workspace = buildLogisticsOperationalWorkspaceProjection({
    orders: workspaceOrders,
    assignments: visibleAssignments,
    batches: visibleBatches,
    progressOrders,
  });
  const rawPhysicalBatchProgress = workspace.batch_progress || null;
  const progressLineByKey = new Map((rawPhysicalBatchProgress?.order_lines || [])
    .map(line => [`${line.orderId}::${line.orderLineId}`, line]));
  const physicalBatchProgress = rawPhysicalBatchProgress ? {
    ...rawPhysicalBatchProgress,
    batches: rawPhysicalBatchProgress.batches.map(batch => ({
      ...batch,
      lines: batch.lines.map(line => {
        const acceptedLine = progressLineByKey.get(`${batch.serverOrderId}::${line.orderLineId}`);
        return acceptedLine?.status === 'UNKNOWN_OR_INCONSISTENT'
          ? { ...line, state: 'UNKNOWN_OR_INCONSISTENT' } : line;
      }),
    })),
  } : null;
  const physicalProgressCounts = Object.fromEntries([
    'DELIVERED_VERIFIED', 'PARTIALLY_DELIVERED', 'IN_PROGRESS',
    'ALLOCATED', 'NOT_ALLOCATED', 'UNKNOWN_OR_INCONSISTENT',
  ].map(status => [status, (physicalBatchProgress?.order_lines || [])
    .filter(line => line.status === status).length]));
  const visibleBatchLineProgress = (physicalBatchProgress?.batches || []).flatMap(batch => batch.lines || []);
  const visibleBatchLineCounts = Object.fromEntries([
    'DELIVERED_VERIFIED', 'PARTIALLY_DELIVERED', 'IN_PROGRESS', 'ALLOCATED',
    'NOT_ALLOCATED', 'UNKNOWN_OR_INCONSISTENT', 'EXCEPTION',
  ].map(status => [status, visibleBatchLineProgress.filter(line => line.state === status).length]));
  const physicalProgressSummary = physicalBatchProgress
    ? courierMode
      ? `<section class="logistics-workspace-summary" data-fulfillment-batch-progress="1" style="margin-bottom:10px;">
          <div class="logistics-meta"><strong>Assigned batch line evidence</strong> · ${visibleBatchLineProgress.length} lines in your visible batches</div>
          <div class="logistics-meta" data-progress-status="DELIVERED_VERIFIED">Verified delivered: ${visibleBatchLineCounts.DELIVERED_VERIFIED}</div>
          <div class="logistics-meta" data-progress-status="IN_PROGRESS">In progress: ${visibleBatchLineCounts.IN_PROGRESS}</div>
          <div class="logistics-meta" data-progress-status="ALLOCATED">Allocated: ${visibleBatchLineCounts.ALLOCATED}</div>
          <div class="logistics-meta" data-progress-status="UNKNOWN_OR_INCONSISTENT">Unknown or inconsistent evidence: ${visibleBatchLineCounts.UNKNOWN_OR_INCONSISTENT}</div>
          <div class="logistics-meta" data-progress-status="EXCEPTION">Exception lines: ${visibleBatchLineCounts.EXCEPTION}</div>
          <div class="logistics-meta">Only your assigned batch lines are shown; this is not an overall Order completion claim.</div>
        </section>`
      : `<section class="logistics-workspace-summary" data-fulfillment-batch-progress="1" style="margin-bottom:10px;">
          <div class="logistics-meta"><strong>Physical delivery progress</strong> · ${physicalBatchProgress.summary.physicalOrderLineCount} accepted Product lines</div>
          <div class="logistics-meta" data-progress-status="DELIVERED_VERIFIED">Verified delivered: ${physicalProgressCounts.DELIVERED_VERIFIED}</div>
          <div class="logistics-meta" data-progress-status="PARTIALLY_DELIVERED">Partially delivered: ${physicalProgressCounts.PARTIALLY_DELIVERED}</div>
          <div class="logistics-meta" data-progress-status="IN_PROGRESS">In progress: ${physicalProgressCounts.IN_PROGRESS}</div>
          <div class="logistics-meta" data-progress-status="ALLOCATED">Allocated: ${physicalProgressCounts.ALLOCATED}</div>
          <div class="logistics-meta" data-progress-status="NOT_ALLOCATED">Not allocated: ${physicalProgressCounts.NOT_ALLOCATED}</div>
          <div class="logistics-meta" data-progress-status="UNKNOWN_OR_INCONSISTENT">Unknown or inconsistent evidence: ${physicalProgressCounts.UNKNOWN_OR_INCONSISTENT}</div>
          <div class="logistics-meta">Physical component progress only; this does not declare overall Order completion.</div>
        </section>`
    : '<div class="logistics-meta" data-fulfillment-batch-progress-unavailable="1">Physical delivery progress is temporarily unavailable; refresh to reconcile the source records.</div>';
  const filteredBatchRecords = logisticsDispatchFilters.status
    ? workspace.batch_records.filter(record => record.execution_status === String(logisticsDispatchFilters.status).toUpperCase())
    : workspace.batch_records;
  const batchCards = filteredBatchRecords
    .map(record => renderFulfillmentBatchCard(record.batch, workspaceRole, courierId))
    .join('');
  const composition = getLogisticsWorkspaceComposition(workspaceRole);
  const representedServerOrders = new Set(pending.concat(done).map(order => String(order.server_order_id || '')).filter(Boolean));
  const assignmentOnly = visibleAssignments.filter(assignment =>
    assignment.server_order_id && !representedServerOrders.has(String(assignment.server_order_id))
  );
  const assignmentOnlyCards = assignmentOnly.map(assignment => {
    const serverOrderId = String(assignment.server_order_id);
    const status = String(assignment.status || 'ASSIGNED').toUpperCase();
    const destination = assignment.dispatch?.destination ?? assignment.destination;
    const destinationLabel = typeof destination === 'string'
      ? destination
      : destination?.address || destination?.details || destination?.label || '';
    const locationLabel = assignment.dispatch?.locationName || assignment.location_name || assignment.location_code || '';
    const scheduledLabel = assignment.dispatch?.scheduledAt || assignment.scheduled_at || '';
    const trackingLabel = assignment.dispatch?.trackingReference || assignment.tracking_reference || '';
    const authRoles = new Set([
      ...(Array.isArray(config.authRoles) ? config.authRoles : []),
      ...(Array.isArray(config.contextualRoles) ? config.contextualRoles.map(role => role.role) : []),
    ]);
    const canDispatch = ['owner', 'manager', 'logistics_manager', 'logistics_dispatcher'].includes(workspaceRole)
      || authRoles.has('owner') || authRoles.has('manager')
      || authRoles.has('logistics_manager') || authRoles.has('logistics_dispatcher');
    const canCourierAct = workspaceRole === 'logistics_courier' || authRoles.has('logistics_courier');
    const dispatchControls = canDispatch
      ? `<select class="delivery-courier-select" data-order-id="${escapeAttr(serverOrderId)}"><option value="">Choose courier…</option></select>
         <button type="button" class="btn-secondary delivery-assign-btn" data-order-id="${escapeAttr(serverOrderId)}">Reassign</button>`
      : '';
    const courierControls = canCourierAct
      ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;">
          ${status === 'ASSIGNED' ? `<button type="button" class="btn-secondary delivery-action-btn" data-action="ACCEPTED" data-order-id="${escapeAttr(serverOrderId)}">Accept</button>` : ''}
          ${status === 'ACCEPTED' ? `<button type="button" class="btn-secondary delivery-action-btn" data-action="OUT_FOR_DELIVERY" data-order-id="${escapeAttr(serverOrderId)}">Start delivery</button>` : ''}
          ${status === 'OUT_FOR_DELIVERY' ? `<input class="delivery-proof-input" data-order-id="${escapeAttr(serverOrderId)}" placeholder="Proof / reference" style="max-width:150px;"><button type="button" class="btn-secondary delivery-action-btn" data-action="DELIVERED" data-order-id="${escapeAttr(serverOrderId)}">Complete</button>` : ''}
        </div>`
      : '';
    return `<article class="logistics-card" data-assignment-only="1">
      <div class="logistics-top"><strong>Order ${escapeHtml(serverOrderId)}</strong><span class="logistics-status">${escapeHtml(status.replaceAll('_', ' '))}</span></div>
      <div class="logistics-meta">Order details are not currently loaded. Assignment status remains canonical.</div>
      ${destinationLabel ? `<div class="logistics-meta">${escapeHtml(destinationLabel)}</div>` : ''}
      ${locationLabel ? `<div class="logistics-meta">Location: ${escapeHtml(locationLabel)}</div>` : ''}
      ${scheduledLabel ? `<div class="logistics-meta">Scheduled: ${escapeHtml(scheduledLabel)}</div>` : ''}
      ${trackingLabel ? `<div class="logistics-meta">Tracking: ${escapeHtml(trackingLabel)}</div>` : ''}
      ${assignment.courier_name ? `<div class="logistics-meta">Courier: ${escapeHtml(assignment.courier_name)}</div>` : ''}
      ${dispatchControls ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;">${dispatchControls}</div>` : ''}
      ${courierControls}
    </article>`;
  }).join('');
  let html = renderWorkspaceModeHeader(workspaceRole, visibleAssignments, visibleBatches)
    + (courierMode ? '' : filterBar)
    + renderDeliveryWorkloadSummary(visibleAssignments, visibleBatches);
  html += logisticsSchedulingWorkspaceShell();
  if (composition.views.some(view => view.id === 'tracking')) {
    html += renderOperationalWorkspaceSummary(workspace, composition.views.map(view => view.id), workspaceRole !== 'logistics_courier');
  }
  html += physicalProgressSummary;
  if (batchCards) {
    html += `<div class="settings-section-label">Delivery batch execution</div>` + batchCards;
  } else if (batchOnlyFilter) {
    html += `<div class="logistics-empty">No delivery batches match the selected status.</div>`;
  }
  if (pending.length > 0) {
    html += `<div class="settings-section-label">${t('whPendingFulfillment')}</div>` + pending.map(renderCard).join('');
  }
  if (done.length > 0) {
    html += `<div class="settings-section-label">${t('whCompletedFulfillment')}</div>` + done.map(renderCard).join('');
  }
  if (assignmentOnlyCards) {
    html += `<div class="settings-section-label">Delivery assignments</div>` + assignmentOnlyCards;
  }
  if (pending.length === 0 && done.length === 0 && assignmentOnly.length === 0 && !batchCards && !workspace.tracking.length) {
    html += `<div class="empty">${t('whNoLogisticsOrders')}</div>`;
  }
  list.innerHTML = html;
  mountLogisticsSchedulingWorkspace(list);

  const statusFilter = list.querySelector('#logistics-status-filter');
  const courierFilter = list.querySelector('#logistics-courier-filter');
  if (statusFilter) statusFilter.value = logisticsDispatchFilters.status;
  if (courierFilter) courierFilter.value = logisticsDispatchFilters.courierUserId;
  if (list.dataset.dispatchFiltersBound !== '1') {
    list.dataset.dispatchFiltersBound = '1';
    list.addEventListener('click', async (event) => {
      if (event.target.closest('#logistics-refresh')) {
        await refreshLogisticsWorkspaceData(logisticsDispatchFilters);
        return;
      }
      if (event.target.closest('#logistics-filter-apply')) {
        logisticsDispatchFilters = {
          status: list.querySelector('#logistics-status-filter')?.value || '',
          courierUserId: list.querySelector('#logistics-courier-filter')?.value || '',
        };
        await refreshLogisticsWorkspaceData(logisticsDispatchFilters);
        return;
      }
      if (event.target.closest('#logistics-filter-clear')) {
        logisticsDispatchFilters = { status: '', courierUserId: '' };
        await refreshLogisticsWorkspaceData(logisticsDispatchFilters);
      }
    });
  }

  if (list.dataset.deliveryHandlersBound !== '1') {
    list.dataset.deliveryHandlersBound = '1';
    list.addEventListener('click', async (event) => {
      const dismissBtn = event.target.closest('.delivery-sync-dismiss-btn');
      const assignBtn = event.target.closest('.delivery-assign-btn');
      const actionBtn = event.target.closest('.delivery-action-btn');
      try {
        if (dismissBtn) {
          dismissDeliveryAssignmentCommandFailure(dismissBtn.dataset.commandId);
          renderLogistics();
          return;
        }
        if (assignBtn) {
          assignBtn.disabled = true;
          const batchId = assignBtn.dataset.batchId || '';
          if (batchId) {
            const batch = fulfillmentBatches.find(item => String(item.id) === String(batchId));
            const select = list.querySelector(`.delivery-courier-select[data-batch-id="${CSS.escape(batchId)}"]`);
            if (!batch || !select?.value) return;
            const assignment = batch.logisticsAssignment || null;
            const assignmentStatus = String(assignment?.status || '').toUpperCase();
            const executionStatus = String(batch.executionStatus || 'UNASSIGNED').toUpperCase();
            if (assignment && executionStatus === 'FAILED') {
              const reasonInput = list.querySelector(`.delivery-reassign-reason[data-batch-id="${CSS.escape(batchId)}"]`);
              const reason = reasonInput?.value?.trim();
              if (!reason) { alert('A reason is required to resolve a failed batch assignment.'); return; }
              await transitionDeliveryAssignmentForBatch(batch, 'REASSIGN_EXCEPTION', {
                courierUserId: select.value,
                reason,
                expectedVersion: Number(assignment.version),
              });
            } else if (assignment && !['CANCELLED', 'REASSIGNED'].includes(assignmentStatus)) {
              await transitionDeliveryAssignmentForBatch(batch, 'REASSIGNED', {
                courierUserId: select.value,
                expectedVersion: Number(assignment.version),
              });
            } else {
              await assignDeliveryCourierForBatch(batch, select.value);
            }
            await refreshFulfillmentBatches({ locationId: config.locationId || null, courierUserId: logisticsDispatchFilters.courierUserId || '', skipOutboxFlush: true });
          } else {
            const order = orders.find(o => String(o.id) === String(assignBtn.dataset.orderId))
              || orders.find(o => String(o.server_order_id) === String(assignBtn.dataset.orderId))
              || { id: String(assignBtn.dataset.orderId), server_order_id: String(assignBtn.dataset.orderId) };
            const select = list.querySelector(`.delivery-courier-select[data-order-id="${CSS.escape(assignBtn.dataset.orderId)}"]`);
            if (!order || !select?.value) return;
            const currentAssignment = canonicalDeliveryAssignment(order);
            if (currentAssignment) {
              await transitionDeliveryAssignmentForOrder(order, 'REASSIGNED', {
                targetCourierUserId: select.value,
                idempotencyKey: `delivery:${order.server_order_id}:reassign:${select.value}`,
              });
            } else {
              await assignDeliveryCourierForOrder(order, select.value);
            }
          }
        } else if (actionBtn) {
          const batchId = actionBtn.dataset.batchId || '';
          if (batchId) {
            const batch = fulfillmentBatches.find(item => String(item.id) === String(batchId));
            const assignment = batch?.logisticsAssignment;
            if (!batch || !assignment) return;
            const proofInput = list.querySelector(`.delivery-proof-input[data-batch-id="${CSS.escape(batchId)}"]`);
            const proofReference = proofInput?.value?.trim();
            if (actionBtn.dataset.action === 'DELIVERED' && !proofReference) { alert('Delivery proof is required.'); return; }
            actionBtn.disabled = true;
            const payload = { expectedVersion: Number(assignment.version) };
            if (actionBtn.dataset.action === 'DELIVERED') {
              payload.proof = { type: 'reference', reference: proofReference };
            }
            await transitionDeliveryAssignmentForBatch(batch, actionBtn.dataset.action, payload);
            await refreshFulfillmentBatches({ locationId: config.locationId || null, executionStatus: logisticsDispatchFilters.status || '', courierUserId: logisticsDispatchFilters.courierUserId || '', skipOutboxFlush: true });
          } else {
            const order = orders.find(o => String(o.id) === String(actionBtn.dataset.orderId))
              || orders.find(o => String(o.server_order_id) === String(actionBtn.dataset.orderId))
              || { id: String(actionBtn.dataset.orderId), server_order_id: String(actionBtn.dataset.orderId) };
            if (!order) return;
            const input = list.querySelector(`.delivery-proof-input[data-order-id="${CSS.escape(actionBtn.dataset.orderId)}"]`);
            const proof = input?.value?.trim();
            if (actionBtn.dataset.action === 'DELIVERED' && !proof) { alert('Delivery proof is required.'); return; }
            actionBtn.disabled = true;
            await transitionDeliveryAssignmentForOrder(order, actionBtn.dataset.action, { proof });
          }
        }
      } catch (error) {
        alert(error.message || 'Delivery action failed.');
      } finally {
        renderLogistics();
      }
    });
  }

  listLogisticsStaff().then(memberships => {
    const allCourierOptions = memberships.filter(m =>
      Array.isArray(m.contextualRoles) && m.contextualRoles.some(r => r.role === 'logistics_courier')
    );
    const courierFilterEl = list.querySelector('#logistics-courier-filter');
    if (courierFilterEl) {
      const current = courierFilterEl.value;
      courierFilterEl.innerHTML = '<option value="">All couriers</option>' + allCourierOptions.map(m =>
        `<option value="${escapeAttr(m.userId)}">${escapeHtml(m.displayName || m.userId)}</option>`
      ).join('');
      courierFilterEl.value = current;
    }
    const couriers = memberships.filter(m =>
      Array.isArray(m.contextualRoles) && m.contextualRoles.some(r => {
        if (r.role !== 'logistics_courier') return false;
        if (String(r.scopeType || '').toUpperCase() !== 'LOCATION') return true;
        return !r.scopeId || !config.locationId || String(r.scopeId) === String(config.locationId);
      })
    );
    list.querySelectorAll('.delivery-courier-select').forEach(select => {
      couriers.forEach(m => {
        const option = document.createElement('option');
        option.value = m.userId;
        option.textContent = m.displayName || m.userId;
        select.appendChild(option);
      });
    });
  }).catch(() => {});
}
