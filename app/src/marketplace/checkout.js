// marketplace/checkout.js
// Phase 6 extraction (see modularization plan §5): the multi-vendor
// checkout modal (grouped by seller) and its three submit paths — Telegram
// WebApp sendData, direct API, local-queue fallback — moved out of main.js
// unchanged.
//
// NOTE on the `../main.js` import below: switchTab and showToast still live
// in main.js at this phase. Importing them back from main.js creates a
// harmless circular import, the same temporary pattern storage/json.js
// established — see that file for the fuller explanation.
//
// Phase 9 update (see modularization plan §5): the first submit path used
// to call `window.Telegram.WebApp.sendData` directly (a second copy of the
// same call orders/checkout.js made). It now reuses
// platform/telegram.js's submitOrder() through getActivePlatform() instead
// of duplicating the sendData/try-catch logic here — same for the buyer's
// name auto-fill, which used to read `window.TWA_CUSTOMER_NAME` directly.
import { uid, escapeHtml } from '../utils/index.js';
import { formatMoney } from '../utils/money.js';
import { STORAGE_KEYS } from '../constants.js';
import { config, currentStaff, orders } from '../state.js';
import { saveJSON } from '../storage/json.js';
import { idbGet, idbSet } from '../storage/idb.js';
import { marketplaceCart, setMarketplaceCart } from './cart.js';
import { marketplaceListings, renderMarketplace } from './listings.js';
import { getActivePlatform } from '../platform/index.js';
// Phase 8 fix (see modularization plan §5, Phase 8): these used to come
// from '../main.js', which only re-exported them from their real owning
// module. That made main.js and every feature file that needed a toast,
// a translation, or a render call import each other in a cycle. Now
// imported directly from source, so main.js only imports feature code —
// nothing imports main.js back except window-bridge.js.
import { switchTab } from '../ui/tabs.js';
import { showToast } from '../ui/toast.js';
import {
  formatMarketplaceCartEntryQuantity,
  marketplaceCartEntryContract,
  marketplaceCartEntryLineTotal,
  rebaseMarketplaceCartEntry,
} from './quantity.js';

function resolveCurrentMarketplaceCartEntries(entries) {
  return entries.map(entry => {
    const listing = marketplaceListings.find(item => item.listing_id === entry.listing.listing_id) || entry.listing;
    return { entry: rebaseMarketplaceCartEntry(entry, listing), listing };
  });
}

