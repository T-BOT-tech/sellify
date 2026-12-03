import { config, currentStaff } from '../state.js';
import { hasPermission } from '../auth/permissions.js';
import { escapeHtml } from '../utils/index.js';
import { listPayments } from '../payments/client.js';

function baseUrl() { return (config.syncUrl || window.location.origin).replace(/\/$/, ''); }
function headers() { return { 'Content-Type': 'application/json', ...(config.sessionToken ? { Authorization: `Bearer ${config.sessionToken}` } : {}) }; }
async function request(path, options = {}) {
  const res = await fetch(`${baseUrl()}${path}`, { ...options, headers: { ...headers(), ...(options.headers || {}) } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error?.message || `Request failed (${res.status})`);
  return body;
}

export async function renderReceivables() {
  const list = document.getElementById('b2bReceivablesList');
  if (!list || !config.chatId || !config.sessionToken) return;
  if (!hasPermission(currentStaff?.role || 'owner', 'b2b:ar:view')) {
    list.innerHTML = '<div class="empty">Accounts-receivable access is not available for this role.</div>';
    return;
  }
  list.innerHTML = '<div class="empty">Loading receivables…</div>';
  try {
    const data = await request(`/tenants/${encodeURIComponent(config.chatId)}/b2b/receivables?limit=100`);
    const rows = data.receivables || [];
    if (!rows.length) { list.innerHTML = '<div class="empty">No receivables yet.</div>'; return; }

    const canAllocate = hasPermission(currentStaff?.role || 'owner', 'b2b:ar:allocate');
    let eligiblePayments = [];
    let paymentLoadError = null;
    if (canAllocate) {
      try {
        const [verified, reconciled] = await Promise.all([
          listPayments({ state: 'VERIFIED', limit: 100 }),
          listPayments({ state: 'RECONCILED', limit: 100 }),
        ]);
        eligiblePayments = [...verified, ...reconciled].filter(payment =>
          payment?.id &&
          ['VERIFIED', 'RECONCILED'].includes(String(payment.state || '').toUpperCase()) &&
          payment.customerId &&
          payment.currency
        );
      } catch (error) {
        paymentLoadError = error;
      }
    }

    list.innerHTML = rows.map(r => {
      const outstanding = Number(r.outstandingMinor) || 0;
      const isOpen = ['OPEN', 'PARTIAL', 'OVERDUE'].includes(String(r.status || '').toUpperCase()) && outstanding > 0;
      const matchingPayments = eligiblePayments.filter(payment => {
        if (String(payment.customerId) !== String(r.customerId)) return false;
        if (String(payment.currency).toUpperCase() !== String(r.currency).toUpperCase()) return false;
        if (Number(payment.amountMinor) <= 0) return false;
        // Order-backed receivables accept only payments linked to that exact
        // order. PO-backed receivables follow customer credit terms and do not
        // invent an order linkage.
        if (String(r.sourceType).toLowerCase() === 'order' &&
            String(payment.orderId || '') !== String(r.sourceId)) return false;
        return true;
      });
      let allocation = '';
      if (canAllocate && isOpen) {
        if (paymentLoadError) {
          allocation = `<div class="empty">Eligible payments could not be loaded: ${escapeHtml(paymentLoadError.message || 'Payment list unavailable.')}</div>`;
        } else if (!matchingPayments.length) {
          allocation = '<div class="hint">No VERIFIED or RECONCILED payment for this customer and currency is available.</div>';
        } else {
          const options = matchingPayments.map(payment => {
            const label = payment.methodName || payment.providerId || 'Payment';
            const reference = payment.externalReference || payment.id;
            return `<option value="${escapeHtml(payment.id)}">${escapeHtml(label)} · ${escapeHtml(payment.state)} · ${escapeHtml(payment.currency)} ${Number(payment.amountMinor).toLocaleString()} · ${escapeHtml(reference)}</option>`;
          }).join('');
          allocation = `<div class="customer-fields" data-ar-allocation style="margin-top:10px;">
            <select data-ar-payment aria-label="Verified payment" style="min-width:180px;flex:1;">
              <option value="">Select verified payment…</option>${options}
            </select>
            <input data-ar-amount type="number" min="1" step="1" inputmode="numeric" placeholder="Amount (minor units)" aria-label="Allocation amount in minor units">
            <button type="button" class="btn-secondary" data-ar-allocate="${escapeHtml(r.id)}" style="width:auto;padding:8px 12px;">Allocate</button>
          </div>
          <div class="hint">Only verified/reconciled payments for this customer and currency are listed. The server validates remaining payment and receivable balances. Allocation requires an online connection.</div>
          <div class="empty" data-ar-error role="status" aria-live="polite" hidden></div>`;
        }
      }
      return `<div class="table-card account-card" data-ar-card="${escapeHtml(r.id)}">
        <div class="account-name">${escapeHtml(r.status)} · ${escapeHtml(r.currency)} ${outstanding.toLocaleString()} outstanding</div>
        <div class="account-contact">Customer ${escapeHtml(r.customerId)} · Due ${escapeHtml(new Date(r.dueAt).toLocaleDateString())}</div>
        <div class="account-notes">${escapeHtml(r.sourceType)} ${escapeHtml(r.sourceId)} · Original ${Number(r.amountMinor).toLocaleString()}</div>
        ${allocation}
      </div>`;
    }).join('');

    list.querySelectorAll('[data-ar-allocate]').forEach(button => button.addEventListener('click', async () => {
      if (!hasPermission(currentStaff?.role || '', 'b2b:ar:allocate')) return;
      const card = button.closest('[data-ar-card]');
      const paymentId = card?.querySelector('[data-ar-payment]')?.value || '';
      const amountMinor = Number(card?.querySelector('[data-ar-amount]')?.value);
      const errorNode = card?.querySelector('[data-ar-error]');
      if (!paymentId) {
        if (errorNode) { errorNode.hidden = false; errorNode.textContent = 'Select a verified or reconciled payment first.'; }
        return;
      }
      if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
        if (errorNode) { errorNode.hidden = false; errorNode.textContent = 'Enter a positive whole amount in minor units.'; }
        return;
      }
      button.disabled = true;
      button.textContent = 'Allocating…';
      if (errorNode) { errorNode.hidden = true; errorNode.textContent = ''; }
      try {
        await request(`/tenants/${encodeURIComponent(config.chatId)}/b2b/receivables/${encodeURIComponent(button.dataset.arAllocate)}/allocate`, {
          method: 'POST',
          body: JSON.stringify({ paymentId, amountMinor }),
        });
        await renderReceivables();
      } catch (error) {
        button.disabled = false;
        button.textContent = 'Allocate';
        if (errorNode) { errorNode.hidden = false; errorNode.textContent = error.message || 'Payment allocation failed.'; }
      }
    }));
  } catch (error) { list.innerHTML = `<div class="empty">${escapeHtml(error.message || 'Could not load receivables.')}</div>`; }
}

export async function createReceivableFromUI() {
  if (!hasPermission(currentStaff?.role || '', 'b2b:ar:create')) return;
  const sourceId = document.getElementById('b2bArSourceId')?.value.trim() || '';
  const sourceType = document.getElementById('b2bArSourceType')?.value || 'purchase_order';
  if (!sourceId) return;
  await request(`/tenants/${encodeURIComponent(config.chatId)}/b2b/receivables`, { method: 'POST', body: JSON.stringify({ sourceType, sourceId, notes: document.getElementById('b2bArNotes')?.value || '' }) });
  await renderReceivables();
}

export function bindReceivableUI() {
  const refresh = document.getElementById('b2bArRefresh');
  const create = document.getElementById('b2bArCreate');
  const list = document.getElementById('b2bReceivablesList');
  if (refresh) refresh.addEventListener('click', () => renderReceivables());
  if (create) create.addEventListener('click', () => createReceivableFromUI().catch(error => list?.insertAdjacentHTML('afterbegin', `<div class="empty">${escapeHtml(error.message || 'Receivable creation failed.')}</div>`)));
}
