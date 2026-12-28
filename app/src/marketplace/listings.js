// marketplace/listings.js
// Phase 6 extraction (see modularization plan §5): the "Global Hybrid
// Marketplace Client Engine" — cached/fetched listings, search/category
// filtering, and the marketplace product grid — moved out of main.js
// unchanged.
//
// NOTE on the ../sync/catalog.js import: sanitizeRemoteListings is a
// trust-boundary sanitizer for anything arriving from a synced feed. It
// already lived in sync/catalog.js as of Phase 5 (its only caller,
// fetchMarketplaceListings, was still in main.js at the time — see that
// file's note). This is the same category of narrow, explicit cross-layer
// import the plan's §4 describes (sync/ sits alongside storage/ as
// data-layer code every feature may call into), not a feature-to-feature
// reach-in.
import { config } from '../state.js';
import { escapeHtml, escapeAttr } from '../utils/index.js';
import { formatMoney } from '../utils/money.js';
import { loadJSON, saveJSON } from '../storage/json.js';
import { sanitizeRemoteListings } from '../sync/catalog.js';
import { t } from '../ui/i18n.js';
import { marketplaceCart, updateMultiCartBar } from './cart.js';
import { renderMarketplaceRequirementRecovery, bindMarketplaceRequirementRecovery } from './requirements.js';
import {
  formatMarketplaceCartEntryQuantity,
  marketplaceQuantityContract,
  rebaseMarketplaceCartEntry,
} from './quantity.js';

// Phase 4: seed/fallback prices below are in integer minor units (birr
// cents), matching the convention every product/order price in the app
// now uses (see utils/money.js) — 12000 = 120.00 ETB, not 12000 ETB. This
// is only ever shown until the first real fetchMarketplaceListings() call
// replaces it with the server's own (also minor-unit) catalog data.
export let marketplaceListings = loadJSON('ledger_marketplace_listings', [
  { listing_id: '123456789_1', seller_id: '123456789', item_id: '1', title: 'Yirgacheffe Pour-Over', price: 12000, currency: 'ETB', category: 'Coffee', seller_name: 'Blue Nile Coffee Roasters', vendor_code: 'SC1001', is_available: true },
  { listing_id: '123456789_2', seller_id: '123456789', item_id: '2', title: 'Sidama Washed Beans (250g)', price: 45000, currency: 'ETB', category: 'Coffee', seller_name: 'Blue Nile Coffee Roasters', vendor_code: 'SC1001', is_available: true },
  { listing_id: '987654321_1', seller_id: '987654321', item_id: '1', title: 'Handwoven Habesha Shawl', price: 85000, currency: 'ETB', category: 'Apparel', seller_name: 'Addis Artisan Crafts', vendor_code: 'SC2002', is_available: true },
  { listing_id: '987654321_2', seller_id: '987654321', item_id: '2', title: 'Hand-Carved Clay Incense Burner', price: 30000, currency: 'ETB', category: 'Crafts', seller_name: 'Addis Artisan Crafts', vendor_code: 'SC2002', is_available: true },
  { listing_id: '555444333_1', seller_id: '555444333', item_id: '1', title: 'Raw Organic Forest Honey (500g)', price: 38000, currency: 'ETB', category: 'Food', seller_name: 'Bale Mountain Botanicals', vendor_code: 'SC3003', is_available: true }
]);
function setMarketplaceListings(next) { marketplaceListings = next; }

let marketSearchQuery = '';
let marketActiveCategory = 'ALL';
let marketplaceSellerCandidates = [];
let marketplacePublicSupplierCandidates = [];

function renderMarketplacePublicSuppliers() {
  if (!marketplacePublicSupplierCandidates.length) return '';
  return `
    <section class="market-public-suppliers" aria-label="Public Supplier Network profiles">
      <div class="market-public-suppliers-heading">
        <h3>Public supplier network</h3>
        <small>Supplier profiles explicitly published for public discovery</small>
      </div>
      <div class="market-public-suppliers-list">
        ${marketplacePublicSupplierCandidates.map(candidate => {
          const profile = candidate.profile || {};
          const name = profile.displayName || candidate.organization?.name || 'Public supplier';
          const categories = Array.isArray(profile.businessCategories) ? profile.businessCategories.slice(0, 3) : [];
          const products = Array.isArray(candidate.catalog) ? candidate.catalog.map(item => item.productName).filter(Boolean).slice(0, 3) : [];
          const capabilities = Array.isArray(candidate.capabilities) ? candidate.capabilities.map(item => item.name).filter(Boolean).slice(0, 3) : [];
          const offerings = [...new Set([...products, ...capabilities])];
          return `
            <article class="market-public-supplier-card">
              <strong>${escapeHtml(name)}</strong>
              ${profile.description ? `<p>${escapeHtml(profile.description)}</p>` : ''}
              ${categories.length ? `<small>${escapeHtml(categories.join(' · '))}</small>` : ''}
              ${offerings.length ? `<span>Products / capabilities: ${escapeHtml(offerings.join(' · '))}</span>` : ''}
              ${profile.serviceSummary ? `<small>${escapeHtml(profile.serviceSummary)}</small>` : ''}
              <small class="market-public-supplier-disclaimer">Public supplier profile. Not a quote, stock confirmation or supply commitment.</small>
            </article>`;
        }).join('')}
      </div>
    </section>`;
}
let marketplaceSellerDiscoveryTimer = null;
let marketplaceSellerDiscoveryRequest = 0;

