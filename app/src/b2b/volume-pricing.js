import { config, currentStaff } from '../state.js';
import { hasPermission } from '../auth/permissions.js';
import { escapeHtml, escapeAttr } from '../utils/index.js';
import { showToast } from '../ui/toast.js';

let catalogProducts = [];
let serverConfig = null;
let draftRules = [];
let legacyServerRuleCount = 0;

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
  if (!response.ok) throw new Error(body?.error?.message || 'Pricing request failed (' + response.status + ')');
  return body;
}

function productLabel(product) {
  return String(product.name || product.title || product.id) + ' · ' + String(product.unit || 'unit')
    + ' · precision ' + Number(product.quantity_precision ?? product.quantityPrecision ?? 0);
}

function productOptions(selected = '') {
  return '<option value="">Select canonical Catalog Product…</option>' + catalogProducts.map(product =>
    '<option value="' + escapeAttr(product.id) + '"' + (String(product.id) === String(selected) ? ' selected' : '') + '>'
      + escapeHtml(productLabel(product)) + '</option>'
  ).join('');
}

function selectedProduct() {
  const id = document.getElementById('serverVolumeProduct')?.value || '';
  return catalogProducts.find(product => String(product.id) === String(id)) || null;
}

function legacyRules() {
  return draftRules.filter(rule => !rule.productId || !rule.unitCode);
}

function renderActivationStatus(unsaved = false) {
  const toggle = document.getElementById('serverVolumeEnabled');
  const status = document.getElementById('serverVolumeActivationStatus');
  if (!status) return;
  const enabled = toggle ? toggle.checked : Boolean(serverConfig?.volumeDiscountsEnabled);
  const persisted = Boolean(serverConfig?.volumeDiscountsEnabled);
  const changed = unsaved && enabled !== persisted;
  status.textContent = (changed ? 'Unsaved change: ' : 'Saved server setting: ')
    + (enabled ? 'enabled. ' : 'disabled. ')
    + 'When enabled, the server applies Product/unit volume rules during B2B Quote creation and verifies B2B POS prices at order sync. '
    + 'Offline POS amounts are not silently rewritten; price mismatches require authorized review.';
}

function renderRules() {
  const list = document.getElementById('serverVolumeRules');
  if (!list) return;
  list.innerHTML = draftRules.length ? draftRules.map((rule, index) => {
    const product = catalogProducts.find(item => String(item.id) === String(rule.productId));
    const value = rule.ruleType === 'FIXED_UNIT_PRICE'
      ? 'Fixed unit price: ' + String(rule.fixedUnitPriceMinor) + ' minor units'
      : String(rule.discountPct) + '% discount';
    return '<div class="paymethod-row"><span class="pm-name">'
      + escapeHtml(product?.name || rule.productId || 'Legacy unscoped rule')
      + ' · ' + escapeHtml(String(rule.minQty)) + ' ' + escapeHtml(rule.unitCode || 'unit')
      + ' · ' + escapeHtml(value) + ' · ' + escapeHtml(rule.status || 'active')
      + '</span><button type="button" class="pm-remove" data-server-volume-remove="' + index
      + '" title="Remove from next saved configuration">Remove</button></div>';
  }).join('') : '<div class="hint">No Product/unit-scoped server volume rules configured.</div>';
  const legacy = legacyRules();
  const notice = document.getElementById('serverVolumeLegacyNotice');
  if (notice) {
    notice.hidden = legacyServerRuleCount === 0;
    notice.textContent = legacyServerRuleCount
      ? legacyServerRuleCount + ' legacy server rule(s) were loaded without Product/unit scope. Remove each legacy row from the draft and explicitly confirm the review below before saving; no Product/unit will be guessed.'
      : '';
  }
  const review = document.getElementById('serverVolumeLegacyReviewWrap');
  if (review) review.hidden = legacyServerRuleCount === 0;
  const reviewInput = document.getElementById('serverVolumeLegacyReview');
  if (reviewInput && legacy.length) reviewInput.checked = false;
  renderActivationStatus();
}

