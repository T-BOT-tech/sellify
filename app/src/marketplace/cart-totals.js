/**
 * Calculate the Marketplace cart summary without combining unlike currencies.
 * Amounts are in integer minor units and remain grouped by transaction currency.
 */
export function calculateMarketplaceCartSummary(entries) {
  const totals = new Map();
  const stalls = new Set();
  let totalQuantity = 0;

  for (const entry of entries) {
    const listing = entry?.listing || {};
    const quantity = Number(entry?.qty);
    const unitPriceMinor = Number(listing.price);
    if (!Number.isSafeInteger(quantity) || quantity < 0) {
      throw new TypeError('Marketplace cart quantity must be a non-negative safe integer until fractional checkout is supported');
    }
    if (!Number.isSafeInteger(unitPriceMinor) || unitPriceMinor < 0) {
      throw new TypeError('Marketplace listing price must be a non-negative integer in minor units');
    }

    const currency = String(listing.currency || 'ETB').trim().toUpperCase() || 'ETB';
    const lineTotalMinor = unitPriceMinor * quantity;
    if (!Number.isSafeInteger(lineTotalMinor)) {
      throw new RangeError('Marketplace cart line total exceeds supported money precision');
    }

    totalQuantity += quantity;
    if (!Number.isSafeInteger(totalQuantity)) {
      throw new RangeError('Marketplace cart quantity total exceeds supported integer precision');
    }
    totals.set(currency, (totals.get(currency) || 0) + lineTotalMinor);
    stalls.add(String(listing.seller_name || listing.seller_id || ''));
  }

  for (const amount of totals.values()) {
    if (!Number.isSafeInteger(amount)) {
      throw new RangeError('Marketplace cart currency total exceeds supported money precision');
    }
  }

  return {
    totalQuantity,
    stallCount: stalls.size,
    totalsByCurrency: [...totals.entries()].sort(([a], [b]) => a.localeCompare(b)),
  };
}