export function openMarketCheckoutModal() {
  const entries = Object.values(marketplaceCart);
  if (entries.length === 0) return;

  const container = document.getElementById('marketCartGroupedContainer');
  const totalDisplay = document.getElementById('marketModalTotal');
  const custInput = document.getElementById('marketCustName');
  const parcelFields = document.getElementById('marketServiceDeliveryFields');
  let checkoutEntries;
  try {
    checkoutEntries = resolveCurrentMarketplaceCartEntries(entries);
  } catch (error) {
    showToast(error?.message || 'A listing quantity changed. Review the cart before checkout.');
    return;
  }
  const needsParcelDetails = checkoutEntries.some(({ listing }) => isParcelDeliveryListing(listing));
  if (parcelFields) parcelFields.style.display = needsParcelDetails ? 'block' : 'none';
  for (const fieldId of ['marketServicePickup', 'marketServiceDestination']) {
    const field = document.getElementById(fieldId);
    if (field) field.required = needsParcelDetails;
  }

  const profile = getActivePlatform().getCustomerProfile();
  if (profile && profile.name && custInput && !custInput.value) {
    custInput.value = profile.name;
  }

  // Group by seller and currency. A Marketplace cart may contain
  // independent seller obligations denominated in different currencies.
  const grouped = {};
  const totalsByCurrency = new Map();

  try {
    for (const { entry, listing } of checkoutEntries) {
      const sId = listing.seller_id;
      const sName = listing.seller_name || 'Store';
      const vCode = listing.vendor_code || sId;
      const currency = String(listing.currency || 'ETB').trim().toUpperCase();
      const groupKey = `${sId}:${currency}`;

      if (!grouped[groupKey]) {
        grouped[groupKey] = { seller_name: sName, vendor_code: vCode, currency, items: [], sub_total: 0 };
      }
      const itemTotal = marketplaceCartEntryLineTotal(entry);
      const groupTotal = grouped[groupKey].sub_total + itemTotal;
      const currencyTotal = (totalsByCurrency.get(currency) || 0) + itemTotal;
      if (!Number.isSafeInteger(groupTotal) || !Number.isSafeInteger(currencyTotal)) {
        throw new RangeError('Marketplace checkout total exceeds supported money precision.');
      }
      const contract = marketplaceCartEntryContract(entry);
      grouped[groupKey].items.push({
        name: listing.title,
        qty: formatMarketplaceCartEntryQuantity(entry),
        unit: contract.unit,
        total: itemTotal,
      });
      grouped[groupKey].sub_total = groupTotal;
      totalsByCurrency.set(currency, currencyTotal);
    }
  } catch (error) {
    showToast(error?.message || 'Marketplace checkout total exceeds supported money precision.');
    return;
  }

  if (container) {
    container.innerHTML = Object.entries(grouped).map(([sId, g]) => `
      <div class="vendor-group-card">
        <div class="vendor-group-head">
          <span><svg class="icon icon-sm"><use href="#i-store"/></svg> ${escapeHtml(g.seller_name)} (${escapeHtml(g.vendor_code)})</span>
          <span style="color:var(--teal); font-family:var(--mono);">${formatMoney(g.sub_total, g.currency)} ${escapeHtml(g.currency)}</span>
        </div>
        ${g.items.map(it => `
          <div style="display:flex; justify-content:space-between; font-size:12px; margin-bottom:4px;">
            <span>${it.qty}${it.unit ? ` ${escapeHtml(it.unit)}` : ''} × ${escapeHtml(it.name)}</span>
            <span style="font-family:var(--mono);">${formatMoney(it.total, g.currency)} ${escapeHtml(g.currency)}</span>
          </div>
        `).join('')}
      </div>
    `).join('');
  }

  if (totalDisplay) {
    totalDisplay.innerText = [...totalsByCurrency.entries()].sort(([a], [b]) => a.localeCompare(b))
      .map(([currency, amount]) => `${formatMoney(amount, currency)} ${currency}`).join(' + ');
  }

  document.getElementById('marketCheckoutModal').style.display = 'flex';
}

export function closeMarketCheckoutModal() {
  document.getElementById('marketCheckoutModal').style.display = 'none';
}

function isParcelDeliveryListing(listing) {
  const profile = String(listing?.service_profile || listing?.serviceProfile || '').trim().toUpperCase();
  return listing?.item_type === 'service' && ['B2C_DELIVERY', 'P2P_DELIVERY'].includes(profile);
}

const MARKETPLACE_INTENT_KEY = STORAGE_KEYS.marketplaceCheckoutIntents;
const MARKETPLACE_TELEGRAM_HANDOFF_KEY = 'sellify_marketplace_telegram_handoff_pending';

async function readPendingMarketplaceTelegramHandoff() {
  try {
    const stored = await idbGet(MARKETPLACE_TELEGRAM_HANDOFF_KEY);
    if (stored) return stored;
  } catch (error) {}
  try { return JSON.parse(localStorage.getItem(MARKETPLACE_TELEGRAM_HANDOFF_KEY) || 'null'); }
  catch (error) { return null; }
}

async function writePendingMarketplaceTelegramHandoff(intent) {
  const handoff = {
    ...intent,
    status: 'handoff_pending',
    handoff_state: 'TRANSPORT_SUBMITTED_UNCONFIRMED',
  };
  try {
    await idbSet(MARKETPLACE_TELEGRAM_HANDOFF_KEY, handoff);
    try { localStorage.removeItem(MARKETPLACE_TELEGRAM_HANDOFF_KEY); } catch (error) {}
  } catch (error) {
    localStorage.setItem(MARKETPLACE_TELEGRAM_HANDOFF_KEY, JSON.stringify(handoff));
  }
}

async function clearPendingMarketplaceTelegramHandoff() {
  try { await idbSet(MARKETPLACE_TELEGRAM_HANDOFF_KEY, null); } catch (error) {}
  try { localStorage.removeItem(MARKETPLACE_TELEGRAM_HANDOFF_KEY); } catch (error) {}
}

async function readPendingMarketplaceIntent() {
  try {
    const stored = await idbGet(MARKETPLACE_INTENT_KEY);
    if (stored) return stored;
  } catch (error) {}
  try { return JSON.parse(localStorage.getItem(MARKETPLACE_INTENT_KEY) || 'null'); }
  catch (error) { return null; }
}

