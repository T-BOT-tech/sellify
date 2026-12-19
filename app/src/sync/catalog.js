// sync/catalog.js
// Phase 5 extraction (see modularization plan §5): trust-boundary sanitizers
// and Catalog sync network calls.
import { uid } from '../utils/index.js';
import { STORAGE_KEYS } from '../constants.js';
import { config, products, setProducts } from '../state.js';
import { saveJSON, saveJSONAsync } from '../storage/json.js';
import { applyStoreBranding } from '../ui/branding.js';
import { t } from '../ui/i18n.js';
import { renderAll } from '../ui/render.js';
import { isCatalogDirty, markCatalogSynced, getCatalogVersion, setCatalogVersion, persistCatalogVersionForTenant } from '../products/catalog.js';
import { authHeaders as tenantAuthHeaders } from '../auth/tenant.js';
import { captureCatalogConflict, persistAcceptedCatalogBase, loadCatalogBaseSnapshotForTenant, restoreCatalogBaseSnapshotForTenant } from '../products/catalog-reconciliation-storage.js';
import { openCatalogReconciliationForTenant } from '../products/catalog-reconciliation-ui.js';

export function sanitizeId(raw) {
  const cleaned = String(raw == null ? '' : raw).replace(/[^a-zA-Z0-9_\-.]/g, '').slice(0, 128);
  return cleaned || uid();
}
export function sanitizeRemoteProducts(rawList) {
  return (Array.isArray(rawList) ? rawList : []).map(p => {
    const numericPrice = Number(p.price);
    const itemType = String(p.item_type || p.type || 'product').trim().toLowerCase();
    return {
      ...p,
      id: sanitizeId(p.id),
      item_type: itemType === 'service' ? 'service' : 'product',
      price: Number.isFinite(numericPrice) ? Math.max(0, Math.round(numericPrice)) : 0,
      _priceMinor: true,
    };
  });
}
export function sanitizeRemoteListings(rawList) {
  return (Array.isArray(rawList) ? rawList : []).map(l => {
    const numericPrice = Number(l.price);
    return {
      ...l,
      listing_id: l.listing_id !== undefined ? sanitizeId(l.listing_id) : l.listing_id,
      item_type: String(l.item_type || l.type || 'product').trim().toLowerCase() === 'service' ? 'service' : 'product',
      price: Number.isFinite(numericPrice) ? Math.max(0, Math.round(numericPrice)) : 0
    };
  });
}

async function restoreCatalogAcceptanceState(tenantId, previousProducts, previousVersion, previousBase) {
  setProducts(previousProducts);
  let productsRestored = false, versionRestored = false, baseRestored = false;
  try { productsRestored = await saveJSONAsync(STORAGE_KEYS.products, previousProducts); } catch (error) { console.error('Catalog product rollback failed.', error); }
  try { versionRestored = await persistCatalogVersionForTenant(tenantId, previousVersion); } catch (error) { console.error('Catalog version rollback failed.', error); }
  try { baseRestored = await restoreCatalogBaseSnapshotForTenant(tenantId, previousBase); } catch (error) { console.error('Catalog accepted-base rollback failed.', error); }
  setCatalogVersion(previousVersion);
  if (!productsRestored || !versionRestored || !baseRestored) console.error('Catalog acceptance rollback was incomplete; pending state must remain for recovery.');
  return productsRestored && versionRestored && baseRestored;
}

async function fetchCurrentRemoteCatalog() {
  const response = await fetch(`${config.syncUrl.replace(/\/$/, '')}/catalog/${config.chatId}`);
  if (!response.ok) throw new Error(`Could not retrieve current Catalog (${response.status})`);
  const data = await response.json();
  if (!Array.isArray(data.products) || !Number.isInteger(data.catalogVersion) || data.catalogVersion < 0) {
    throw new Error('Server Catalog response is missing a valid products snapshot or version');
  }
  return { products: sanitizeRemoteProducts(data.products), version: data.catalogVersion };
}