function renderProductOptions() {
  const select = document.getElementById('serverVolumeProduct');
  if (select) select.innerHTML = productOptions(select.value);
}

function quantityFitsProduct(raw, product) {
  const value = String(raw || '').trim();
  if (!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)) return false;
  const precision = Number(product.quantity_precision ?? product.quantityPrecision ?? 0);
  const fraction = (value.split('.')[1] || '').replace(/0+$/, '');
  return Number.isInteger(precision) && precision >= 0 && precision <= 6
    && fraction.length <= precision && Number(value) > 0;
}

export async function loadServerVolumePricing() {
  const root = document.getElementById('serverVolumePricingEditor');
  if (!root) return;
  if (!canManage()) {
    const status = document.getElementById('serverVolumeVersion');
    if (status) status.textContent = 'Sign in with B2B pricing management permission, then select Reload to manage server Product/unit volume rules.';
    return;
  }
  const tenantId = String(config.chatId);
  const token = String(config.sessionToken);
  root.dataset.loading = 'true';
  try {
    const [catalogData, pricingData] = await Promise.all([
      request('/catalog/' + encodeURIComponent(tenantId)),
      request('/tenants/' + encodeURIComponent(tenantId) + '/b2b/pricing-config'),
    ]);
    if (String(config.chatId || '') !== tenantId || String(config.sessionToken || '') !== token) return;
    catalogProducts = (catalogData.products || []).filter(product => product && product.id && product.unit);
    serverConfig = pricingData.pricingConfiguration;
    if (!serverConfig || !Number.isInteger(serverConfig.rowVersion)) throw new Error('Server pricing configuration is incomplete.');
    const enabledToggle = document.getElementById('serverVolumeEnabled');
    if (enabledToggle) enabledToggle.checked = Boolean(serverConfig.volumeDiscountsEnabled);
    draftRules = Array.isArray(serverConfig.volumeDiscountRules) ? serverConfig.volumeDiscountRules.map(rule => ({ ...rule })) : [];
    legacyServerRuleCount = draftRules.filter(rule => !rule.productId || !rule.unitCode).length;
    renderProductOptions();
    renderRules();
    renderActivationStatus();
    root.dataset.loading = 'false';
    const version = document.getElementById('serverVolumeVersion');
    if (version) version.textContent = 'Server configuration version ' + serverConfig.rowVersion;
  } catch (error) {
    root.dataset.loading = 'false';
    root.querySelector('[data-server-volume-error]')?.remove();
    const message = document.createElement('div');
    message.className = 'hint';
    message.dataset.serverVolumeError = 'true';
    message.textContent = error.message || 'Could not load server volume pricing.';
    root.appendChild(message);
  }
}

export function addServerVolumeRule() {
  if (!canManage() || !serverConfig) return;
  const product = selectedProduct();
  const threshold = document.getElementById('serverVolumeThreshold')?.value || '';
  const type = document.getElementById('serverVolumeType')?.value || 'PERCENT_DISCOUNT';
  const amount = document.getElementById('serverVolumeValue')?.value || '';
  const precision = Number(product?.quantity_precision ?? product?.quantityPrecision ?? 0);
  if (!product || !product.unit || !quantityFitsProduct(threshold, product)) {
    showToast('Choose a canonical Product and enter a positive threshold within its quantity precision.');
    return;
  }
  if (type === 'PERCENT_DISCOUNT' && (!Number.isFinite(Number(amount)) || Number(amount) <= 0 || Number(amount) > 100)) {
    showToast('Enter a percentage discount greater than 0 and no more than 100.');
    return;
  }
  if (type === 'FIXED_UNIT_PRICE' && (!Number.isSafeInteger(Number(amount)) || Number(amount) < 0)) {
    showToast('Enter a non-negative integer fixed unit price in currency minor units.');
    return;
  }
  draftRules.push({
    id: 'svd_' + Date.now() + '_' + Math.floor(Math.random() * 1000000),
    productId: String(product.id),
    unitCode: String(product.unit),
    minQty: String(threshold),
    quantityPrecision: precision,
    ruleType: type,
    discountPct: type === 'PERCENT_DISCOUNT' ? Number(amount) : 0,
    fixedUnitPriceMinor: type === 'FIXED_UNIT_PRICE' ? Number(amount) : null,
    status: 'active',
    displayOrder: draftRules.length,
  });
  document.getElementById('serverVolumeThreshold').value = '';
  document.getElementById('serverVolumeValue').value = '';
  renderRules();
}

