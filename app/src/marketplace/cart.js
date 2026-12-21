// marketplace/cart.js
// Phase 6 extraction (see modularization plan §5): the marketplace cart
// (per-listing qty) and the sticky multi-vendor cart bar — moved out of
// main.js unchanged.
//
// NOTE on the ./listings.js import below: this is a harmless circular
// import — listings.js imports marketplaceCart/updateMultiCartBar from
// here for renderMarketplace(), and this file imports marketplaceListings
// back from listings.js to look up a listing by id. Neither call happens
// at module-evaluation time, only later from a click handler, by which
// point both modules have finished loading. Same pattern products/render.js
// documents for its own sibling modules.
import { marketplaceListings, renderMarketplace } from './listings.js';
import { formatMoney } from '../utils/money.js';
import { calculateMarketplaceCartSummary } from './cart-totals.js';
import { showToast } from '../ui/toast.js';
import {
  createMarketplaceCartEntry,
  parseMarketplaceCartQuantity,
  marketplaceCartEntryQuantityUnits,
  marketplaceCartEntryStepperUnits,
  rebaseMarketplaceCartEntry,
  marketplaceQuantityContract,
} from './quantity.js';

export let marketplaceCart = Object.create(null); // { listing_id: { listing, qty, quantity_units, quantity_precision, unit } }
export function setMarketplaceCart(next) {
  marketplaceCart = Object.assign(Object.create(null), next && typeof next === 'object' ? next : {});
}

export function updateMarketCartQty(listingId, delta) {
  const listing = marketplaceListings.find(l => l.listing_id === listingId);
  if (!listing) return;
  const change = Number(delta);
  if (!Number.isSafeInteger(change) || change === 0) return;

  let currentUnits = 0;
  const existing = marketplaceCart[listingId];
  const currentContract = marketplaceQuantityContract(listing);
  if (existing && currentContract.singleUnitOnly && change < 0) {
    // Delivery services are a one-line selection; remove the selection as a
    // whole, including when an older cart snapshot had an invalid quantity.
    delete marketplaceCart[listingId];
    renderMarketplace();
    return;
  }
  if (existing && currentContract.singleUnitOnly && change > 0) {
    showToast('This delivery service can only be added once.');
    return;
  }
  if (existing) {
    try {
      const rebased = rebaseMarketplaceCartEntry(existing, listing);
      currentUnits = marketplaceCartEntryQuantityUnits(rebased);
    } catch (error) {
      showToast(error?.message || 'This listing quantity changed. Remove it and add it again.');
      return;
    }
  }

  const stepUnits = marketplaceCartEntryStepperUnits(listing);
  const nextUnits = currentUnits + change * stepUnits;
  if (!Number.isSafeInteger(nextUnits)) {
    showToast('Marketplace quantity exceeds the supported range.');
    return;
  }
  if (nextUnits <= 0) {
    delete marketplaceCart[listingId];
  } else {
    try {
      marketplaceCart[listingId] = createMarketplaceCartEntry(listing, nextUnits);
    } catch (error) {
      showToast(error?.message || 'Enter a valid Marketplace quantity.');
      return;
    }
  }
  renderMarketplace();
}

export function updateMarketCartQuantity(listingId, rawQuantity) {
  const listing = marketplaceListings.find(l => l.listing_id === listingId);
  if (!listing) return;
  const raw = String(rawQuantity ?? '').trim();
  if (!raw || Number(raw) === 0) {
    delete marketplaceCart[listingId];
    renderMarketplace();
    return;
  }
  const existing = marketplaceCart[listingId];
  if (existing) {
    const previousUnit = existing.unit ?? existing.listing?.unit ?? null;
    const currentUnit = marketplaceQuantityContract(listing).unit;
    if (previousUnit !== currentUnit) {
      showToast('This listing quantity unit changed. Remove it and add it again.');
      renderMarketplace();
      return;
    }
  }
  try {
    marketplaceCart[listingId] = parseMarketplaceCartQuantity(raw, listing);
  } catch (error) {
    showToast(error?.message || 'Enter a valid quantity for this listing.');
  }
  renderMarketplace();
}

export function updateMultiCartBar() {
  const bar = document.getElementById('multiCartBar');
  if (!bar) return;

  const entries = Object.values(marketplaceCart);
  if (entries.length === 0) {
    bar.style.display = 'none';
    return;
  }

  const summary = calculateMarketplaceCartSummary(entries);
  bar.style.display = 'flex';
  document.getElementById('multiCartSummary').innerText =
    `${summary.itemCount} item${summary.itemCount === 1 ? '' : 's'} in cart`;
  document.getElementById('multiCartStalls').innerText =
    `Across ${summary.stallCount} vendor stall${summary.stallCount === 1 ? '' : 's'}`;
  document.getElementById('multiCartTotal').innerText = summary.totalsByCurrency
    .map(([currency, amount]) => `${formatMoney(amount, currency)} ${currency}`)
    .join(' + ');
}
