// User-facing Catalog conflict resolution. No conflicting field is selected automatically.
import { reconcileCatalogSnapshots, applyCatalogConflictResolutions } from './catalog-reconciliation.js';
import { config, setProducts } from '../state.js';
import { STORAGE_KEYS } from '../constants.js';
import { loadJSONAsync, saveJSONAsync } from '../storage/json.js';
import { setCatalogVersion, markCatalogDirty } from './catalog.js';
import { renderAll } from '../ui/render.js';
import { showToast } from '../ui/toast.js';

const baseKey = id => `ledger_catalog_base_v1:${encodeURIComponent(String(id))}`;
const sessionKey = id => `ledger_catalog_conflict_v1:${encodeURIComponent(String(id))}`;
let activeSession = null; let activeResult = null; let choices = {};
function node(tag, attrs = {}, value = '') { const n = document.createElement(tag); for (const [k,v] of Object.entries(attrs)) { if (k === 'className') n.className = v; else n.setAttribute(k,v); } if (value) n.textContent = value; return n; }

function ensureDialog() {
  let root = document.getElementById('catalogReconciliationDialog'); if (root) return root;
  root = node('div', { id:'catalogReconciliationDialog', role:'dialog', 'aria-modal':'true', 'aria-labelledby':'catalogReconciliationTitle' });
  root.style.cssText = 'display:none;position:fixed;inset:0;z-index:10050;background:rgba(0,0,0,.68);padding:16px;overflow:auto;';
  const panel = node('section'); panel.style.cssText = 'max-width:720px;margin:5vh auto;background:var(--surface,#fff);color:var(--ink,#222);border:1px solid var(--line,#ddd);border-radius:14px;padding:18px;max-height:88vh;overflow:auto;';
  const title = node('h2',{id:'catalogReconciliationTitle'},'Resolve Catalog changes');
  const summary = node('p',{id:'catalogReconciliationSummary',role:'status'}); const rows = node('div',{id:'catalogReconciliationRows'});
  const actions = node('div'); actions.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin-top:16px;';
  const apply = node('button',{id:'catalogReconciliationApply',type:'button',class:'btn-primary'},'Apply resolved changes'); apply.addEventListener('click',applyChoices);
  const close = node('button',{type:'button',class:'btn-secondary'},'Close — keep pending edits'); close.addEventListener('click',()=>{root.style.display='none';});
  actions.append(apply,close); panel.append(title,summary,rows,actions); root.append(panel); document.body.append(root); return root;
}

function renderSession() {
  const root=ensureDialog(); const summary=root.querySelector('#catalogReconciliationSummary'); const rows=root.querySelector('#catalogReconciliationRows'); const apply=root.querySelector('#catalogReconciliationApply'); rows.replaceChildren();
  if (!activeSession || !activeResult) return;
  summary.textContent=`Base version ${activeSession.baseVersion ?? 'unknown'} · Server version ${activeSession.remoteVersion} · ${activeResult.conflicts.length} unresolved conflict(s). Non-overlapping edits are merged in the preview.`;
  for (const item of activeResult.conflicts) {
    const card=node('article'); card.style.cssText='border:1px solid var(--line,#ddd);border-radius:10px;padding:12px;margin:10px 0;'; card.append(node('strong',{},`${item.productId} · ${item.field} · ${item.kind}`));
    const values=node('div'); values.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin:8px 0;font-size:13px;';
    for (const [label,value] of [['Base',item.base],['Your device',item.local],['Server',item.remote]]) { const cell=node('div'); cell.style.cssText='background:var(--paper-dim,rgba(127,127,127,.08));padding:8px;border-radius:8px;overflow-wrap:anywhere;'; cell.append(node('small',{},label),node('div',{},value===undefined?'(deleted / absent)':typeof value==='object'?JSON.stringify(value):String(value))); values.append(cell); }
    card.append(values);
    if (item.allowedResolutions.includes('refresh-inventory')) card.append(node('p',{role:'note'},'Inventory-managed value: this requires an Inventory-authority refresh. Catalog will not choose a stock value.'));
    else { const group=node('div'); group.style.cssText='display:flex;gap:12px;flex-wrap:wrap;'; for (const choice of item.allowedResolutions) { const label=choice==='local'?'Keep my device value':choice==='remote'?'Use server value':'Delete product'; const wrap=node('label'); wrap.style.cssText='display:flex;align-items:center;gap:6px;'; const radio=node('input',{type:'radio',name:`resolution-${item.conflictId}`,value:choice}); radio.checked=choices[item.conflictId]===choice; radio.addEventListener('change',()=>{choices[item.conflictId]=choice; apply.disabled=activeResult.conflicts.some(conflict=>!choices[conflict.conflictId]||conflict.allowedResolutions.includes('refresh-inventory'));}); wrap.append(radio,document.createTextNode(label)); group.append(wrap); } card.append(group); }
    rows.append(card);
  }
  apply.disabled=activeResult.conflicts.some(item=>!choices[item.conflictId]||item.allowedResolutions.includes('refresh-inventory'));
  apply.textContent=activeResult.conflicts.length?'Apply resolved changes':'Accept merged Catalog'; root.style.display='block';
}