export async function saveServerVolumePricing() {
  if (!canManage() || !serverConfig) return;
  const tenantId = String(config.chatId);
  const token = String(config.sessionToken);
  const legacy = legacyRules();
  const acknowledge = document.getElementById('serverVolumeLegacyReview')?.checked === true;
  if (legacyServerRuleCount && legacy.length) {
    showToast('Remove all legacy unscoped server rules from the draft before saving; they cannot be assigned to a Product/unit automatically.');
    return;
  }
  if (legacyServerRuleCount && !acknowledge) {
    showToast('Review and explicitly acknowledge the legacy unscoped server rules before replacing this configuration.');
    return;
  }
  const button = document.getElementById('serverVolumeSave');
  if (button) button.disabled = true;
  try {
    const payload = {
      expectedVersion: serverConfig.rowVersion,
      volumeDiscountsEnabled: Boolean(document.getElementById('serverVolumeEnabled')?.checked),
      pricingTiers: serverConfig.pricingTiers || [],
      volumeDiscountRules: draftRules,
      customerTierAssignments: serverConfig.customerTierAssignments || [],
      ...(legacyServerRuleCount ? { acknowledgeLegacyVolumeRuleRetirement: true } : {}),
    };
    const saved = await request('/tenants/' + encodeURIComponent(tenantId) + '/b2b/pricing-config', {
      method: 'PUT', body: JSON.stringify(payload),
    });
    if (String(config.chatId || '') !== tenantId || String(config.sessionToken || '') !== token) return;
    serverConfig = saved.pricingConfiguration;
    const enabledToggle = document.getElementById('serverVolumeEnabled');
    if (enabledToggle) enabledToggle.checked = Boolean(serverConfig.volumeDiscountsEnabled);
    draftRules = (serverConfig.volumeDiscountRules || []).map(rule => ({ ...rule }));
    legacyServerRuleCount = draftRules.filter(rule => !rule.productId || !rule.unitCode).length;
    const review = document.getElementById('serverVolumeLegacyReview');
    if (review) review.checked = false;
    renderRules();
    const version = document.getElementById('serverVolumeVersion');
    if (version) version.textContent = 'Server configuration version ' + serverConfig.rowVersion;
    showToast('Server Product/unit volume pricing saved.');
  } catch (error) {
    showToast(error.message || 'Could not save server volume pricing. Reload and review before retrying.');
  } finally {
    if (button) button.disabled = false;
  }
}

export function bindServerVolumePricingUI() {
  const root = document.getElementById('serverVolumePricingEditor');
  if (!root || root.dataset.bound === 'true') return;
  root.dataset.bound = 'true';
  root.addEventListener('click', event => {
    const remove = event.target.closest('[data-server-volume-remove]');
    if (!remove) return;
    const index = Number(remove.dataset.serverVolumeRemove);
    if (!Number.isInteger(index) || index < 0 || index >= draftRules.length) return;
    draftRules.splice(index, 1);
    renderRules();
  });
  document.getElementById('serverVolumeEnabled')?.addEventListener('change', () => renderActivationStatus(true));
  document.getElementById('serverVolumeType')?.addEventListener('change', event => {
    const label = document.getElementById('serverVolumeValueLabel');
    if (label) label.textContent = event.target.value === 'FIXED_UNIT_PRICE'
      ? 'Fixed unit price (integer minor units)' : 'Discount percentage';
  });
  document.getElementById('serverVolumeAdd')?.addEventListener('click', addServerVolumeRule);
  document.getElementById('serverVolumeSave')?.addEventListener('click', saveServerVolumePricing);
  document.getElementById('serverVolumeReload')?.addEventListener('click', loadServerVolumePricing);
  loadServerVolumePricing();
}
