// User-facing Catalog conflict resolution. The dialog is deliberately explicit:
// no local/remote choice is made on the user's behalf for conflicting fields.
import { reconcileCatalogSnapshots, applyCatalogConflictResolutions } from './catalog-reconciliation.js';
import { config, setProducts } from '../state.js';
import { STORAGE_KEYS } from '../constants.js';
import { saveJSONAsync } from '../storage/json.js';
import {
  loadCatalogBaseSnapshotForTenant,
  loadCatalogConflictSessionForTenant,
  persistCatalogConflictSessionForTenant,
  clearCatalogConflictSessionForTenant,
  setCatalogVersion,
  markCatalogDirty,
} from './catalog.js';
import { renderAll } from '../ui/render.js';
import { showToast } from '../ui/toast.js';

let activeSession = null;
let activeResult = null;
let choices = {};

function el(tag, attrs = {}, text = '') {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === 'className') node.className = value;
    else if (key === 'style') node.style.cssText = value;
    else node.setAttribute(key, value);
  }
  if (text) node.textContent = text;
  return node;
}

function ensureDialog() {
  let root = document.getElementById('catalogReconciliationDialog');
  if (root) return root;
  root = el('div', { id: 'catalogReconciliationDialog', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'catalogReconciliationTitle', style: 'display:none;position:fixed;inset:0;z-index:10050;background:rgba(0,0,0,.68);padding:16px;overflow:auto;' });
  const panel = el('section', { style: 'max-width:720px;margin:5vh auto;background:var(--surface,#fff);color:var(--ink,#222);border:1px solid var(--line,#ddd);border-radius:14px;padding:18px;max-height:88vh;overflow:auto;' });
  const title = el('h2', { id: 'catalogReconciliationTitle' }, 'Resolve Catalog changes');
  const summary = el('p', { id: 'catalogReconciliationSummary', role: 'status' });
  const rows = el('div', { id: 'catalogReconciliationRows' });
  const actions = el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:16px;' });
  const apply = el('button', { id: 'catalogReconciliationApply', type: 'button', class: 'btn-primary' }, 'Apply resolved changes');
  apply.addEventListener('click', applyChoices);
  const close = el('button', { type: 'button', class: 'btn-secondary' }, 'Close — keep pending edits');
  close.addEventListener('click', () => { root.style.display = 'none'; });
  actions.append(apply, close); panel.append(title, summary, rows, actions); root.append(panel); document.body.append(root);
  return root;
}

function renderSession() {
  const root = ensureDialog();
  const summary = root.querySelector('#catalogReconciliationSummary');
  const rows = root.querySelector('#catalogReconciliationRows');
  const apply = root.querySelector('#catalogReconciliationApply');
  rows.replaceChildren();
  if (!activeSession || !activeResult) return;
  summary.textContent = `Base version ${activeSession.baseVersion ?? 'unknown'} · Remote version ${activeSession.remoteVersion} · ${activeResult.conflicts.length} unresolved conflict(s). Non-overlapping edits have been merged in the preview.`;
  for (const item of activeResult.conflicts) {
    const card = el('article', { style: 'border:1px solid var(--line,#ddd);border-radius:10px;padding:12px;margin:10px 0;' });
    card.append(el('strong', {}, `${item.productId} · ${item.field} · ${item.kind}`));
    const values = el('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin:8px 0;font-size:13px;' });
    for (const [label, value] of [['Base', item.base], ['Your device', item.local], ['Server', item.remote]]) {
      const cell = el('div', { style: 'background:var(--paper-dim,rgba(127,127,127,.08));padding:8px;border-radius:8px;overflow-wrap:anywhere;' });
      cell.append(el('small', {}, label), el('div', {}, value === undefined ? '(deleted / absent)' : typeof value === 'object' ? JSON.stringify(value) : String(value))); values.append(cell);
    }
    card.append(values);
    if (item.allowedResolutions.includes('refresh-inventory')) {
      card.append(el('p', { role: 'note' }, 'Inventory-managed value: refresh from Inventory authority before continuing. This Catalog screen will not choose a stock value.'));
    } else {
      const group = el('div', { style: 'display:flex;gap:12px;flex-wrap:wrap;' });
      for (const choice of item.allowedResolutions) {
        const label = choice === 'local' ? 'Keep my device value' : choice === 'remote' ? 'Use server value' : 'Delete product';
        const wrap = el('label', { style: 'display:flex;align-items:center;gap:6px;' });
        const radio = el('input', { type: 'radio', name: `resolution-${item.conflictId}`, value: choice });
        radio.checked = choices[item.conflictId] === choice;
        radio.addEventListener('change', () => { choices[item.conflictId] = choice; });
        wrap.append(radio, document.createTextNode(label)); group.append(wrap);
      }
      card.append(group);
    }
    rows.append(card);
  }
  apply.disabled = activeResult.conflicts.some(item => !choices[item.conflictId] || item.allowedResolutions.includes('refresh-inventory'));
  apply.textContent = activeResult.conflicts.length ? 'Apply resolved changes' : 'Accept merged Catalog';
  root.style.display = 'block';
}

async function applyChoices() {
  if (!activeSession || !activeResult) return;
  const resolved = applyCatalogConflictResolutions(activeResult, choices);
  if (!resolved.canSubmit) { showToast('Resolve every Catalog conflict before applying. Inventory conflicts need an Inventory refresh.'); return; }
  const tenantId = String(config.chatId || '');
  if (!tenantId || tenantId !== activeSession.tenantId) { showToast('The active business changed. Reopen the saved reconciliation under its original tenant.'); return; }
  setProducts(resolved.products);
  const saved = await saveJSONAsync(STORAGE_KEYS.products, resolved.products);
  if (!saved) { showToast('Could not save the resolved Catalog. Your reconciliation remains available.'); return; }
  setCatalogVersion(activeSession.remoteVersion);
  const dirtySaved = await markCatalogDirty();
  if (!dirtySaved) { showToast('Resolved edits are visible, but durable pending state could not be confirmed. Do not close this app until storage is available.'); return; }
  await clearCatalogConflictSessionForTenant(tenantId);
  activeSession = null; activeResult = null; choices = {};
  ensureDialog().style.display = 'none';
  renderAll();
  showToast('Catalog conflicts resolved. Your merged changes are saved locally; sync them to the server when ready.');
}

export async function openCatalogReconciliationForTenant(tenantId) {
  const session = await loadCatalogConflictSessionForTenant(tenantId);
  if (!session || String(config.chatId || '') !== String(tenantId)) return false;
  const base = await loadCatalogBaseSnapshotForTenant(tenantId);
  if (!base || !Array.isArray(base.products)) {
    showToast('The accepted base snapshot is unavailable. Local edits are preserved; automatic merge is disabled for safety.');
    return false;
  }
  activeSession = session;
  activeResult = reconcileCatalogSnapshots({ base: base.products, local: session.localProducts, remote: session.remoteProducts });
  choices = {};
  renderSession();
  return true;
}