function renderMarketplaceSellerDiscovery() {
  if (!marketplaceSellerCandidates.length) return '';
  return `
    <section class="market-seller-discovery" aria-label="Marketplace sellers">
      <div class="market-seller-discovery-heading">
        <h3>Sellers with Marketplace presence</h3>
        <small>Organizations with catalog items currently listed on Marketplace</small>
      </div>
      <div class="market-seller-discovery-list">
        ${marketplaceSellerCandidates.map(candidate => {
          const organization = candidate.organization || {};
          const name = organization.name || 'Marketplace seller';
          const count = Number(candidate.marketplacePresence?.listingCount || 0);
          return `
            <article class="market-seller-discovery-card">
              <strong>${escapeHtml(name)}</strong>
              <span>${count} listed catalog item${count === 1 ? '' : 's'}</span>
              <small>${escapeHtml([organization.country, organization.currency].filter(Boolean).join(' · '))}</small>
            </article>
          `;
        }).join('')}
      </div>
    </section>`;
}

export async function fetchMarketplaceSellerDiscovery(search = marketSearchQuery) {
  const requestId = ++marketplaceSellerDiscoveryRequest;
  const syncBase = config.syncUrl || window.location.origin;
  const params = new URLSearchParams({
    providers: 'commerce.marketplace,commerce.organization,supplier-network.public',
    limit: '50',
  });
  if (String(search || '').trim()) params.set('search', String(search).trim());
  try {
    const response = await fetch(`${syncBase.replace(/\/$/, '')}/api/discovery?${params.toString()}`);
    if (!response.ok) throw new Error(`Discovery request failed: ${response.status}`);
    const data = await response.json();
    if (requestId !== marketplaceSellerDiscoveryRequest) return;
    const candidates = Array.isArray(data.candidates) ? data.candidates : [];
    marketplaceSellerCandidates = candidates
      .filter(candidate => candidate?.entityType === 'seller_organization')
      .slice(0, 12);
    marketplacePublicSupplierCandidates = candidates
      .filter(candidate => candidate?.entityType === 'supplier' && candidate?.source === 'supplier-network.public')
      .slice(0, 12);
    renderMarketplace();
  } catch (error) {
    if (requestId !== marketplaceSellerDiscoveryRequest) return;
    console.warn('[Marketplace] Public seller discovery unavailable:', error);
    marketplaceSellerCandidates = [];
    marketplacePublicSupplierCandidates = [];
    renderMarketplace();
  }
}


export async function discoverPublicSuppliersForRequirement(draft) {
  const need = String(draft?.need || '').trim();
  if (!need) return [];
  const syncBase = config.syncUrl || window.location.origin;
  const params = new URLSearchParams({
    providers: 'commerce.marketplace,commerce.organization,supplier-network.public',
    search: need,
    limit: '30',
  });
  const response = await fetch(`${syncBase.replace(/\/$/, '')}/api/discovery?${params.toString()}`);
  if (!response.ok) throw new Error(`Public supplier discovery failed: ${response.status}`);
  const data = await response.json();
  return (Array.isArray(data.candidates) ? data.candidates : [])
    .filter(candidate => candidate?.entityType === 'supplier' && candidate?.source === 'supplier-network.public')
    .slice(0, 8);
}

