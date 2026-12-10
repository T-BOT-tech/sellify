// b2b/ui.js
// Phase 6 extraction (see modularization plan §5): wholesale/B2B UI — the
// Order-tab account picker, the Accounts tab (list + add/edit modal), and
// the Settings-tab pricing-tier/volume-discount renderers — moved out of
// main.js unchanged.
//
// NOTE on the `../main.js` import below: switchTab, renderProducts,
// showToast, and t all still live in main.js (or are re-exported through
// it) at this phase. Importing them back from main.js creates a harmless
// circular import, the same temporary pattern storage/json.js established —
// see that file for the fuller explanation.
import { escapeHtml, escapeAttr, uid } from '../utils/index.js';
import { config, b2bAccounts, setB2bAccounts, pricingTiers, volumeDiscountTiers, currentStaff } from '../state.js';
import { hasPermission } from '../auth/permissions.js';
import {
  selectedB2BAccountId, setSelectedB2BAccountId, isWholesaleEnabled,
  getB2BAccountById, saveB2BAccounts
} from './accounts.js';
import {
  getPricingTierById, savePricingTiers, saveVolumeDiscountTiers, refreshServerB2BPricingSnapshot
} from './pricing.js';
// Phase 8 fix (see modularization plan §5, Phase 8): these used to come
// from '../main.js', which only re-exported them from their real owning
// module. That made main.js and every feature file that needed a toast,
// a translation, or a render call import each other in a cycle. Now
// imported directly from source, so main.js only imports feature code —
// nothing imports main.js back except window-bridge.js.
import { renderProducts } from '../products/render.js';
import { t } from '../ui/i18n.js';
import { switchTab } from '../ui/tabs.js';
import { showToast } from '../ui/toast.js';
import { renderPurchaseOrders, bindPurchaseOrderUI } from './purchase-orders.js';
import { renderCreditTerms, bindCreditTermsUI } from './credit-terms.js';
import { renderReceivables, bindReceivableUI } from './accounts-receivable.js';
import { renderInvoices, bindInvoiceUI } from './invoices.js';
import { renderQuotes, bindQuoteUI } from './quotes.js';
import { renderCustomerPricingPanel } from './customer-pricing.js';
import { bindServerVolumePricingUI } from './volume-pricing.js';

export function applyWholesaleUI() {
  const enabled = isWholesaleEnabled();
  const navBtn = document.getElementById('navAccounts');
  if (navBtn) navBtn.style.display = enabled ? '' : 'none';

  const activeAccounts = document.getElementById('tab-accounts');
  if (!enabled && activeAccounts && activeAccounts.style.display === 'block') {
    switchTab('order');
  }
  renderOrderAccountSelect();
}

export function renderOrderAccountSelect() {
  const sel = document.getElementById('orderAccountSelect');
  if (!sel) return;
  if (!isWholesaleEnabled() || b2bAccounts.length === 0) {
    sel.style.display = 'none';
    setSelectedB2BAccountId(null);
    const status = document.getElementById('b2bPricingSnapshotStatus');
    if (status) status.textContent = '';
    return;
  }
  sel.style.display = 'block';
  sel.innerHTML = `<option value="">${t('orderAccountNone')}</option>` +
    b2bAccounts.map(a => {
      const tier = getPricingTierById(a.pricing_tier_id);
      const tierLabel = tier ? ` — ${tier.name} (${tier.discountPct}% off)` : '';
      return `<option value="${a.id}" ${a.id === selectedB2BAccountId ? 'selected' : ''}>${escapeHtml(a.business_name)}${escapeHtml(tierLabel)}</option>`;
    }).join('');
  if (!selectedB2BAccountId) {
    const status = document.getElementById('b2bPricingSnapshotStatus');
    if (status) status.textContent = '';
  }
}