async function writePendingMarketplaceIntent(intent) {
  try {
    await idbSet(MARKETPLACE_INTENT_KEY, intent);
    try { localStorage.removeItem(MARKETPLACE_INTENT_KEY); } catch (error) {}
  } catch (error) {
    localStorage.setItem(MARKETPLACE_INTENT_KEY, JSON.stringify(intent));
  }
}

async function clearPendingMarketplaceIntent() {
  try { await idbSet(MARKETPLACE_INTENT_KEY, null); } catch (error) {}
  try { localStorage.removeItem(MARKETPLACE_INTENT_KEY); } catch (error) {}
}

function cartMatchesIntent(intent) {
  if (!intent?.request || !Array.isArray(intent.request.items)) return false;
  const entries = Object.values(marketplaceCart);
  if (entries.length !== intent.request.items.length) return false;
  const requested = new Map(intent.request.items.map(item => [String(item.listing_id), item]));
  return entries.every(entry => {
    const listing = entry.listing;
    const item = requested.get(String(listing.listing_id));
    const currentCurrency = String(listing.currency || 'ETB').trim().toUpperCase();
    const requestedCurrency = String(item?.currency || 'ETB').trim().toUpperCase();
    return Boolean(item)
      && String(item.qty) === formatMarketplaceCartEntryQuantity(entry)
      && String(item.seller_id || '') === String(listing.seller_id || '')
      && String(item.item_id || '') === String(listing.item_id || '')
      && Number(item.price) === Number(listing.price)
      && requestedCurrency === currentCurrency;
  });
}

const MARKETPLACE_BUYER_SESSION_KEY = 'sellify_marketplace_buyer_session_v1';

async function getMarketplaceBuyerSessionToken() {
  let token = null;
  try { token = await idbGet(MARKETPLACE_BUYER_SESSION_KEY); } catch (error) {}
  if (!token) {
    try { token = localStorage.getItem(MARKETPLACE_BUYER_SESSION_KEY); } catch (error) {}
  }
  if (typeof token === 'string' && token.trim()) return token.trim();

  const syncBase = config.syncUrl || window.location.origin;
  const response = await fetch(`${syncBase.replace(/\/$/, '')}/api/marketplace/buyer-session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  if (!response.ok) throw Object.assign(new Error(`Marketplace buyer session could not be created (HTTP ${response.status})`), { status: response.status });
  const body = await response.json();
  const issuedToken = String(body?.session?.token || '').trim();
  if (!issuedToken) throw new Error('Marketplace buyer session response did not include a session token.');
  try {
    await idbSet(MARKETPLACE_BUYER_SESSION_KEY, issuedToken);
    try { localStorage.removeItem(MARKETPLACE_BUYER_SESSION_KEY); } catch (error) {}
  } catch (error) {
    try { localStorage.setItem(MARKETPLACE_BUYER_SESSION_KEY, issuedToken); }
    catch { throw new Error('Could not securely persist the Marketplace buyer session on this device.'); }
  }
  return issuedToken;
}

async function postMarketplaceCheckoutIntent(intent) {
  const syncBase = config.syncUrl || window.location.origin;
  const buyerSessionToken = await getMarketplaceBuyerSessionToken();
  const response = await fetch(`${syncBase.replace(/\/$/, '')}/api/marketplace/checkout`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': intent.idempotencyKey,
      'X-Marketplace-Buyer-Session': buyerSessionToken,
    },
    body: JSON.stringify(intent.request),
  });
  if (!response.ok) {
    let errorBody = null;
    try {
      errorBody = await response.json();
    } catch {
      // A non-JSON error still receives the stable HTTP fallback below.
    }
    const message = String(errorBody?.error?.message || errorBody?.message || '').trim()
      || `Marketplace checkout responded ${response.status}`;
    const code = errorBody?.error?.code || errorBody?.code || null;
    // Preserve unresolved intents when buyer-session continuity is invalid:
    // the order may have committed before a response was lost or the session expired.
    // A verified recovery path must resolve that state; clearing it could hide an order.
    const buyerSessionRecoveryRequired = code === 'MARKETPLACE_BUYER_SESSION_INVALID';
    if (response.status >= 400 && response.status < 500 && response.status !== 408
      && response.status !== 429 && !buyerSessionRecoveryRequired) {
      await clearPendingMarketplaceIntent();
    }
    throw Object.assign(new Error(message), { status: response.status, code });
  }
  const order = await response.json();
  await clearPendingMarketplaceIntent();
  return order;
}

/** Retry the exact unresolved checkout with its original idempotency key. */
export async function retryPendingMarketplaceCheckouts() {
  const intent = await readPendingMarketplaceIntent();
  if (!intent?.idempotencyKey || !intent?.request) return null;
  try {
    const order = await postMarketplaceCheckoutIntent(intent);
    if (cartMatchesIntent(intent)) {
      setMarketplaceCart({});
      renderMarketplace();
    }
    showToast(`Marketplace order #${order.marketplace_order_id} recovered successfully.`);
    return order;
  } catch (error) {
    console.warn('Marketplace checkout recovery deferred:', error);
    if (Number(error?.status) >= 400 && Number(error?.status) < 500 && error.status !== 408 && error.status !== 429) {
      if (error.code === 'MARKETPLACE_PRICE_CHANGED' || error.code === 'MARKETPLACE_CURRENCY_CHANGED') {
        showToast(`${error.message} Refresh the listing and review the updated total before retrying.`);
      } else {
        showToast(error.message || `Saved checkout was rejected (HTTP ${error.status}). Review the cart before retrying.`);
      }
    }
    return null;
  }
}

