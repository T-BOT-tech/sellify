import { config, currentStaff } from '../state.js';
import { hasPermission } from '../auth/permissions.js';
import { escapeHtml, escapeAttr } from '../utils/index.js';
import { showToast } from '../ui/toast.js';

let serverConfig = null;
let draftTiers = [];
let draftAssignments = [];
let businessCustomers = [];
let customerLoadError = '';
let bound = false;

function endpoint(path) {
  return (config.syncUrl || window.location.origin).replace(/\/$/, '') + path;
}

function canManage() {
  return Boolean(config.chatId && config.sessionToken
    && hasPermission(currentStaff?.role || config.tenantRole || config.role || 'owner', 'b2b:pricing:manage'));
}

async function request(path, options = {}) {
  const token = String(config.sessionToken || '');
  const response = await fetch(endpoint(path), {
    ...options,
    headers: {
      Authorization: 'Bearer ' + token,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body?.error?.message || 'Pricing request failed (' + response.status + ')');
    error.status = response.status;
    error.code = body?.error?.code || '';
    throw error;
  }
  return body;
}

function tierName(tierId) {
  return draftTiers.find(tier => String(tier.id) === String(tierId))?.name || 'Unknown tier';
}

function customerName(customerId) {
  const customer = businessCustomers.find(item => String(item.id) === String(customerId));
  return customer?.name || customer?.business_name || customer?.displayName || ('Customer ' + customerId);
}

function renderTierRows() {
  const list = document.getElementById('serverPricingTiers');
  if (!list) return;
  list.innerHTML = draftTiers.length ? draftTiers.map((tier, index) =>
    '<div class="paymethod-row" data-server-tier-row="' + index + '" style="align-items:center; gap:8px; flex-wrap:wrap;">'
      + '<input aria-label="Tier name" data-server-tier-name="' + index + '" value="' + escapeAttr(tier.name) + '" maxlength="80" style="flex:1; min-width:110px; margin:0;">'
      + '<label style="display:flex; align-items:center; gap:4px; white-space:nowrap;">'
      + '<input aria-label="Discount percentage" data-server-tier-discount="' + index + '" type="number" min="0" max="100" step="0.01" value="' + escapeAttr(tier.discountPct) + '" style="width:76px; margin:0;">% off</label>'
      + '<button type="button" class="btn-secondary" data-server-tier-update="' + index + '" style="width:auto; padding:6px 9px;">Apply</button>'
      + '<button type="button" class="pm-remove" data-server-tier-remove="' + index + '" title="Remove tier">Remove</button>'
      + '</div>'
  ).join('') : '<div class="hint">No server pricing tiers configured. Add a tier to begin.</div>';

  const select = document.getElementById('serverPricingAssignmentTier');
  if (select) {
    const selected = select.value;
    select.innerHTML = '<option value="">Select server pricing tier…</option>' + draftTiers.map(tier =>
      '<option value="' + escapeAttr(tier.id) + '">' + escapeHtml(tier.name) + ' (' + escapeHtml(tier.discountPct) + '% off)</option>'
    ).join('');
    if (draftTiers.some(tier => String(tier.id) === String(selected))) select.value = selected;
  }
}

function renderAssignmentCustomerOptions() {
  const select = document.getElementById('serverPricingAssignmentCustomer');
  if (!select) return;
  const selected = select.value;
  const assigned = new Set(draftAssignments.map(item => String(item.customerId)));
  select.innerHTML = '<option value="">Select canonical business Customer…</option>' + businessCustomers.map(customer => {
    const id = String(customer.id);
    const assignedTier = draftAssignments.find(item => String(item.customerId) === id);
    const label = customer.name || customer.business_name || customer.displayName || id;
    return '<option value="' + escapeAttr(id) + '">' + escapeHtml(label)
      + (assignedTier ? ' — currently ' + escapeHtml(tierName(assignedTier.pricingTierId)) : '') + '</option>';
  }).join('');
  if (businessCustomers.some(customer => String(customer.id) === String(selected))) select.value = selected;
  select.disabled = !canManage() || !businessCustomers.length;
}

function renderAssignments() {
  const list = document.getElementById('serverPricingAssignments');
  if (!list) return;
  list.innerHTML = draftAssignments.length ? draftAssignments.map((assignment, index) => {
    const known = businessCustomers.some(customer => String(customer.id) === String(assignment.customerId));
    return '<div class="paymethod-row" data-server-assignment-row="' + index + '" style="align-items:center; gap:8px; flex-wrap:wrap;">'
      + '<span class="pm-name" style="flex:1; min-width:120px;">' + escapeHtml(customerName(assignment.customerId))
      + (known ? '' : ' · not in active Customer list') + '</span>'
      + '<select aria-label="Assigned pricing tier" data-server-assignment-tier="' + index + '" style="width:auto; min-width:130px;">'
      + draftTiers.map(tier => '<option value="' + escapeAttr(tier.id) + '"'
        + (String(tier.id) === String(assignment.pricingTierId) ? ' selected' : '') + '>'
        + escapeHtml(tier.name) + ' (' + escapeHtml(tier.discountPct) + '%)</option>').join('')
      + '</select>'
      + '<button type="button" class="pm-remove" data-server-assignment-remove="' + index + '" title="Remove assignment">Remove</button>'
      + '</div>';
  }).join('') : '<div class="hint">No canonical business Customers are assigned to a server tier.</div>';
  renderAssignmentCustomerOptions();
}

function renderStatus(message = '') {
  const status = document.getElementById('serverPricingConfigVersion');
  if (!status) return;
  if (message) status.textContent = message;
  else if (serverConfig) status.textContent = 'Server pricing configuration version ' + serverConfig.rowVersion
    + '. Changes remain drafts until saved; server validation and audit apply on save.';
  const save = document.getElementById('serverPricingSave');
  if (save) save.disabled = !canManage() || !serverConfig;
  const add = document.getElementById('serverPricingTierAdd');
  if (add) add.disabled = !canManage() || !serverConfig;
  const assign = document.getElementById('serverPricingAssign');
  if (assign) assign.disabled = !canManage() || !serverConfig || !businessCustomers.length || !draftTiers.length;
}

function renderAll() {
  renderTierRows();
  renderAssignments();
  renderStatus(customerLoadError ? 'Server configuration version ' + serverConfig.rowVersion
    + '. Customer list unavailable: ' + customerLoadError + ' Existing assignments are preserved; reload to retry.' : '');
}

export async function loadServerPricingTierManagement() {
  const root = document.getElementById('serverPricingTierManager');
  if (!root) return;
  if (!canManage()) {
    renderStatus('Sign in with B2B pricing management permission to manage server tiers and Customer assignments.');
    return;
  }
  const tenantId = String(config.chatId);
  const token = String(config.sessionToken);
  root.dataset.loading = 'true';
  try {
    const results = await Promise.allSettled([
      request('/tenants/' + encodeURIComponent(tenantId) + '/b2b/pricing-config'),
      request('/tenants/' + encodeURIComponent(tenantId) + '/customers?status=active&limit=200'),
    ]);
    if (String(config.chatId || '') !== tenantId || String(config.sessionToken || '') !== token) return;
    if (results[0].status === 'rejected') throw results[0].reason;
    serverConfig = results[0].value.pricingConfiguration;
    if (!serverConfig || !Number.isInteger(serverConfig.rowVersion)) throw new Error('Server pricing configuration is incomplete.');
    draftTiers = Array.isArray(serverConfig.pricingTiers) ? serverConfig.pricingTiers.map(tier => ({ ...tier })) : [];
    draftAssignments = Array.isArray(serverConfig.customerTierAssignments)
      ? serverConfig.customerTierAssignments.map(item => ({ ...item })) : [];
    if (results[1].status === 'fulfilled') {
      const customers = Array.isArray(results[1].value.customers) ? results[1].value.customers : [];
      businessCustomers = customers.filter(customer =>
        String(customer?.customerType || customer?.customer_type || '').toLowerCase() === 'business'
        && String(customer?.status || 'active').toLowerCase() === 'active'
      );
      customerLoadError = '';
    } else {
      businessCustomers = [];
      customerLoadError = results[1].reason?.message || 'Could not load canonical business Customers.';
    }
    root.dataset.loading = 'false';
    renderAll();
  } catch (error) {
    root.dataset.loading = 'false';
    renderStatus(error.message || 'Could not load server pricing tiers.');
  }
}

function addTier() {
  if (!canManage() || !serverConfig) return;
  const nameInput = document.getElementById('serverPricingTierName');
  const discountInput = document.getElementById('serverPricingTierDiscount');
  const name = String(nameInput?.value || '').trim();
  const rawDiscount = String(discountInput?.value || '').trim();
  const discountPct = Number(rawDiscount);
  if (!name || !rawDiscount || !Number.isFinite(discountPct) || discountPct < 0 || discountPct > 100) {
    showToast('Enter a tier name and a discount from 0 to 100%.');
    return;
  }
  if (draftTiers.some(tier => String(tier.name || '').trim().toLowerCase() === name.toLowerCase())) {
    showToast('A server pricing tier with that name already exists.');
    return;
  }
  const baseId = 'tier_' + name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 36);
  let id = baseId || 'tier';
  let suffix = 2;
  while (draftTiers.some(tier => String(tier.id) === id)) id = baseId + '_' + suffix++;
  draftTiers.push({ id, name, discountPct, status: 'active', displayOrder: draftTiers.length });
  if (nameInput) nameInput.value = '';
  if (discountInput) discountInput.value = '';
  renderAll();
}