export async function fetchRemoteCatalogAndBranding() {
  if (!config.syncUrl || !config.chatId) return;
  if (isCatalogDirty()) {
    // A persisted conflict session must survive reloads and reopen before
    // another network attempt can obscure the user's reconciliation context.
    await openCatalogReconciliationForTenant(config.chatId);
    return;
  }
  try {
    const res = await fetch(`${config.syncUrl.replace(/\/$/, '')}/catalog/${config.chatId}`);
    if (!res.ok) return;
    const data = await res.json();
    if (Array.isArray(data.products)) {
      if (!Number.isInteger(data.catalogVersion) || data.catalogVersion < 0) return;
      const previousProducts = products;
      const previousVersion = getCatalogVersion();
      const previousBase = await loadCatalogBaseSnapshotForTenant(config.chatId);
      const remoteProducts = sanitizeRemoteProducts(data.products);
      setProducts(remoteProducts);
      if (!await saveJSONAsync(STORAGE_KEYS.products, remoteProducts)) { setProducts(previousProducts); return; }
      if (!await persistCatalogVersionForTenant(config.chatId, data.catalogVersion)) {
        await restoreCatalogAcceptanceState(config.chatId, previousProducts, previousVersion, previousBase); return;
      }
      if (!await persistAcceptedCatalogBase(config.chatId, remoteProducts, data.catalogVersion)) {
        await restoreCatalogAcceptanceState(config.chatId, previousProducts, previousVersion, previousBase); return;
      }
      setCatalogVersion(data.catalogVersion);
      if (!await markCatalogSynced()) {
        await restoreCatalogAcceptanceState(config.chatId, previousProducts, previousVersion, previousBase); return;
      }
      renderAll();
    }
    if (data.branding) applyStoreBranding(data.branding);
    if (data.seller_name && !config.sellerName) { config.sellerName = data.seller_name; saveJSON(STORAGE_KEYS.config, config); }
  } catch (e) {
    console.log('Offline/Network unavailable for background catalog fetch:', e);
  }
}

async function captureAndOpenCatalogConflict(localSnapshot) {
  const tenantId = String(config.chatId || '');
  if (!tenantId || !config.syncUrl) return false;
  try {
    const remote = await fetchCurrentRemoteCatalog();
    const saved = await captureCatalogConflict(tenantId, localSnapshot, remote.products, remote.version);
    if (!saved) throw new Error('Could not durably save the Catalog reconciliation session');
    await openCatalogReconciliationForTenant(tenantId);
    return true;
  } catch (error) {
    console.error('Catalog conflict snapshot capture failed; local edits remain untouched.', error);
    return false;
  }
}

export async function syncCatalog() {
  try {
    const localSnapshot = structuredClone(products);
    const res = await fetch(`${config.syncUrl.replace(/\/$/, '')}/catalog/${config.chatId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...tenantAuthHeaders() },
      body: JSON.stringify({ products, catalogVersion: getCatalogVersion() }),
    });
    const data = await res.json().catch(() => ({}));
    const conflictCode = data.code || data.error?.code;
    if (res.status === 409 && ['CATALOG_VERSION_REQUIRED', 'CATALOG_VERSION_CONFLICT', 'CATALOG_PRODUCT_ID_RETIRED'].includes(conflictCode)) {
      const captured = await captureAndOpenCatalogConflict(localSnapshot);
      if (!captured) showToastFallback();
      throw new Error('Catalog changed elsewhere. Your local edits remain saved; reconcile before retrying.');
    }
    if (res.status === 409 && conflictCode === 'CATALOG_STOCK_CONFLICT') {
      const captured = await captureAndOpenCatalogConflict(localSnapshot);
      if (!captured) showToastFallback();
      throw new Error('Catalog stock changed elsewhere. Your local edits remain saved; reconcile before retrying through Inventory.');
    }
    if (!res.ok) throw new Error(`Server responded ${res.status}`);
    if (data.branding) applyStoreBranding(data.branding);
    const confirmedProducts = data.products ? sanitizeRemoteProducts(data.products) : products;
    const confirmedVersion = data.catalogVersion;
    const previousProducts = products;
    const previousVersion = getCatalogVersion();
    const previousBase = await loadCatalogBaseSnapshotForTenant(config.chatId);
    setProducts(confirmedProducts);
    if (!await saveJSONAsync(STORAGE_KEYS.products, products)) {
      await restoreCatalogAcceptanceState(config.chatId, previousProducts, previousVersion, previousBase);
      throw new Error('Could not persist the server-confirmed catalog locally; pending sync state was retained.');
    }
    if (!Number.isInteger(confirmedVersion) || confirmedVersion < 0 ||
        !await persistCatalogVersionForTenant(config.chatId, confirmedVersion) ||
        !await persistAcceptedCatalogBase(config.chatId, confirmedProducts, confirmedVersion)) {
      await restoreCatalogAcceptanceState(config.chatId, previousProducts, previousVersion, previousBase);
      throw new Error('Could not persist the server-confirmed Catalog version and base snapshot; pending sync state was retained.');
    }
    setCatalogVersion(confirmedVersion);
    if (!(await markCatalogSynced())) {
      await restoreCatalogAcceptanceState(config.chatId, previousProducts, previousVersion, previousBase);
      throw new Error('Could not clear the pending catalog snapshot; pending sync state was retained.');
    }
    renderAll();
    return t('catalogSyncedMsg');
  } catch (e) {
    console.error(e);
    return t('catalogSyncFailed');
  }
}

function showToastFallback() {
  // Existing sync status remains visible; this only adds a concise recovery hint.
  const status = document.getElementById('catalogSyncStatus');
  if (status) status.textContent = '● Local edits preserved — remote snapshot could not be saved for reconciliation';
}