export function onOrderAccountChange(val) {
  setSelectedB2BAccountId(val || null);
  renderProducts();
  const status = document.getElementById('b2bPricingSnapshotStatus');
  const account = getB2BAccountById(val);
  if (!account?.customer_id) {
    if (status) status.textContent = account
      ? 'No canonical business customer link. Local prices are provisional and server sync may require review.'
      : '';
    return;
  }
  if (status) status.textContent = 'Refreshing canonical server pricing…';
  refreshServerB2BPricingSnapshot(account.customer_id, { force: true }).then(snapshot => {
    if (String(selectedB2BAccountId || '') !== String(val || '')) return;
    if (status) status.textContent = snapshot
      ? (snapshot.offlineFallback ? 'Using cached server pricing snapshot v' : 'Server pricing snapshot v')
        + snapshot.pricingConfigRowVersion + (snapshot.offlineFallback
          ? ' (offline; server verifies again on sync).'
          : ' loaded; server verifies again on sync.')
      : 'Server pricing snapshot unavailable. Local prices are provisional.';
    renderProducts();
  }).catch(() => {
    if (String(selectedB2BAccountId || '') !== String(val || '')) return;
    if (status) status.textContent = 'Server pricing unavailable. Local prices are provisional and may require review at sync.';
  });
}

export function renderAccountTierOptions(selectEl, selectedTierId) {
  if (!selectEl) return;
  selectEl.innerHTML = `<option value="">${t('retailTierName')}</option>` +
    pricingTiers.map(tier => `<option value="${tier.id}" ${tier.id === selectedTierId ? 'selected' : ''}>${escapeHtml(tier.name)} (${tier.discountPct}% off)</option>`).join('');
}

export function renderAccounts() {
  const list = document.getElementById('accountsList');
  if (!list) return;
  if (b2bAccounts.length === 0) {
    list.innerHTML = `<div class="empty">No B2B accounts yet. Tap "+ Add account" to create one.</div>`;
    renderPurchaseOrders();
    renderCreditTerms();
    renderReceivables();
    renderInvoices();
    renderQuotes();
    return;
  }
  list.innerHTML = b2bAccounts.map(a => {
    const tier = getPricingTierById(a.pricing_tier_id);
    const tierLabel = tier ? `${escapeHtml(tier.name)} · ${tier.discountPct}% off` : t('retailTierName');
    return `
    <div class="table-card account-card">
      <div class="account-name">${escapeHtml(a.business_name)}</div>
      ${a.contact_name ? `<div class="account-contact">${escapeHtml(a.contact_name)}${a.phone ? ' · ' + escapeHtml(a.phone) : ''}</div>` : (a.phone ? `<div class="account-contact">${escapeHtml(a.phone)}</div>` : '')}
      <div class="account-tier-badge">${tierLabel}</div>
      ${a.customer_id ? '<div class="hint">Linked to canonical business customer</div>' : '<div class="hint">No canonical customer linked</div>'}
      ${a.notes ? `<div class="account-notes" title="${escapeAttr(a.notes)}">${escapeHtml(a.notes)}</div>` : ''}
      <div class="table-actions">
        <button type="button" class="table-edit" onclick="openAccountModal('edit', '${a.id}')">${t('edit')}</button>
        <button type="button" class="table-remove" onclick="removeAccount('${a.id}')">${t('remove')}</button>
      </div>
    </div>`;
  }).join('');
  renderPurchaseOrders();
  renderCreditTerms();
  renderReceivables();
  renderInvoices();
  renderQuotes();
  renderCustomerPricingPanel();
}

let accountModalEditingId = null;
let accountCustomerOptionsReady = false;
let accountCustomerLookupSequence = 0;

