import { config, currentStaff } from '../state.js';
import { hasPermission } from '../auth/permissions.js';
import { escapeHtml } from '../utils/index.js';
import { formatMoney } from '../utils/money.js';

let catalogProducts = [];
let publishedOfferings = [];

function baseUrl() {
  return (config.syncUrl || window.location.origin).replace(/\/$/, '');
}

function headers() {
  return {
    'Content-Type': 'application/json',
    ...(config.sessionToken ? { Authorization: `Bearer ${config.sessionToken}` } : {}),
  };
}

async function request(path, options = {}) {
  const res = await fetch(`${baseUrl()}${path}`, {
    ...options,
    headers: { ...headers(), ...(options.headers || {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error?.message || `Request failed (${res.status})`);
  return body;
}

function canView() {
  return Boolean(config.chatId && config.sessionToken && hasPermission(currentStaff?.role || 'owner', 'b2b:quotes:view'));
}

function canManage() {
  return Boolean(config.chatId && config.sessionToken && hasPermission(currentStaff?.role || 'owner', 'b2b:quotes:manage'));
}

function currentPublishedVersion(offering) {
  return (offering?.versions || []).find(version =>
    version.status === 'PUBLISHED' && version.isCurrentPublished
  ) || null;
}

function applyQuoteSourceMode() {
  const mode = document.getElementById('b2bQuoteSourceMode')?.value || 'CATALOG';
  const catalogMode = mode !== 'OFFERING';
  const productField = document.getElementById('b2bQuoteProductField');
  const quantityField = document.getElementById('b2bQuoteQuantityField');
  const offeringField = document.getElementById('b2bQuoteOfferingField');
  const componentsField = document.getElementById('b2bQuoteOfferingComponents');
  if (productField) productField.style.display = catalogMode ? '' : 'none';
  if (quantityField) quantityField.style.display = catalogMode ? '' : 'none';
  if (offeringField) offeringField.style.display = catalogMode ? 'none' : '';
  if (componentsField) componentsField.style.display = catalogMode ? 'none' : '';
}

function renderOfferingComponents(offering) {
  const container = document.getElementById('b2bQuoteOfferingComponents');
  if (!container) return;
  const version = currentPublishedVersion(offering);
  if (!version) {
    container.innerHTML = '<div class="empty">This Offering has no current published version.</div>';
    return;
  }
  const groups = new Map((version.groups || []).map(group => [String(group.groupKey), group]));
  const components = version.components || [];
  const html = components.map((component, index) => {
    const key = String(component.componentKey);
    const mode = String(component.selectionMode || 'REQUIRED').toUpperCase();
    const group = groups.get(String(component.selectionGroupKey || ''));
    let selectionControl = '<span class="sync-note">Required</span>';
    if (mode === 'OPTIONAL') {
      selectionControl = `<label><input type="checkbox" data-quote-component-select data-component-key="${escapeHtml(key)}" value="${escapeHtml(key)}"> Include</label>`;
    } else if (mode === 'ALTERNATIVE') {
      const isSingleChoice = Number(group?.maxSelect || 1) === 1;
      selectionControl = `<label><input type="${isSingleChoice ? 'radio' : 'checkbox'}" name="b2bQuoteGroup_${escapeHtml(String(component.selectionGroupKey || ''))}" data-quote-component-select data-component-key="${escapeHtml(key)}" value="${escapeHtml(key)}"> Choose</label>`;
    }
    const quantityControl = component.quantityMode === 'SELECTABLE'
      ? `<div style="margin-top:6px;"><label>Quantity <input type="number" min="${escapeHtml(String(component.minQuantity ?? component.defaultQuantity))}" max="${escapeHtml(String(component.maxQuantity ?? component.defaultQuantity))}" step="${escapeHtml(String(component.quantityStep ?? '1'))}" value="${escapeHtml(String(component.defaultQuantity))}" data-quote-component-quantity data-component-key="${escapeHtml(key)}" style="width:120px;"></label></div>`
      : `<div class="sync-note" style="margin-top:4px;">Quantity: ${escapeHtml(String(component.defaultQuantity))} ${escapeHtml(String(component.unit || ''))}</div>`;
    const treatment = component.priceTreatment === 'DISPLAY_ONLY'
      ? 'Informational only — not charged'
      : component.priceTreatment === 'INCLUDED'
        ? (version.pricingMode === 'FIXED_BUNDLE'
          ? 'Included in the fixed bundle base price'
          : version.includedComponentPolicy === 'ZERO_INCREMENTAL'
            ? 'Included — no additional charge under the published Offering policy'
            : 'Included — explicit server pricing policy required')
        : version.pricingMode === 'FIXED_BUNDLE'
          ? 'Separately priced add-on — server evaluated'
          : 'Chargeable — evaluated by server pricing';
    return `<div class="table-card" style="padding:10px;margin:6px 0;">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
        <strong>${escapeHtml(String(component.catalogItemName || key))}</strong>
        ${selectionControl}
      </div>
      <div class="sync-note">${escapeHtml(key)} · ${escapeHtml(String(component.itemType || 'product'))} · ${escapeHtml(treatment)}</div>
      ${quantityControl}
    </div>`;
  }).join('');
  const freshness = version.catalogValidation?.isFresh
    ? '<div class="sync-note">Published Catalog references are current.</div>'
    : `<div class="empty">Catalog validation required: ${escapeHtml((version.catalogValidation?.reasonCodes || []).map(item => item.code || item).join(', ') || 'stale Catalog reference')}</div>`;
  const pricingSummary = version.pricingMode === 'FIXED_BUNDLE'
    ? '<div class="sync-note">Fixed bundle base price: ' + escapeHtml(version.fixedBundleCurrency || '') + ' ' + escapeHtml(version.fixedBundlePrice || '') + ' per Offering selection. Selected CHARGEABLE components are additional server-priced add-ons.</div>'
    : '<div class="sync-note">Component-sum pricing: CHARGEABLE components are evaluated individually.</div>';
  container.innerHTML = '<div style="grid-column:1/-1;"><strong>' + escapeHtml(version.name || offering.name || 'Offering') + ' · v' + Number(version.versionNumber) + '</strong>' + freshness + pricingSummary + '</div>' + html;
}

export async function loadQuoteFormOptions() {
  const customerSelect = document.getElementById('b2bQuoteCustomer');
  const productSelect = document.getElementById('b2bQuoteProduct');
  if (!customerSelect || !productSelect || !canManage()) return;
  try {
    const [customerData, catalogData] = await Promise.all([
      request(`/tenants/${encodeURIComponent(config.chatId)}/customers?status=active&limit=200`),
      request(`/catalog/${encodeURIComponent(config.chatId)}`),
    ]);
    const customers = (customerData.customers || []).filter(c => String(c.customerType || '').toLowerCase() === 'business');
    catalogProducts = catalogData.products || [];
    customerSelect.innerHTML = '<option value="">Select business customer…</option>' +
      customers.map(c => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name || c.id)}</option>`).join('');
    productSelect.innerHTML = '<option value="">Select product…</option>' +
      catalogProducts.map(p => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name || p.id)} · ${escapeHtml(String(p.currency || ''))} ${Number(p.price ?? p.priceMinor ?? 0).toLocaleString()}</option>`).join('');

    const sourceMode = document.getElementById('b2bQuoteSourceMode');
    const offeringSelect = document.getElementById('b2bQuoteOffering');
    const offeringOption = sourceMode?.querySelector('option[value="OFFERING"]');
    const canViewOfferings = hasPermission(currentStaff?.role || 'owner', 'b2b:offerings:view');
    publishedOfferings = [];
    if (canViewOfferings) {
      try {
        const data = await request(`/tenants/${encodeURIComponent(config.chatId)}/offerings?status=PUBLISHED&limit=100`);
        publishedOfferings = (data.offerings || []).filter(offering =>
          String(offering.status).toUpperCase() === 'PUBLISHED' && currentPublishedVersion(offering)
        );
      } catch {
        publishedOfferings = [];
      }
    }
    if (offeringOption) offeringOption.disabled = publishedOfferings.length === 0;
    if (offeringSelect) {
      offeringSelect.innerHTML = '<option value="">Select published Offering…</option>' +
        publishedOfferings.map(offering => {
          const version = currentPublishedVersion(offering);
          return `<option value="${escapeHtml(offering.id)}">${escapeHtml(version?.name || offering.id)} · v${Number(version?.versionNumber || 0)}</option>`;
        }).join('');
    }
    if (!publishedOfferings.length && sourceMode?.value === 'OFFERING') sourceMode.value = 'CATALOG';
    applyQuoteSourceMode();
    const selectedProduct = catalogProducts.find(product => String(product.id) === String(productSelect.value));
    updateQuoteQuantityStep(selectedProduct);
  } catch (error) {
    customerSelect.innerHTML = '<option value="">Could not load quote options</option>';
    productSelect.innerHTML = '<option value="">Could not load products</option>';
    throw error;
  }
}

function updateQuoteQuantityStep(product) {
  const input = document.getElementById('b2bQuoteQuantity');
  if (!input) return;
  const precision = Math.max(0, Math.min(6, Number(product?.quantity_precision ?? product?.quantityPrecision ?? 0)));
  const step = precision ? '0.' + '0'.repeat(precision - 1) + '1' : '1';
  input.min = step;
  input.step = step;
}

function collectOfferingComponentSelection(offering) {
  const version = currentPublishedVersion(offering);
  if (!version) throw new Error('Select an Offering with a current published version.');
  return (version.components || []).filter(component => {
    if (component.selectionMode === 'REQUIRED') return true;
    const control = Array.from(document.querySelectorAll('[data-quote-component-select]'))
      .find(input => input.dataset.componentKey === String(component.componentKey));
    return Boolean(control?.checked);
  }).map(component => {
    const selection = { componentKey: component.componentKey };
    if (component.quantityMode === 'SELECTABLE') {
      const quantityInput = Array.from(document.querySelectorAll('[data-quote-component-quantity]'))
        .find(input => input.dataset.componentKey === String(component.componentKey));
      selection.quantity = quantityInput?.value || component.defaultQuantity;
    }
    return selection;
  });
}

export async const pendingQuoteCreateKeys = new Map();

function stableQuotePayload(value) {
  if (Array.isArray(value)) return value.map(stableQuotePayload);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort()
      .map(key => [key, stableQuotePayload(value[key])]));
  }
  return value;
}