function applyTierEdit(index) {
  const tier = draftTiers[index];
  if (!tier || !canManage()) return;
  const name = String(document.querySelector('[data-server-tier-name="' + index + '"]')?.value || '').trim();
  const rawDiscount = String(document.querySelector('[data-server-tier-discount="' + index + '"]')?.value || '').trim();
  const discountPct = Number(rawDiscount);
  if (!name || !rawDiscount || !Number.isFinite(discountPct) || discountPct < 0 || discountPct > 100) {
    showToast('Enter a tier name and a discount from 0 to 100%.');
    return;
  }
  if (draftTiers.some((item, i) => i !== index && String(item.name || '').trim().toLowerCase() === name.toLowerCase())) {
    showToast('A server pricing tier with that name already exists.');
    return;
  }
  draftTiers[index] = { ...tier, name, discountPct };
  renderAll();
}

function removeTier(index) {
  const tier = draftTiers[index];
  if (!tier || !canManage()) return;
  if (draftAssignments.some(item => String(item.pricingTierId) === String(tier.id))) {
    showToast('Reassign or remove every Customer assignment before removing this tier.');
    return;
  }
  draftTiers.splice(index, 1);
  draftTiers = draftTiers.map((item, displayOrder) => ({ ...item, displayOrder }));
  renderAll();
}