export async function fetchMarketplaceListings() {
  const syncBase = config.syncUrl || window.location.origin;
  try {
    const res = await fetch(`${syncBase.replace(/\/$/, '')}/api/marketplace/search`);
    if (res.ok) {
      const data = await res.json();
      if (data.results && data.results.length) {
        setMarketplaceListings(sanitizeRemoteListings(data.results));
        // Refresh price and metadata snapshots when the listing contract remains
        // compatible. Never silently reinterpret a cart quantity after a unit
        // or precision change; keep the old snapshot visible with a warning.
        for (const [listingId, entry] of Object.entries(marketplaceCart)) {
          const currentListing = marketplaceListings.find(item => item.listing_id === listingId);
          if (!currentListing) continue;
          try {
            marketplaceCart[listingId] = rebaseMarketplaceCartEntry(entry, currentListing);
          } catch (error) {
            const previousUnit = entry.unit ?? entry.listing?.unit ?? null;
            const currentUnit = typeof currentListing.unit === 'string' && currentListing.unit.trim()
              ? currentListing.unit.trim().slice(0, 40) : null;
            if (previousUnit === currentUnit) {
              marketplaceCart[listingId] = { ...entry, listing: currentListing };
            }
          }
        }
        saveJSON('ledger_marketplace_listings', marketplaceListings);
        renderMarketplace();
      }
    }
  } catch (e) {
    console.log('[Marketplace] Offline mode — using cached marketplace listings:', e);
  }
  void fetchMarketplaceSellerDiscovery(marketSearchQuery);
}

export function onMarketSearchInput(val) {
  marketSearchQuery = (val || '').trim().toLowerCase();
  marketplaceSellerDiscoveryRequest += 1; // Invalidate an older in-flight query immediately, before debounce.
  const clearBtn = document.getElementById('clearMarketSearchBtn');
  if (clearBtn) clearBtn.style.display = marketSearchQuery ? 'block' : 'none';
  renderMarketplace();
  clearTimeout(marketplaceSellerDiscoveryTimer);
  marketplaceSellerDiscoveryTimer = setTimeout(() => {
    void fetchMarketplaceSellerDiscovery(marketSearchQuery);
  }, 250);
}

export function clearMarketSearch() {
  const input = document.getElementById('marketSearchInput');
  if (input) input.value = '';
  marketSearchQuery = '';
  marketplaceSellerDiscoveryRequest += 1;
  const clearBtn = document.getElementById('clearMarketSearchBtn');
  if (clearBtn) clearBtn.style.display = 'none';
  renderMarketplace();
  clearTimeout(marketplaceSellerDiscoveryTimer);
  void fetchMarketplaceSellerDiscovery('');
}

// Takes the clicked pill element (not a raw category string) — see the
// button markup below for why. A category value comes from marketplace
// listing data (potentially another seller's, over the wire), so it
// can't be trusted to interpolate into an inline handler's JS string:
// escapeHtml() only encodes &, <, > (safe for HTML text/attribute
// content) but not a bare single quote, so a category containing one
// could break out of the onclick="...('...')" string and run arbitrary
// script. Reading it back off a data-* attribute (itself escaped for
// the *attribute* context via escapeAttr, not escapeHtml) sidesteps the
// JS-string-escaping problem entirely instead of trying to get it right
// inline.
export function setMarketCategory(el) {
  marketActiveCategory = typeof el === 'string' ? el : el.dataset.cat;
  renderMarketplace();
}