async function quotePayloadFingerprint(payload) {
  const serialized = JSON.stringify(stableQuotePayload(payload));
  if (globalThis.crypto?.subtle && typeof TextEncoder !== 'undefined') {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(serialized));
    return Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, '0')).join('');
  }
  let hash = 2166136261;
  for (let index = 0; index < serialized.length; index += 1) {
    hash ^= serialized.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv1a-${(hash >>> 0).toString(16)}-${serialized.length}`;
}

async function pendingQuoteCreateKey(payload) {
  const fingerprint = await quotePayloadFingerprint(payload);
  const storageKey = `sellify:b2b-quote-create:${config.chatId}`;
  const mapKey = `${config.chatId}:${fingerprint}`;
  let entries = {};
  try {
    const parsed = JSON.parse(sessionStorage.getItem(storageKey) || '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) entries = parsed;
  } catch {}
  let key = entries[fingerprint] || pendingQuoteCreateKeys.get(mapKey);
  if (!key) {
    key = globalThis.crypto?.randomUUID?.()
      || `quote-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    entries[fingerprint] = key;
    entries = Object.fromEntries(Object.entries(entries).slice(-12));
    pendingQuoteCreateKeys.set(mapKey, key);
    try { sessionStorage.setItem(storageKey, JSON.stringify(entries)); } catch {}
  }
  return { fingerprint, storageKey, mapKey, key };
}