function assignCustomer() {
  if (!canManage() || !serverConfig) return;
  const customerId = document.getElementById('serverPricingAssignmentCustomer')?.value || '';
  const pricingTierId = document.getElementById('serverPricingAssignmentTier')?.value || '';
  if (!customerId || !pricingTierId) {
    showToast('Select a canonical business Customer and a server pricing tier.');
    return;
  }
  if (!businessCustomers.some(customer => String(customer.id) === String(customerId))) {
    showToast('Choose a Customer from the active canonical business Customer list.');
    return;
  }
  const existing = draftAssignments.findIndex(item => String(item.customerId) === String(customerId));
  const assignment = { customerId: String(customerId), pricingTierId: String(pricingTierId) };
  if (existing >= 0) draftAssignments[existing] = assignment;
  else draftAssignments.push(assignment);
  const customer = document.getElementById('serverPricingAssignmentCustomer');
  if (customer) customer.value = '';
  renderAll();
}

function saveAssignmentsTierChange(index) {
  const assignment = draftAssignments[index];
  const select = document.querySelector('[data-server-assignment-tier="' + index + '"]');
  if (!assignment || !select) return;
  assignment.pricingTierId = select.value;
}

export async function saveServerPricingTierManagement() {
  if (!canManage() || !serverConfig) return;
  const legacyRules = (serverConfig.volumeDiscountRules || []).filter(rule => !rule.productId || !rule.unitCode);
  if (legacyRules.length) {
    showToast('This configuration contains legacy volume rules without Product/unit scope. Review and resolve them in the Product/unit volume pricing editor, then reload before saving tiers. No existing rules will be retired here.');
    return;
  }
  if (customerLoadError && draftAssignments.length) {
    showToast('Customer list is unavailable. Reload before saving so existing assignments can be verified.');
    return;
  }
  for (const assignment of draftAssignments) {
    if (!draftTiers.some(tier => String(tier.id) === String(assignment.pricingTierId))) {
      showToast('Every Customer assignment must reference an existing server pricing tier.');
      return;
    }
  }
  const tenantId = String(config.chatId);
  const token = String(config.sessionToken);
  const button = document.getElementById('serverPricingSave');
  if (button) button.disabled = true;
  try {
    const saved = await request('/tenants/' + encodeURIComponent(tenantId) + '/b2b/pricing-config', {
      method: 'PUT',
      body: JSON.stringify({
        expectedVersion: serverConfig.rowVersion,
        volumeDiscountsEnabled: Boolean(serverConfig.volumeDiscountsEnabled),
        pricingTiers: draftTiers.map((tier, displayOrder) => ({
          ...tier, id: String(tier.id), name: String(tier.name).trim(),
          discountPct: Number(tier.discountPct), status: String(tier.status || 'active'), displayOrder,
        })),
        volumeDiscountRules: Array.isArray(serverConfig.volumeDiscountRules) ? serverConfig.volumeDiscountRules : [],
        customerTierAssignments: draftAssignments.map(item => ({
          customerId: String(item.customerId), pricingTierId: String(item.pricingTierId),
        })),
      }),
    });
    if (String(config.chatId || '') !== tenantId || String(config.sessionToken || '') !== token) return;
    serverConfig = saved.pricingConfiguration;
    draftTiers = (serverConfig.pricingTiers || []).map(tier => ({ ...tier }));
    draftAssignments = (serverConfig.customerTierAssignments || []).map(item => ({ ...item }));
    renderAll();
    showToast('Server pricing tiers and canonical Customer assignments saved (version ' + serverConfig.rowVersion + ').');
  } catch (error) {
    if (error.status === 409 || error.code === 'PRICING_CONFIG_VERSION_CONFLICT') {
      showToast('Server pricing changed since it was loaded. Reload and reconcile the latest configuration before saving. No overwrite was made.');
      renderStatus('Version conflict. Your draft is not saved. Reload the server configuration before reconciling.');
    } else {
      showToast(error.message || 'Could not save server pricing tiers. Reload and review before retrying.');
    }
  } finally {
    if (button && String(config.chatId || '') === tenantId && String(config.sessionToken || '') === token) {
      button.disabled = false;
    }
  }
}

