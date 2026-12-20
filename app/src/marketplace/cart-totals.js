/**
 * Calculate the Marketplace cart summary without combining unlike currencies.
 * Quantities use the shared scaled-integer contract; monetary totals remain
 * integer minor units and are rounded exactly per line.
 */
import { marketplaceCartEntryLineTotal } from './quantity.js';

export function calculateMarketplaceCartSummary(entries) {
  const totals = new Map();
  const stalls = new Set();
  let itemCount = 0;

  for (const entry of entries) {
    const listing = entry?.listing || {};
    const unitPriceMinor = Number(listing.price);
    if (!Number.isSafeInteger(unitPriceMinor) || unitPriceMinor < 0) {
      throw new TypeError('Marketplace listing price must be a non-negative integer in minor units');
    }

    const currency = String(listing.currency || 'ETB').trim().toUpperCase() || 'ETB';
    const lineTotalMinor = marketplaceCartEntryLineTotal(entry);
    if (!Number.isSafeInteger(lineTotalMinor) || lineTotalMinor < 0) {
      throw new RangeError('Marketplace cart line total exceeds supported money precision');
    }

    itemCount += 1;
    const currencyTotal = (totals.get(currency) || 0) + lineTotalMinor;
    if (!Number.isSafeInteger(currencyTotal)) {
      throw new RangeError('Marketplace cart currency total exceeds supported money precision');
    }
    totals.set(currency, currencyTotal);
    stalls.add(String(listing.seller_name || listing.seller_id || ''));
  }

  return {
    itemCount,
    stallCount: stalls.size,
    totalsByCurrency: [...totals.entries()].sort(([a], [b]) => a.localeCompare(b)),
  };
}