function clearPendingQuoteCreateKey(pending) {
  pendingQuoteCreateKeys.delete(pending.mapKey);
  try {
    const entries = JSON.parse(sessionStorage.getItem(pending.storageKey) || '{}');
    if (entries[pending.fingerprint] === pending.key) {
      delete entries[pending.fingerprint];
      sessionStorage.setItem(pending.storageKey, JSON.stringify(entries));
    }
  } catch {}
}

function createQuoteFromUI() {
  if (!canManage()) return;
  const customerId = document.getElementById('b2bQuoteCustomer')?.value || '';
  const notes = document.getElementById('b2bQuoteNotes')?.value.trim() || '';
  const terms = document.getElementById('b2bQuoteTerms')?.value.trim() || '';
  if (!customerId) throw new Error('Select a business customer.');
  const payload = { customerId, notes, terms };
  const mode = document.getElementById('b2bQuoteSourceMode')?.value || 'CATALOG';
  if (mode === 'OFFERING') {
    const offeringId = document.getElementById('b2bQuoteOffering')?.value || '';
    const offering = publishedOfferings.find(item => String(item.id) === String(offeringId));
    if (!offering) throw new Error('Select a published Offering.');
    const version = currentPublishedVersion(offering);
    payload.offerings = [{
      offeringId: offering.id,
      versionNumber: version.versionNumber,
      components: collectOfferingComponentSelection(offering),
    }];
  } else {
    const productId = document.getElementById('b2bQuoteProduct')?.value || '';
    const quantity = document.getElementById('b2bQuoteQuantity')?.value || '';
    if (!productId || !Number.isFinite(Number(quantity)) || Number(quantity) <= 0) {
      throw new Error('Select a Catalog item and enter a positive quantity.');
    }
    payload.items = [{ productId, quantity }];
  }
  const pending = await pendingQuoteCreateKey(payload);
  await request(`/tenants/${encodeURIComponent(config.chatId)}/b2b/quotes`, {
    method: 'POST',
    headers: { 'Idempotency-Key': pending.key },
    body: JSON.stringify(payload),
  });
  clearPendingQuoteCreateKey(pending);
  document.getElementById('b2bQuoteQuantity').value = '1';
  document.getElementById('b2bQuoteNotes').value = '';
  document.getElementById('b2bQuoteTerms').value = '';
  if (mode === 'OFFERING') {
    document.getElementById('b2bQuoteOffering').value = '';
    document.getElementById('b2bQuoteOfferingComponents').innerHTML = '';
    document.getElementById('b2bQuoteSourceMode').value = 'CATALOG';
    applyQuoteSourceMode();
  }
  await renderQuotes();
}

