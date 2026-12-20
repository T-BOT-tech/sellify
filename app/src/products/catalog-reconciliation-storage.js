// Tenant-scoped durable Catalog reconciliation records.
import { config } from '../state.js';
import { loadJSONAsync, saveJSONAsync } from '../storage/json.js';

const baseKey = id => `ledger_catalog_base_v1:${encodeURIComponent(String(id))}`;
const sessionKey = id => `ledger_catalog_conflict_v1:${encodeURIComponent(String(id))}`;

export async function loadCatalogBaseSnapshotForTenant(tenantId) {
  if (String(config.chatId || '') !== String(tenantId || '')) return null;
  return loadJSONAsync(baseKey(tenantId), null);
}

export async function loadCatalogConflictSessionForTenant(tenantId) {
  if (String(config.chatId || '') !== String(tenantId || '')) return null;
  return loadJSONAsync(sessionKey(tenantId), null);
}

export async function restoreCatalogBaseSnapshotForTenant(tenantId, snapshot) {
  if (!tenantId || String(config.chatId || '') !== String(tenantId)) return false;
  return saveJSONAsync(baseKey(tenantId), snapshot == null ? null : structuredClone(snapshot));
}

export async function persistAcceptedCatalogBase(tenantId, products, version) {
  if (!tenantId || String(config.chatId || '') !== String(tenantId) || !Array.isArray(products) || !Number.isInteger(version) || version < 0) return false;
  return saveJSONAsync(baseKey(tenantId), { tenantId:String(tenantId), products:structuredClone(products), version, acceptedAt:Date.now() });
}

export async function captureCatalogConflict(tenantId, localProducts, remoteProducts, remoteVersion) {
  if (!tenantId || String(config.chatId || '') !== String(tenantId) || !Array.isArray(localProducts) || !Array.isArray(remoteProducts) || !Number.isInteger(remoteVersion) || remoteVersion < 0) return false;
  const base = await loadJSONAsync(baseKey(tenantId), null);
  const session = { tenantId:String(tenantId), baseVersion:Number.isInteger(base?.version) ? base.version : null, localProducts:structuredClone(localProducts), remoteProducts:structuredClone(remoteProducts), remoteVersion, capturedAt:Date.now() };
  return saveJSONAsync(sessionKey(tenantId), session);
}

export async function clearCatalogConflictSessionForTenant(tenantId) {
  if (!tenantId || String(config.chatId || '') !== String(tenantId)) return false;
  return saveJSONAsync(sessionKey(tenantId), null);
}