async function loadCanonicalBusinessCustomerOptions(selectedCustomerId = '') {
  const select = document.getElementById('accountEditCanonicalCustomer');
  if (!select) return;
  const lookupSequence = ++accountCustomerLookupSequence;
  const tenantId = String(config.chatId || '');
  const token = String(config.sessionToken || '');
  if (!tenantId || !token) {
    select.innerHTML = '<option value="">Sign in to link a canonical customer</option>';
    select.disabled = true;
    return;
  }
  select.disabled = true;
  select.innerHTML = '<option value="">Loading business customers…</option>';
  try {
    const base = (config.syncUrl || window.location.origin).replace(/\/$/, '');
    const response = await fetch(base + '/tenants/' + encodeURIComponent(tenantId) + '/customers?status=active&limit=200', {
      headers: { Authorization: 'Bearer ' + token },
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data?.error?.message || 'Could not load business customers');
    if (lookupSequence !== accountCustomerLookupSequence
      || String(config.chatId || '') !== tenantId || String(config.sessionToken || '') !== token) return;
    const linkedElsewhere = new Set(b2bAccounts
      .filter(account => account.id !== accountModalEditingId && account.customer_id)
      .map(account => String(account.customer_id)));
    const customers = (Array.isArray(data.customers) ? data.customers : []).filter(customer =>
      String(customer?.customerType || customer?.customer_type || '').toLowerCase() === 'business'
      && String(customer?.status || 'active').toLowerCase() === 'active'
    );
    const availableCustomers = customers
      .filter(customer => !linkedElsewhere.has(String(customer.id)) || String(customer.id) === String(selectedCustomerId));
    const selectedExists = availableCustomers.some(customer => String(customer.id) === String(selectedCustomerId));
    select.innerHTML = '<option value="">Not linked</option>' + availableCustomers
      .map(customer => '<option value="' + escapeAttr(customer.id) + '">' +
        escapeHtml(customer.name || customer.business_name || customer.id) + '</option>').join('') +
      (selectedCustomerId && !selectedExists
        ? '<option value="' + escapeAttr(selectedCustomerId) + '">Existing link — not in active customer list</option>'
        : '');
    select.value = selectedCustomerId || '';
    select.disabled = false;
    accountCustomerOptionsReady = true;
  } catch (error) {
    if (lookupSequence !== accountCustomerLookupSequence
      || String(config.chatId || '') !== tenantId || String(config.sessionToken || '') !== token) return;
    select.innerHTML = '<option value="">Customer link unavailable — existing link will be preserved</option>';
    select.disabled = true;
    showToast(error.message || 'Could not load business customers');
  }
}

export function openAccountModal(mode, accountId) {
  accountModalEditingId = mode === 'edit' ? accountId : null;
  const account = accountModalEditingId ? getB2BAccountById(accountModalEditingId) : null;
  document.getElementById('accountEditModalTitle').textContent = mode === 'edit' ? t('edit') + ': ' + (account ? account.business_name : '') : t('addAccount');
  document.getElementById('accountEditBusinessName').value = account ? account.business_name : '';
  document.getElementById('accountEditContactName').value = account ? (account.contact_name || '') : '';
  document.getElementById('accountEditPhone').value = account ? (account.phone || '') : '';
  document.getElementById('accountEditNotes').value = account ? (account.notes || '') : '';
  renderAccountTierOptions(document.getElementById('accountEditTier'), account ? account.pricing_tier_id : '');
  accountCustomerOptionsReady = false;
  const customerSelect = document.getElementById('accountEditCanonicalCustomer');
  if (customerSelect) { customerSelect.disabled = true; customerSelect.innerHTML = '<option value="">Loading business customers…</option>'; }
  document.getElementById('accountEditModal').style.display = 'flex';
  loadCanonicalBusinessCustomerOptions(account ? account.customer_id : '');
}

export function closeAccountModal() {
  accountCustomerLookupSequence += 1;
  document.getElementById('accountEditModal').style.display = 'none';
  accountModalEditingId = null;
}

// Phase 3 fix (see modularization plan §5, Phase 3): B2B account CRUD and
// pricing/volume-discount settings had no permission gate — grouped under
// a new b2b:manage permission (manager+), same treatment as
// paymethods:manage for payment methods.
export function saveAccountModal() {
  if (!hasPermission(currentStaff ? currentStaff.role : 'owner', 'b2b:manage')) return;
  const businessName = document.getElementById('accountEditBusinessName').value.trim();
  if (!businessName) { showToast(t('validNamePrice')); return; }
  const contactName = document.getElementById('accountEditContactName').value.trim();
  const phone = document.getElementById('accountEditPhone').value.trim();
  const notes = document.getElementById('accountEditNotes').value.trim();
  const tierId = document.getElementById('accountEditTier').value || undefined;
  const existingAccount = accountModalEditingId ? getB2BAccountById(accountModalEditingId) : null;
  const customerSelect = document.getElementById('accountEditCanonicalCustomer');
  const canonicalCustomerId = accountCustomerOptionsReady
    ? (customerSelect?.value || null)
    : (existingAccount?.customer_id || null);
  const duplicateCanonicalLink = canonicalCustomerId && b2bAccounts.some(account =>
    account.id !== accountModalEditingId && String(account.customer_id || '') === String(canonicalCustomerId)
  );
  if (duplicateCanonicalLink && String(existingAccount?.customer_id || '') !== String(canonicalCustomerId)) {
    showToast('This canonical business customer is already linked to another B2B account');
    return;
  }

  if (accountModalEditingId) {
    setB2bAccounts(b2bAccounts.map(a => a.id === accountModalEditingId
      ? { ...a, business_name: businessName, contact_name: contactName || undefined, phone: phone || undefined, notes: notes || undefined, pricing_tier_id: tierId, customer_id: canonicalCustomerId }
      : a));
  } else {
    b2bAccounts.push({
      id: uid(),
      business_name: businessName,
      contact_name: contactName || undefined,
      phone: phone || undefined,
      notes: notes || undefined,
      pricing_tier_id: tierId,
      customer_id: canonicalCustomerId,
      created_at: Date.now()
    });
  }
  saveB2BAccounts();
  renderAccounts();
  renderOrderAccountSelect();
  if (selectedB2BAccountId === accountModalEditingId) onOrderAccountChange(selectedB2BAccountId);
  closeAccountModal();
}

export function removeAccount(accountId) {
  if (!hasPermission(currentStaff ? currentStaff.role : 'owner', 'b2b:manage')) return;
  if (!confirm(t('confirmDeleteAccount'))) return;
  setB2bAccounts(b2bAccounts.filter(a => a.id !== accountId));
  saveB2BAccounts();
  if (selectedB2BAccountId === accountId) setSelectedB2BAccountId(null);
  renderAccounts();
  renderOrderAccountSelect();
  showToast(t('accountDeleted'));
}

// ---------- Wholesale / B2B: pricing tier settings ----------
async function initializeServerB2BPricingTiers() {
  if (!config.sessionToken || !config.chatId
    || !hasPermission(currentStaff?.role || config.tenantRole || config.role || 'owner', 'b2b:pricing:manage')) {
    showToast('Sign in with B2B pricing management permission to initialize server pricing');
    return;
  }
  const tenantId = String(config.chatId);
  const token = String(config.sessionToken);
  const base = (config.syncUrl || window.location.origin).replace(/\/$/, '');
  const endpoint = base + '/tenants/' + encodeURIComponent(tenantId) + '/b2b/pricing-config';
  const button = document.getElementById('b2bPricingConfigInitialize');
  if (button) button.disabled = true;
  try {
    const read = await fetch(endpoint, { headers: { Authorization: 'Bearer ' + token } });
    const readData = await read.json().catch(() => ({}));
    if (!read.ok) throw new Error(readData?.error?.message || 'Could not read server pricing configuration');
    if (String(config.chatId || '') !== tenantId || String(config.sessionToken || '') !== token) return;
    const remote = readData.pricingConfiguration;
    if (!remote || !Number.isInteger(remote.rowVersion)) {
      throw new Error('Server pricing configuration response is incomplete; no local data was changed');
    }
    const remoteHasData = remote.volumeDiscountsEnabled
      || (Array.isArray(remote.pricingTiers) && remote.pricingTiers.length > 0)
      || (Array.isArray(remote.volumeDiscountRules) && remote.volumeDiscountRules.length > 0)
      || (Array.isArray(remote.customerTierAssignments) && remote.customerTierAssignments.length > 0);
    if (remote.rowVersion !== 0 || remoteHasData) {
      showToast('Server pricing already contains configuration. No overwrite was attempted.');
      return;
    }

    const tierIds = new Set(pricingTiers.map(tier => String(tier.id)));
    const assignmentCustomerIds = new Set();
    const assignments = [];
    for (const account of b2bAccounts) {
      if (!account.customer_id || !account.pricing_tier_id || !tierIds.has(String(account.pricing_tier_id))) continue;
      const customerId = String(account.customer_id);
      if (assignmentCustomerIds.has(customerId)) {
        throw new Error('Multiple local B2B accounts link to the same canonical Customer. Resolve the duplicate mapping before initializing server pricing.');
      }
      assignmentCustomerIds.add(customerId);
      assignments.push({ customerId, pricingTierId: String(account.pricing_tier_id) });
    }
    const payload = {
      expectedVersion: remote.rowVersion,
      volumeDiscountsEnabled: false,
      pricingTiers: pricingTiers.map((tier, displayOrder) => ({
        id: String(tier.id), name: String(tier.name), discountPct: Number(tier.discountPct), displayOrder,
      })),
      // Legacy quantity breaks are global and lack Product/unit scope. Do not
      // activate them on the server until the unit-aware rule contract exists.
      volumeDiscountRules: [],
      customerTierAssignments: assignments,
    };
    const write = await fetch(endpoint, {
      method: 'PUT',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const writeData = await write.json().catch(() => ({}));
    if (!write.ok) {
      if (write.status === 409) throw new Error('Server pricing changed during initialization. Reload the settings and review before retrying.');
      throw new Error(writeData?.error?.message || 'Could not initialize server pricing');
    }
    if (String(config.chatId || '') !== tenantId || String(config.sessionToken || '') !== token) return;
    const saved = writeData.pricingConfiguration;
    showToast('Server tier pricing initialized (version ' + (saved?.rowVersion ?? 'saved') + '). ' +
      assignments.length + ' linked customer assignments added. Local quantity breaks were preserved for the unit-aware migration.');
  } catch (error) {
    showToast(error.message || 'Could not initialize server pricing');
  } finally {
    if (button && String(config.chatId || '') === tenantId && String(config.sessionToken || '') === token) {
      button.disabled = false;
    }
  }
}

function renderServerPricingInitializationControl(container) {
  let button = document.getElementById('b2bPricingConfigInitialize');
  if (!button) {
    const wrapper = document.createElement('div');
    wrapper.className = 'hint';
    wrapper.style.marginTop = '10px';
    wrapper.innerHTML = '<button id="b2bPricingConfigInitialize" type="button" class="btn-secondary" style="width:auto;padding:8px 12px;">Initialize server tier pricing</button><div class="hint">Only initializes an empty server configuration. Existing server pricing is never overwritten. Legacy quantity breaks remain local until Product/unit scope is supported.</div>';
    container.insertAdjacentElement('afterend', wrapper);
    button = wrapper.querySelector('#b2bPricingConfigInitialize');
    button.addEventListener('click', initializeServerB2BPricingTiers);
  }
  button.disabled = !config.sessionToken || !config.chatId
    || !hasPermission(currentStaff?.role || config.tenantRole || config.role || 'owner', 'b2b:pricing:manage');
}

export function renderPricingTiersSettings() {
  const container = document.getElementById('pricingTiersList');
  if (!container) return;
  renderServerPricingInitializationControl(container);
  if (pricingTiers.length === 0) {
    container.innerHTML = `<div class="hint">No tiers yet — add one below (e.g. "Wholesale", 15% off).</div>`;
    return;
  }
  container.innerHTML = pricingTiers.map((tier, idx) => `
    <div class="paymethod-row">
      <span class="pm-name">${escapeHtml(tier.name)} — ${tier.discountPct}% off</span>
      <button type="button" class="pm-remove" onclick="removePricingTier(${idx})" title="Remove"><svg class="icon icon-sm"><use href="#i-close"/></svg></button>
    </div>
  `).join('');
}

export function addPricingTier() {
  if (!hasPermission(currentStaff ? currentStaff.role : 'owner', 'b2b:manage')) return;
  const nameInput = document.getElementById('newTierName');
  const discInput = document.getElementById('newTierDiscount');
  const name = nameInput.value.trim();
  const discountPct = Math.max(0, Math.min(100, parseFloat(discInput.value) || 0));
  if (!name) return;
  pricingTiers.push({ id: 'tier_' + name.toLowerCase().replace(/\s+/g, '_') + '_' + Date.now(), name, discountPct });
  savePricingTiers();
  nameInput.value = '';
  discInput.value = '';
  renderPricingTiersSettings();
}

export function removePricingTier(idx) {
  if (!hasPermission(currentStaff ? currentStaff.role : 'owner', 'b2b:manage')) return;
  const tier = pricingTiers[idx];
  if (!tier) return;
  const inUse = b2bAccounts.some(a => a.pricing_tier_id === tier.id);
  pricingTiers.splice(idx, 1);
  savePricingTiers();
  renderPricingTiersSettings();
  if (inUse) showToast(t('tierInUseWarning'));
}

export function onWholesaleToggle(checked) {
  document.getElementById('wholesaleTierSection').style.display = checked ? 'block' : 'none';
}

// ---------- Volume discounts: settings ----------
export function renderVolumeDiscountSettings() {
  const container = document.getElementById('volumeDiscountList');
  if (!container) return;
  const legacyNotice = '<div class="hint" role="note">Legacy rules below are global quantity thresholds without Product or unit scope. They are preserved locally and are not eligible for server-side Product/unit pricing until explicitly reviewed and recreated with a canonical Product and matching unit.</div>';
  if (volumeDiscountTiers.length === 0) {
    container.innerHTML = legacyNotice + `<div class="hint">No legacy quantity breaks yet.</div>`;
    return;
  }
  const sorted = [...volumeDiscountTiers].sort((a, b) => a.minQty - b.minQty);
  container.innerHTML = legacyNotice + sorted.map(tier => {
    const idx = volumeDiscountTiers.indexOf(tier);
    return `
    <div class="paymethod-row">
      <span class="pm-name">${tier.minQty}+ units — ${tier.discountPct}% off</span>
      <button type="button" class="pm-remove" onclick="removeVolumeDiscountTier(${idx})" title="Remove"><svg class="icon icon-sm"><use href="#i-close"/></svg></button>
    </div>`;
  }).join('');
}

export function addVolumeDiscountTier() {
  if (!hasPermission(currentStaff ? currentStaff.role : 'owner', 'b2b:manage')) return;
  const qtyInput = document.getElementById('newVolMinQty');
  const discInput = document.getElementById('newVolDiscount');
  const minQty = Math.max(1, parseInt(qtyInput.value, 10) || 0);
  const discountPct = Math.max(0, Math.min(100, parseFloat(discInput.value) || 0));
  if (!minQty || !discountPct) return;
  volumeDiscountTiers.push({ id: 'vd_' + minQty + '_' + Date.now(), minQty, discountPct });
  saveVolumeDiscountTiers();
  qtyInput.value = '';
  discInput.value = '';
  renderVolumeDiscountSettings();
}

export function removeVolumeDiscountTier(idx) {
  if (!hasPermission(currentStaff ? currentStaff.role : 'owner', 'b2b:manage')) return;
  volumeDiscountTiers.splice(idx, 1);
  saveVolumeDiscountTiers();
  renderVolumeDiscountSettings();
}

export function onVolumeDiscountToggle(checked) {
  document.getElementById('volumeDiscountSection').style.display = checked ? 'block' : 'none';
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { bindPurchaseOrderUI(); bindCreditTermsUI(); bindReceivableUI(); bindInvoiceUI(); bindQuoteUI(); bindServerVolumePricingUI(); }, { once: true }); else { bindPurchaseOrderUI(); bindCreditTermsUI(); bindReceivableUI(); bindInvoiceUI(); bindQuoteUI(); }
