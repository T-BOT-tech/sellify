// Channel-neutral Marketplace buyer continuity for browser/PWA clients.
// The API contract is independent of Telegram, seller sessions, and tenant membership.
import { config } from '../state.js';
import { STORAGE_KEYS } from '../constants.js';
import { idbDelete, idbGet, idbSet } from '../storage/idb.js';
import { getOrCreateMarketplaceBuyerSession } from './buyer-session-lock.js';

const MARKETPLACE_BUYER_SESSION_KEY = 'sellify_marketplace_buyer_session_v1';
let buyerSessionIssuancePromise = null;

function marketplaceApiBase() {
  return (config.syncUrl || window.location.origin).replace(/\/$/, '');
}

async function readStoredBuyerSessionToken() {
  let token = null;
  try { token = await idbGet(MARKETPLACE_BUYER_SESSION_KEY); } catch (error) {}
  if (!token) {
    try { token = localStorage.getItem(MARKETPLACE_BUYER_SESSION_KEY); } catch (error) {}
  }
  return typeof token === 'string' ? token.trim() : '';
}

async function persistBuyerSessionToken(token) {
  try {
    await idbSet(MARKETPLACE_BUYER_SESSION_KEY, token);
    try { localStorage.removeItem(MARKETPLACE_BUYER_SESSION_KEY); } catch (error) {}
  } catch (error) {
    try { localStorage.setItem(MARKETPLACE_BUYER_SESSION_KEY, token); }
    catch { throw new Error('Could not persist the Marketplace buyer session on this device.'); }
  }
}

async function clearBuyerSessionToken() {
  try { await idbDelete(MARKETPLACE_BUYER_SESSION_KEY); } catch (error) {}
  try { localStorage.removeItem(MARKETPLACE_BUYER_SESSION_KEY); } catch (error) {}
}

export async function getMarketplaceBuyerSessionToken() {
  const existing = await readStoredBuyerSessionToken();
  if (existing) return existing;
  if (buyerSessionIssuancePromise) return buyerSessionIssuancePromise;

  buyerSessionIssuancePromise = getOrCreateMarketplaceBuyerSession({
    readToken: readStoredBuyerSessionToken,
    locks: globalThis.navigator?.locks,
    issueToken: async () => {
      const response = await fetch(marketplaceApiBase() + '/api/marketplace/buyer-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
      });
      if (!response.ok) {
        throw Object.assign(new Error('Marketplace buyer session could not be created (HTTP ' + response.status + ')'), {
          status: response.status,
        });
      }
      const body = await response.json();
      const token = String(body?.session?.token || '').trim();
      if (!token) throw new Error('Marketplace buyer session response did not include a session token.');
      await persistBuyerSessionToken(token);
      return token;
    },
  });

  try {
    return await buyerSessionIssuancePromise;
  } finally {
    buyerSessionIssuancePromise = null;
  }
}

export async function getMarketplaceBuyerOrders(limit = 20) {
  const token = await getMarketplaceBuyerSessionToken();
  const safeLimit = Math.min(50, Math.max(1, Number(limit) || 20));
  const response = await fetch(marketplaceApiBase() + '/api/marketplace/buyer/orders?limit=' + safeLimit, {
    method: 'GET',
    headers: { 'X-Marketplace-Buyer-Session': token },
    cache: 'no-store',
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = String(body?.error?.message || body?.message || 'Marketplace buyer activity could not be loaded.');
    const code = body?.error?.code || body?.code || null;
    throw Object.assign(new Error(message), { status: response.status, code });
  }
  return body;
}

export async function revokeMarketplaceBuyerSession() {
  let pendingIntent = null;
  try { pendingIntent = await idbGet(STORAGE_KEYS.marketplaceCheckoutIntents); } catch (error) {}
  if (!pendingIntent) {
    try { pendingIntent = JSON.parse(localStorage.getItem(STORAGE_KEYS.marketplaceCheckoutIntents) || 'null'); }
    catch (error) {}
  }
  if (pendingIntent) {
    throw new Error('Resolve or explicitly recover the pending Marketplace checkout before revoking this browser session.');
  }
  const token = await readStoredBuyerSessionToken();
  if (!token) return { ok: true, revoked: false };
  const response = await fetch(marketplaceApiBase() + '/api/marketplace/buyer-session/revoke', {
    method: 'POST',
    headers: { 'X-Marketplace-Buyer-Session': token },
    cache: 'no-store',
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = String(body?.error?.message || body?.message || 'Marketplace buyer session could not be revoked.');
    throw Object.assign(new Error(message), { status: response.status, code: body?.error?.code || null });
  }
  await clearBuyerSessionToken();
  return body;
}