export function bindServerPricingTierManagerUI() {
  const root = document.getElementById('serverPricingTierManager');
  if (!root || bound) return;
  bound = true;
  root.addEventListener('click', event => {
    const add = event.target.closest('#serverPricingTierAdd');
    if (add) return addTier();
    const apply = event.target.closest('[data-server-tier-update]');
    if (apply) return applyTierEdit(Number(apply.dataset.serverTierUpdate));
    const removeTierButton = event.target.closest('[data-server-tier-remove]');
    if (removeTierButton) return removeTier(Number(removeTierButton.dataset.serverTierRemove));
    const assign = event.target.closest('#serverPricingAssign');
    if (assign) return assignCustomer();
    const removeAssignment = event.target.closest('[data-server-assignment-remove]');
    if (removeAssignment) {
      const index = Number(removeAssignment.dataset.serverAssignmentRemove);
      if (Number.isInteger(index) && index >= 0 && index < draftAssignments.length) {
        draftAssignments.splice(index, 1);
        renderAll();
      }
    }
  });
  root.addEventListener('change', event => {
    const select = event.target.closest('[data-server-assignment-tier]');
    if (select) saveAssignmentsTierChange(Number(select.dataset.serverAssignmentTier));
  });
  document.getElementById('serverPricingSave')?.addEventListener('click', saveServerPricingTierManagement);
  document.getElementById('serverPricingReload')?.addEventListener('click', loadServerPricingTierManagement);
  loadServerPricingTierManagement();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bindServerPricingTierManagerUI, { once: true });
} else {
  bindServerPricingTierManagerUI();
}