async function applyChoices() {
  if (!activeSession || !activeResult) return; const resolved=applyCatalogConflictResolutions(activeResult,choices);
  if (!resolved.canSubmit) { showToast('Resolve every Catalog conflict first. Inventory conflicts need an Inventory-authority refresh.'); return; }
  const tenantId=String(config.chatId||''); if (!tenantId||tenantId!==activeSession.tenantId) { showToast('The active business changed. Reopen reconciliation under its original tenant.'); return; }
  setProducts(resolved.products); if (!await saveJSONAsync(STORAGE_KEYS.products,resolved.products)) { showToast('Could not save the resolved Catalog. Your reconciliation remains available.'); return; }
  setCatalogVersion(activeSession.remoteVersion); if (!await markCatalogDirty()) { showToast('Could not confirm durable pending state. Keep the app open and retry storage.'); return; }
  if (!await saveJSONAsync(sessionKey(tenantId),null)) { showToast('Changes are saved locally, but the reconciliation record could not be cleared.'); return; }
  activeSession=null; activeResult=null; choices={}; ensureDialog().style.display='none'; renderAll(); showToast('Catalog conflicts resolved and saved locally. Sync the merged changes when ready.');
}

export async function openCatalogReconciliationForTenant(tenantId) {
  if (String(config.chatId||'')!==String(tenantId)) return false; const session=await loadJSONAsync(sessionKey(tenantId),null);
  if (!session||!Array.isArray(session.localProducts)||!Array.isArray(session.remoteProducts)) return false;
  const base=await loadJSONAsync(baseKey(tenantId),null);
  if (!base||!Array.isArray(base.products)) { showToast('Accepted base snapshot unavailable. Local edits remain preserved; automatic merge is disabled.'); return false; }
  activeSession=session; activeResult=reconcileCatalogSnapshots({base:base.products,local:session.localProducts,remote:session.remoteProducts}); choices={}; renderSession(); return true;
}

export async function persistAcceptedCatalogBase(tenantId, products, version) {
  if (!tenantId||String(config.chatId||'')!==String(tenantId)||!Array.isArray(products)||!Number.isInteger(version)||version<0) return false;
  return saveJSONAsync(baseKey(tenantId),{tenantId:String(tenantId),products:structuredClone(products),version,acceptedAt:Date.now()});
}

export async function captureCatalogConflict(tenantId, localProducts, remoteProducts, remoteVersion) {
  if (!tenantId||String(config.chatId||'')!==String(tenantId)||!Array.isArray(localProducts)||!Array.isArray(remoteProducts)||!Number.isInteger(remoteVersion)||remoteVersion<0) return false;
  const base=await loadJSONAsync(baseKey(tenantId),null);
  const session={tenantId:String(tenantId),baseVersion:Number.isInteger(base?.version)?base.version:null,localProducts:structuredClone(localProducts),remoteProducts:structuredClone(remoteProducts),remoteVersion,capturedAt:Date.now()};
  return saveJSONAsync(sessionKey(tenantId),session);
}
