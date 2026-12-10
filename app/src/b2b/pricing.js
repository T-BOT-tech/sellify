// b2b/pricing.js
// Canonical server pricing snapshots are provisional offline display inputs.
// The server remains authoritative when POS orders synchronize.
import { STORAGE_KEYS } from '../constants.js';
import { config, products, pricingTiers, volumeDiscountTiers } from '../state.js';
import { loadJSON, saveJSON } from '../storage/json.js';
import { applyPercentDiscount } from '../utils/money.js';
import { isWholesaleEnabled, selectedB2BAccountId, getB2BAccountById } from './accounts.js';
import { calculateServerPreviewUnitPrice } from './server-pricing-preview.js';

const serverB2BPricingSnapshots = loadJSON(STORAGE_KEYS.serverB2BPricingSnapshots, {});
const snapshotRequests = new Map();
const snapshotRefreshAttemptedAt = new Map();
const SNAPSHOT_REFRESH_BACKOFF_MS = 30 * 1000;
const SNAPSHOT_TTL_MS = 5 * 60 * 1000;
const MAX_PRODUCTS_PER_SNAPSHOT = 100;

function snapshotCacheKey(tenantId, customerId) {
  return String(tenantId || '') + ':' + String(customerId || '');
}

function snapshotIsFresh(snapshot) {
  const fetchedAt = Date.parse(snapshot?.fetchedAt || '');
  return Number.isFinite(fetchedAt) && Date.now() - fetchedAt >= 0
    && Date.now() - fetchedAt < SNAPSHOT_TTL_MS;
}

function snapshotCoversProducts(snapshot, catalogProducts) {
  const cachedProducts = new Map((snapshot?.products || []).map(product => [String(product.id), product]));
  return catalogProducts.every(product => {
    const cached = cachedProducts.get(String(product?.id || ''));
    if (!cached) return false;
    const expectedCurrency = String(product.currency || product.currencyCode || config.currencyCode || '').trim().toUpperCase();
    const cachedCurrency = String(cached.currency || snapshot.currency || '').trim().toUpperCase();
    const cachedPrice = Number(cached.catalogPriceMinor);
    const catalogPrice = Number(product.price);
    return Number.isSafeInteger(cachedPrice) && cachedPrice >= 0
      && Number.isSafeInteger(catalogPrice) && cachedPrice === catalogPrice
      && String(cached.unitCode || '').trim().toLowerCase() === String(product.unit || '').trim().toLowerCase()
      && Number(cached.quantityPrecision) === Number(product.quantity_precision ?? product.quantityPrecision ?? 0)
      && !!expectedCurrency && cachedCurrency === expectedCurrency;
  });
}

function persistServerSnapshots() {
  saveJSON(STORAGE_KEYS.serverB2BPricingSnapshots, serverB2BPricingSnapshots);
}

export function getServerB2BPricingSnapshot(customerId) {
  const tenantId = String(config.chatId || '');
  if (!tenantId || !customerId) return null;
  return serverB2BPricingSnapshots[snapshotCacheKey(tenantId, customerId)] || null;
}