async function submitMarketplaceOrderOnce() {
  const entries = Object.values(marketplaceCart);
  if (entries.length === 0) return;

  // Never create a second order while an earlier checkout/handoff has an ambiguous outcome.
  if (await readPendingMarketplaceTelegramHandoff()) {
    showToast('A previous Telegram handoff is still awaiting server confirmation. Do not resubmit it; verify the order with the seller first.');
    return;
  }
  if (await readPendingMarketplaceIntent()) {
    await retryPendingMarketplaceCheckouts();
    return;
  }

  const custName = (document.getElementById('marketCustName').value || '').trim() || 'Telegram Buyer';
  const custPhone = (document.getElementById('marketCustPhone').value || '').trim();
  let checkoutEntries;
  try {
    checkoutEntries = resolveCurrentMarketplaceCartEntries(entries);
  } catch (error) {
    showToast(error?.message || 'A listing quantity changed. Review the cart before checkout.');
    return;
  }
  const items = checkoutEntries.map(({ entry, listing }) => ({
    listing_id: listing.listing_id,
    seller_id: listing.seller_id,
    item_id: listing.item_id,
    vendor_code: listing.vendor_code,
    name: listing.title,
    price: listing.price,
    currency: String(listing.currency || 'ETB').trim().toUpperCase(),
    // Send canonical decimal text. The server resolves unit/precision from
    // the seller catalog and does not trust buyer-supplied quantity metadata.
    qty: formatMarketplaceCartEntryQuantity(entry),
    category: listing.category,
    item_type: listing.item_type === 'service' ? 'service' : 'product',
  }));
  const parcelListing = checkoutEntries
    .map(({ listing }) => listing)
    .find(isParcelDeliveryListing);
  let serviceDelivery = null;
  if (parcelListing) {
    const pickupDetails = (document.getElementById('marketServicePickup')?.value || '').trim();
    const destinationDetails = (document.getElementById('marketServiceDestination')?.value || '').trim();
    const customerNote = (document.getElementById('marketServiceNote')?.value || '').trim();
    if (!pickupDetails || !destinationDetails) {
      showToast('Enter pickup and destination details for parcel delivery.');
      return;
    }
    serviceDelivery = {
      pickup_details: pickupDetails,
      destination_details: destinationDetails,
      ...(customerNote ? { customer_note: customerNote } : {}),
    };
  }
  const platform = getActivePlatform();
  const buyerProfile = platform.getCustomerProfile();
  const buyerIdentity = buyerProfile?.id != null
    ? String(buyerProfile.id)
    : (currentStaff ? String(currentStaff.id) : 'web_user');
  const totalsByCurrency = {};
  for (const { entry, listing } of checkoutEntries) {
    const currency = String(listing.currency || 'ETB').trim().toUpperCase();
    const nextTotal = (totalsByCurrency[currency] || 0) + marketplaceCartEntryLineTotal(entry);
    if (!Number.isSafeInteger(nextTotal)) {
      showToast('Marketplace checkout total exceeds supported money precision.');
      return;
    }
    totalsByCurrency[currency] = nextTotal;
  }
  const currencyCodes = Object.keys(totalsByCurrency).sort();
  const isSingleCurrency = currencyCodes.length === 1;
  const requiresCanonicalQuantityApi = checkoutEntries.some(({ entry }) => {
    const contract = marketplaceCartEntryContract(entry);
    return contract.precision > 0 || Boolean(contract.unit) || contract.singleUnitOnly;
  });
  const request = {
    buyer_id: buyerIdentity,
    buyer_identity: buyerIdentity,
    customer_name: custName,
    customer_phone: custPhone,
    items,
    ...(serviceDelivery ? { service_delivery: serviceDelivery } : {}),
  };
  const intent = { idempotencyKey: 'marketplace-' + uid(), request, createdAt: Date.now() };

  // The legacy Telegram bot handoff has no unit/precision contract. Any
  // unit-aware or fractional listing, plus every mixed-currency cart, uses
  // the canonical API so exact quantity snapshots and currency boundaries hold.
  const twaPayload = {
    type: 'marketplace',
    is_marketplace: true,
    idempotency_key: intent.idempotencyKey,
    customer_name: custName,
    customer_phone: custPhone,
    ...(serviceDelivery ? { service_delivery: serviceDelivery } : {}),
    ...(isSingleCurrency ? {
      currency: currencyCodes[0],
      total: totalsByCurrency[currencyCodes[0]],
    } : {
      currency_mode: 'MULTI',
      totals_by_currency: totalsByCurrency,
    }),
    items: items.map(item => ({ ...item, qty: Number(item.qty) })),
  };
  if (platform.id === 'telegram' && platform.isActive() && isSingleCurrency && !requiresCanonicalQuantityApi) {
    // Persist a separate handoff record before transport. Do not reuse the API
    // retry queue: an unacknowledged Telegram handoff must not be POSTed again
    // automatically, because the bot may already have received it.
    try {
      await writePendingMarketplaceTelegramHandoff(intent);
    } catch (error) {
      showToast('Could not safely record this Telegram handoff. Nothing was submitted; check device storage and try again.');
      return;
    }
    const twaResult = platform.submitOrder(twaPayload);
    if (twaResult && twaResult.ok) {
      showToast('Telegram handoff submitted; server confirmation is pending. Do not resubmit until the seller confirms the order.');
      return;
    }
    // A failed/ambiguous transport result is not proof that Telegram did not
    // receive the payload. Keep the marker and do not fall through to API checkout,
    // which could create a duplicate order if the bot received the first handoff.
    showToast('Telegram handoff could not be confirmed. Do not submit again; verify with the seller before retrying.');
    return;
  }

  // Persist the exact API request before the network side effect. If the
  // response is lost, retries reuse this key and payload after reload/reconnect.
  try {
    await writePendingMarketplaceIntent(intent);
  } catch (error) {
    showToast('Could not save checkout for safe retry. Please check device storage and try again.');
    return;
  }

  try {
    const order = await postMarketplaceCheckoutIntent(intent);
    setMarketplaceCart({});
    closeMarketCheckoutModal();
    renderMarketplace();
    showToast(`Master Order #${order.marketplace_order_id} split into ${order.sub_orders.length} tickets! ✅`);
    switchTab('queue');
  } catch (error) {
    console.warn('Marketplace checkout request did not complete:', error);
    if (Number(error?.status) >= 400 && Number(error?.status) < 500 && error.status !== 408 && error.status !== 429) {
      if (error.code === 'MARKETPLACE_PRICE_CHANGED' || error.code === 'MARKETPLACE_CURRENCY_CHANGED') {
        showToast(`${error.message} Refresh the listing and review the updated total before retrying.`);
      } else {
        showToast(error.message || `Checkout was rejected (HTTP ${error.status}). Review your cart and try again.`);
      }
      return;
    }
    showToast('Checkout outcome is pending. Your order is saved and will retry safely when online.');
  }
}

// Prevent rapid taps or concurrent UI events from creating separate intents
// before the durable pending-intent write has completed.
let marketplaceCheckoutSubmission = null;
export function submitMarketplaceOrder() {
  if (marketplaceCheckoutSubmission) return marketplaceCheckoutSubmission;
  marketplaceCheckoutSubmission = submitMarketplaceOrderOnce().finally(() => {
    marketplaceCheckoutSubmission = null;
  });
  return marketplaceCheckoutSubmission;
}