export function renderMarketplace() {
  const container = document.getElementById('marketProductList');
  const pillsContainer = document.getElementById('marketCategoryPills');
  if (!container) return;

  // Render Category Pills
  if (pillsContainer) {
    const categories = ['ALL', ...new Set(marketplaceListings.map(l => l.category || 'General'))];
    pillsContainer.innerHTML = categories.map(cat => `
      <button type="button" class="cat-pill ${marketActiveCategory === cat ? 'active' : ''}" data-cat="${escapeAttr(cat)}" onclick="setMarketCategory(this)">
        ${escapeHtml(cat)}
      </button>
    `).join('');
  }

  // Filter listings
  let filtered = marketplaceListings.filter(item => {
    if (marketActiveCategory !== 'ALL' && (item.category || 'General').toLowerCase() !== marketActiveCategory.toLowerCase()) {
      return false;
    }
    if (marketSearchQuery) {
      const matchTitle = (item.title || '').toLowerCase().includes(marketSearchQuery);
      const matchCat = (item.category || '').toLowerCase().includes(marketSearchQuery);
      const matchSeller = (item.seller_name || '').toLowerCase().includes(marketSearchQuery);
      const matchCode = (item.vendor_code || '').toLowerCase().includes(marketSearchQuery);
      if (!matchTitle && !matchCat && !matchSeller && !matchCode) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty">
        <svg class="icon"><use href="#i-search"/></svg> No items found matching "${escapeHtml(marketSearchQuery || marketActiveCategory)}"<br>
        <small style="opacity:0.7;">Try another search or describe what you need below.</small>
      </div>` + renderMarketplaceSellerDiscovery() + renderMarketplacePublicSuppliers() + renderMarketplaceRequirementRecovery(marketSearchQuery, true);
    bindMarketplaceRequirementRecovery(container, renderMarketplace, discoverPublicSuppliersForRequirement);
    return;
  }

  container.innerHTML = filtered.map(item => {
    const inCart = marketplaceCart[item.listing_id];
    const qty = inCart ? formatMarketplaceCartEntryQuantity(inCart) : '0';
    const quantityContract = marketplaceQuantityContract(item);
    const cartUnit = inCart ? inCart.unit : quantityContract.unit;
    const previousQuantityContract = inCart
      ? marketplaceQuantityContract(inCart, { strict: true })
      : null;
    const unitChanged = Boolean(inCart) && (inCart.unit ?? null) !== (quantityContract.unit ?? null);
    const precisionChanged = Boolean(inCart)
      && Number(inCart.quantity_precision ?? 0) !== quantityContract.precision;
    const deliveryRuleChanged = Boolean(inCart)
      && previousQuantityContract.singleUnitOnly !== quantityContract.singleUnitOnly;
    const step = quantityContract.inputStep;
    const displayedQty = quantityContract.singleUnitOnly && !inCart ? '1' : qty;
    const curr = item.currency || 'ETB';
    const sName = item.seller_name || 'Community Stall';
    const vCode = item.vendor_code || item.seller_id;

    return `
      <div class="product-row" style="flex-direction:column; align-items:stretch; gap:8px;">
        <div style="display:flex; justify-content:space-between; align-items:flex-start;">
          <div>
            <div style="font-weight:700; font-size:15px; color:var(--ink);">${escapeHtml(item.title)}</div>
            ${item.item_type === 'service' ? `<span class="prod-badge unit">${escapeHtml(t('service'))}</span>` : ''}
            <div style="display:flex; align-items:center; gap:6px; margin-top:4px;">
              <span class="stall-badge"><svg class="icon icon-sm"><use href="#i-store"/></svg> ${escapeHtml(sName)} (${escapeHtml(vCode)})</span>
              <span style="font-size:11px; opacity:0.7;">${escapeHtml(item.category || 'General')}</span>
            </div>
          </div>
          <div style="font-family:var(--mono); font-weight:700; font-size:15px; color:var(--teal); text-align:right;">
            ${formatMoney(item.price, curr)} ${escapeHtml(curr)}
            ${quantityContract.unit ? `<small class="market-unit-price">per ${escapeHtml(quantityContract.unit)}</small>` : ''}
          </div>
        </div>
        <div class="market-quantity-row">
          <label class="market-quantity-control">
            <span>Quantity${cartUnit ? ` (${escapeHtml(cartUnit)})` : ''}</span>
            <input
              class="market-qty-input"
              type="number"
              inputmode="decimal"
              min="0"
              max="100000"
              step="${step}"
              value="${escapeAttr(displayedQty)}"
              ${quantityContract.singleUnitOnly ? 'disabled' : ''}
              aria-label="Quantity${cartUnit ? ` in ${escapeAttr(cartUnit)}` : ''}"
              data-listing-id="${escapeAttr(item.listing_id)}"
              onchange="updateMarketCartQuantity(this.dataset.listingId, this.value)"
            >
          </label>
          <div class="stepper ${quantityContract.singleUnitOnly ? 'single-unit' : ''}">
            <button type="button" aria-label="Decrease quantity" data-listing-id="${escapeAttr(item.listing_id)}" ${quantityContract.singleUnitOnly && !inCart ? 'disabled' : ''} onclick="updateMarketCartQty(this.dataset.listingId, -1)">−</button>
            <button type="button" aria-label="${quantityContract.singleUnitOnly ? (inCart ? 'Already added' : 'Add one delivery service') : 'Increase quantity'}" data-listing-id="${escapeAttr(item.listing_id)}" ${quantityContract.singleUnitOnly && inCart ? 'disabled' : ''} onclick="updateMarketCartQty(this.dataset.listingId, 1)">${quantityContract.singleUnitOnly ? (inCart ? 'Added' : 'Add') : '+'}</button>
          </div>
        </div>
        ${unitChanged
          ? '<small class="market-quantity-warning">Listing unit changed. Set quantity to 0, then add it again.</small>'
          : (deliveryRuleChanged && quantityContract.singleUnitOnly
            ? '<small class="market-quantity-warning">This delivery service now requires exactly one unit. Remove it and add it again.</small>'
            : (precisionChanged
              ? '<small class="market-quantity-warning">Quantity precision changed. Adjust the quantity to the new step or remove and re-add it.</small>'
              : (deliveryRuleChanged ? '<small class="market-quantity-warning">Delivery quantity rules changed. Review the cart selection.</small>' : '')))}
      </div>
    `;
  }).join('') + renderMarketplaceSellerDiscovery() + renderMarketplacePublicSuppliers() + renderMarketplaceRequirementRecovery(marketSearchQuery, false);

  bindMarketplaceRequirementRecovery(container, renderMarketplace, discoverPublicSuppliersForRequirement);
  updateMultiCartBar();
}