export async function refreshServerB2BPricingSnapshot(customerId, { force = false } = {}) {
  const tenantId = String(config.chatId || '');
  const token = String(config.sessionToken || '');
  const canonicalCustomerId = String(customerId || '').trim();
  if (!tenantId || !canonicalCustomerId) return null;

  const catalogProducts = (products || []).filter(product => String(product?.id || '').trim());
  const productIds = [...new Set(catalogProducts.map(product => String(product.id).trim()))];
  if (!productIds.length) return null;

  const key = snapshotCacheKey(tenantId, canonicalCustomerId);
  const cached = serverB2BPricingSnapshots[key] || null;
  const fetchedAt = Date.parse(cached?.fetchedAt || '');
  const cacheAge = Date.now() - fetchedAt;
  const cacheFresh = Number.isFinite(fetchedAt) && cacheAge >= 0 && cacheAge < SNAPSHOT_TTL_MS;
  if (!force && cacheFresh && snapshotCoversProducts(cached, catalogProducts)) return cached;
  if (!token) return cached && snapshotIsFresh(cached) && snapshotCoversProducts(cached, catalogProducts)
    ? { ...cached, offlineFallback: true }
    : null;
  const requestKey = key + ':' + token;
  if (snapshotRequests.has(requestKey)) return snapshotRequests.get(requestKey);

  const request = (async () => {
    try {
      const base = String(config.syncUrl || window.location.origin).replace(/\/$/, '');
      const chunks = [];
      for (let index = 0; index < productIds.length; index += MAX_PRODUCTS_PER_SNAPSHOT) {
        chunks.push(productIds.slice(index, index + MAX_PRODUCTS_PER_SNAPSHOT));
      }

      let responses = null;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        responses = await Promise.all(chunks.map(async chunk => {
          const endpoint = base + '/tenants/' + encodeURIComponent(tenantId)
            + '/b2b/pos-pricing/' + encodeURIComponent(canonicalCustomerId)
            + '?product_ids=' + encodeURIComponent(chunk.join(','));
          const response = await fetch(endpoint, {
            cache: 'no-store',
            headers: { Authorization: 'Bearer ' + token },
          });
          const body = await response.json().catch(() => ({}));
          if (!response.ok) {
            const error = new Error(body?.error?.message || 'Server POS pricing snapshot failed (' + response.status + ').');
            error.status = response.status;
            throw error;
          }
          const snapshot = body.pricingSnapshot;
          if (!snapshot || snapshot.schemaVersion !== 1
            || !String(snapshot.organizationId || '').trim()
            || String(snapshot.customerId) !== canonicalCustomerId
            || !/^[A-Z]{3}$/.test(String(snapshot.currency || '').trim().toUpperCase())
            || !Number.isInteger(snapshot.pricingConfigRowVersion)
            || !Array.isArray(snapshot.products)) {
            throw new Error('Server POS pricing snapshot response is incomplete.');
          }
          const returnedIds = new Set(snapshot.products.map(product => String(product.id)));
          if (!chunk.every(id => returnedIds.has(id))) {
            throw new Error('Server POS pricing snapshot omitted a requested Catalog Product.');
          }
          return snapshot;
        }));
        const first = responses[0];
        const consistent = responses.every(snapshot =>
          String(snapshot.organizationId) === String(first.organizationId)
          && String(snapshot.customerId) === String(first.customerId)
          && String(snapshot.currency || '').toUpperCase() === String(first.currency || '').toUpperCase()
          && snapshot.pricingConfigRowVersion === first.pricingConfigRowVersion
        );
        if (consistent) break;
        if (attempt === 1) throw new Error('Pricing configuration changed while the offline snapshot was being assembled.');
      }

      if (String(config.chatId || '') !== tenantId || String(config.sessionToken || '') !== token) return null;
      const first = responses[0];
      const merged = {
        ...first,
        products: [...new Map(responses.flatMap(snapshot => snapshot.products).map(item => [String(item.id), item])).values()],
        customerProductRules: [...new Map(responses.flatMap(snapshot => snapshot.customerProductRules || [])
          .map(rule => [String(rule.id || rule.productId), rule])).values()],
        volumeDiscountRules: [...new Map(responses.flatMap(snapshot => snapshot.volumeDiscountRules || [])
          .map(rule => [String(rule.id || rule.productId + ':' + rule.unitCode + ':' + rule.minQtyUnits), rule])).values()],
        offlineFallback: false,
      };
      serverB2BPricingSnapshots[key] = merged;
      persistServerSnapshots();
      return merged;
    } catch (error) {
      if ([401, 403, 404, 409].includes(Number(error?.status))) {
        delete serverB2BPricingSnapshots[key];
        persistServerSnapshots();
        throw error;
      }
      if (cached && snapshotIsFresh(cached) && snapshotCoversProducts(cached, catalogProducts)) {
        return { ...cached, offlineFallback: true };
      }
      return null;
    } finally {
      snapshotRequests.delete(requestKey);
    }
  })();
  snapshotRequests.set(requestKey, request);
  return request;
}

export function isVolumeDiscountEnabled() {
  return !!config.volumeDiscountEnabled;
}
export function getPricingTierById(id) {
  return pricingTiers.find(tier => tier.id === id);
}
export function savePricingTiers() {
  saveJSON(STORAGE_KEYS.pricingTiers, pricingTiers);
}
export function saveVolumeDiscountTiers() {
  saveJSON(STORAGE_KEYS.volumeDiscounts, volumeDiscountTiers);
}
// The single best-matching break for this quantity — the highest minQty the
// quantity still clears. Returns null if none apply (or the feature is off).
export function getVolumeDiscountForQty(qty) {
  if (!isVolumeDiscountEnabled()) return null;
  let best = null;
  for (const tier of volumeDiscountTiers) {
    if (qty >= tier.minQty && (!best || tier.minQty > best.minQty)) best = tier;
  }
  return best;
}
// The server snapshot controls the preview when present. The local fallback
// remains for retail, unlinked accounts, and offline catalogs not yet cached.
// Synchronization always re-evaluates pricing against canonical server data.
function requestSnapshotRefresh(customerId) {
  const key = snapshotCacheKey(config.chatId, customerId);
  const now = Date.now();
  const lastAttempt = snapshotRefreshAttemptedAt.get(key) || 0;
  if (now - lastAttempt < SNAPSHOT_REFRESH_BACKOFF_MS) return;
  snapshotRefreshAttemptedAt.set(key, now);
  refreshServerB2BPricingSnapshot(customerId, { force: true }).catch(() => {});
}

// The server snapshot is usable only while its Catalog identity, price, currency,
// unit and precision still match the currently loaded Catalog. A stale snapshot
// is never used for preview; request a refresh and retain the local provisional
// fallback until a matching snapshot is available.
export function effectiveUnitPrice(p, qty) {
  if (isWholesaleEnabled() && selectedB2BAccountId) {
    const account = getB2BAccountById(selectedB2BAccountId);
    if (account?.customer_id) {
      const snapshot = getServerB2BPricingSnapshot(account.customer_id);
      if (snapshot && snapshotIsFresh(snapshot) && snapshotCoversProducts(snapshot, [p])) {
        const serverPrice = calculateServerPreviewUnitPrice(p, qty, snapshot);
        if (Number.isSafeInteger(serverPrice) && serverPrice >= 0) return serverPrice;
      } else if (config.sessionToken) {
        requestSnapshotRefresh(account.customer_id);
      }
    }
  }

  let price = p.price;
  if (isWholesaleEnabled() && selectedB2BAccountId) {
    const account = getB2BAccountById(selectedB2BAccountId);
    const tier = account ? getPricingTierById(account.pricing_tier_id) : null;
    if (tier && tier.discountPct) price = applyPercentDiscount(price, tier.discountPct);
  }
  const volumeDiscount = getVolumeDiscountForQty(qty || 0);
  if (volumeDiscount) price = applyPercentDiscount(price, volumeDiscount.discountPct);
  return Math.max(0, price);
}