function transitionButtons(quote) {
  if (!canManage()) return '';
  const actions = [];
  if (quote.status === 'DRAFT') {
    actions.push(`<button type="button" data-quote-action="SENT" data-quote-id="${escapeHtml(quote.id)}">Send</button>`);
    actions.push(`<button type="button" class="table-remove" data-quote-action="CANCELLED" data-quote-id="${escapeHtml(quote.id)}">Cancel</button>`);
  } else if (quote.status === 'SENT') {
    actions.push(`<button type="button" data-quote-action="ACCEPTED" data-quote-id="${escapeHtml(quote.id)}">Accept</button>`);
    actions.push(`<button type="button" data-quote-action="REJECTED" data-quote-id="${escapeHtml(quote.id)}">Reject</button>`);
    actions.push(`<button type="button" class="table-remove" data-quote-action="CANCELLED" data-quote-id="${escapeHtml(quote.id)}">Cancel</button>`);
  } else if (quote.status === 'ACCEPTED' && quote.orderConversion?.orderId) {
    actions.push(`<span>Seller Order created: ${escapeHtml(String(quote.orderConversion.orderId))}</span>`);
  } else if (quote.status === 'ACCEPTED') {
    actions.push(`<button type="button" data-quote-convert data-quote-id="${escapeHtml(quote.id)}">Create seller Order</button>`);
  }
  return actions.length ? `<div class="table-actions">${actions.join('')}</div>` : '';
}

export async function renderQuotes() {
  const list = document.getElementById('b2bQuotesList');
  if (!list) return;
  if (!canView()) {
    list.innerHTML = '<div class="empty">B2B quote access is not available for this role.</div>';
    return;
  }
  list.innerHTML = '<div class="empty">Loading quotes…</div>';
  try {
    const data = await request(`/tenants/${encodeURIComponent(config.chatId)}/b2b/quotes?limit=100`);
    const quotes = data.quotes || [];
    if (!quotes.length) {
      list.innerHTML = '<div class="empty">No quotes yet.</div>';
      return;
    }
    list.innerHTML = quotes.map(q => {
      const items = (q.items || []).map(item => {
        const source = item.offeringName
          ? `${item.offeringName} v${Number(item.offeringVersionNumber)} · ${item.offeringComponentKey || item.description}`
          : (item.description || item.productId);
        return `${escapeHtml(source)} × ${escapeHtml(item.quantityText || String(Number(item.quantity)))}`;
      }).join(', ');
      const bundlePrices = (q.offeringPricing || []).map(item =>
        'Fixed bundle ' + escapeHtml(item.offeringName || item.offeringId) + ': ' + escapeHtml(item.currency) + ' ' + escapeHtml(formatMoney(item.amountMinor, item.currency))
      ).join(' · ');
      return '<div class="table-card account-card">' +
        '<div class="account-name">' + escapeHtml(q.quoteNumber) + ' · ' + escapeHtml(q.status) + '</div>' +
        '<div class="account-contact">Customer ' + escapeHtml(q.customerId) + ' · ' + escapeHtml(q.currency) + ' ' + Number(q.totalMinor).toLocaleString() + '</div>' +
        '<div class="account-notes">' + (items || 'No items') + (q.validUntil ? ' · Valid until ' + escapeHtml(new Date(q.validUntil).toLocaleDateString()) : '') + '</div>' +
        (bundlePrices ? '<div class="account-notes">' + bundlePrices + '</div>' : '') +
        (q.notes ? '<div class="account-notes">' + escapeHtml(q.notes) + '</div>' : '') +
        transitionButtons(q) +
        '</div>';
    }).join('');
  } catch (error) {
    list.innerHTML = `<div class="empty">${escapeHtml(error.message || 'Could not load quotes.')}</div>`;
  }
}

export function bindQuoteUI() {
  const refresh = document.getElementById('b2bQuoteRefresh');
  const create = document.getElementById('b2bQuoteCreate');
  const list = document.getElementById('b2bQuotesList');
  const sourceMode = document.getElementById('b2bQuoteSourceMode');
  const productSelect = document.getElementById('b2bQuoteProduct');
  const offeringSelect = document.getElementById('b2bQuoteOffering');
  if (refresh) refresh.addEventListener('click', () => renderQuotes());
  if (sourceMode) sourceMode.addEventListener('change', applyQuoteSourceMode);
  if (productSelect) productSelect.addEventListener('change', () => {
    const product = catalogProducts.find(item => String(item.id) === String(productSelect.value));
    updateQuoteQuantityStep(product);
  });
  if (offeringSelect) offeringSelect.addEventListener('change', () => {
    const offering = publishedOfferings.find(item => String(item.id) === String(offeringSelect.value));
    renderOfferingComponents(offering);
  });
  if (create) {
    create.addEventListener('click', () => createQuoteFromUI().catch(error => {
      list?.insertAdjacentHTML('afterbegin', `<div class="empty">${escapeHtml(error.message || 'Quote creation failed.')}</div>`);
    }));
  }
  if (list) {
    list.addEventListener('click', async event => {
      const convertButton = event.target.closest('[data-quote-convert]');
      if (convertButton && canManage()) {
        const quoteId = convertButton.dataset.quoteId;
        const evidenceType = window.prompt(
          'Customer acceptance evidence type: customer_message, telegram_confirmation, recorded_verbal_consent, or signed_confirmation',
          'telegram_confirmation',
        );
        if (evidenceType == null) return;
        const evidenceReference = window.prompt('Recorded customer-acceptance reference (message/document/recording ID). This is an operator attestation, not independently verified proof:');
        if (evidenceReference == null) return;
        if (!window.confirm('Create the seller Commerce Order from this accepted Quote? Payment will remain UNPAID.')) return;
        convertButton.disabled = true;
        try {
          const idempotencyKey = globalThis.crypto?.randomUUID?.()
            || `quote-convert-${quoteId}-${Date.now()}`;
          const result = await request(
            `/tenants/${encodeURIComponent(config.chatId)}/b2b/quotes/${encodeURIComponent(quoteId)}/convert`,
            {
              method: 'POST',
              headers: { 'Idempotency-Key': idempotencyKey },
              body: JSON.stringify({
                acceptanceEvidence: {
                  accepted: true,
                  evidenceType: evidenceType.trim(),
                  evidenceReference: evidenceReference.trim(),
                },
              }),
            },
          );
          const orderId = result?.order?.server_order_id || result?.order?.id || 'created';
          await renderQuotes();
          list.insertAdjacentHTML('afterbegin',
            `<div class="sync-note">Seller Order ${escapeHtml(String(orderId))} created from Quote. Payment status: ${escapeHtml(String(result.paymentState || 'UNPAID'))}.</div>`,
          );
        } catch (error) {
          list.insertAdjacentHTML('afterbegin', `<div class="empty">${escapeHtml(error.message || 'Quote conversion failed.')}</div>`);
          convertButton.disabled = false;
        }
        return;
      }
      const button = event.target.closest('[data-quote-action]');
      if (!button || !canManage()) return;
      try {
        await request(`/tenants/${encodeURIComponent(config.chatId)}/b2b/quotes/${encodeURIComponent(button.dataset.quoteId)}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: button.dataset.quoteAction }),
        });
        await renderQuotes();
      } catch (error) {
        list.insertAdjacentHTML('afterbegin', `<div class="empty">${escapeHtml(error.message || 'Quote update failed.')}</div>`);
      }
    });
  }
  loadQuoteFormOptions().catch(() => {});
}
