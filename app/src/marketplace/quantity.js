import {
  parseQuantityUnits,
  formatQuantityUnits,
  quantityUnitsToNumber,
  multiplyMinorByQuantityUnits,
} from '../../../shared/quantity.js';

export function marketplaceQuantityContract(listing, { strict = false } = {}) {
  const unit = typeof listing?.unit === 'string' ? listing.unit.trim().slice(0, 40) : '';
  const rawPrecision = Number(listing?.quantity_precision ?? listing?.quantityPrecision ?? 0);
  const validPrecision = Number.isInteger(rawPrecision) && rawPrecision >= 0 && rawPrecision <= 6;
  const validUnit = rawPrecision === 0 || Boolean(unit);
  if (strict && (!validPrecision || !validUnit)) {
    throw new TypeError('Marketplace quantity unit/precision contract is invalid');
  }
  const precision = validPrecision && validUnit ? rawPrecision : 0;
  const scale = 10 ** precision;
  const itemType = String(listing?.item_type ?? listing?.itemType ?? listing?.type ?? '').trim().toLowerCase();
  const serviceProfile = String(listing?.service_profile ?? listing?.serviceProfile ?? '').trim().toUpperCase();
  const singleUnitOnly = itemType === 'service'
    && ['B2C_DELIVERY', 'P2P_DELIVERY'].includes(serviceProfile);
  return {
    unit: unit || null,
    precision,
    scale,
    inputStep: singleUnitOnly ? 1 : 1 / scale,
    stepUnits: singleUnitOnly ? scale : (precision === 0 ? scale : Math.max(1, scale / 10)),
    singleUnitOnly,
  };
}

export function createMarketplaceCartEntry(listing, quantityUnits) {
  const contract = marketplaceQuantityContract(listing);
  if (!Number.isSafeInteger(quantityUnits) || quantityUnits <= 0) {
    throw new TypeError('Marketplace cart quantity must be a positive safe integer in scaled units');
  }
  if (quantityUnits > 100000 * contract.scale) {
    throw new RangeError('Marketplace quantity exceeds the supported 100,000-unit limit');
  }
  if (contract.singleUnitOnly && quantityUnits !== contract.scale) {
    throw new RangeError('Marketplace delivery service quantity must be exactly one');
  }
  return {
    listing,
    quantity_units: quantityUnits,
    quantity_precision: contract.precision,
    unit: contract.unit,
    item_type: String(listing?.item_type ?? listing?.itemType ?? listing?.type ?? 'product').trim().toLowerCase(),
    service_profile: listing?.service_profile ?? listing?.serviceProfile ?? null,
    qty: quantityUnitsToNumber(quantityUnits, contract.precision),
  };
}

export function parseMarketplaceCartQuantity(value, listing) {
  const contract = marketplaceQuantityContract(listing);
  const quantityUnits = parseQuantityUnits(value, contract.precision, {
    label: 'Marketplace cart quantity',
  });
  return createMarketplaceCartEntry(listing, quantityUnits);
}

export function marketplaceCartEntryContract(entry) {
  return marketplaceQuantityContract({
    unit: entry?.unit ?? entry?.listing?.unit,
    quantity_precision: entry?.quantity_precision ?? entry?.listing?.quantity_precision,
    item_type: entry?.item_type ?? entry?.listing?.item_type,
    service_profile: entry && Object.prototype.hasOwnProperty.call(entry, 'service_profile')
      ? entry.service_profile
      : (entry?.listing?.service_profile ?? entry?.listing?.serviceProfile),
  }, { strict: true });
}

export function marketplaceCartEntryQuantityUnits(entry) {
  const contract = marketplaceCartEntryContract(entry);
  if (Number.isSafeInteger(entry?.quantity_units) && entry.quantity_units > 0) {
    return entry.quantity_units;
  }
  return parseQuantityUnits(entry?.qty, contract.precision, {
    label: 'Marketplace cart quantity',
  });
}

export function formatMarketplaceCartEntryQuantity(entry) {
  const contract = marketplaceCartEntryContract(entry);
  return formatQuantityUnits(marketplaceCartEntryQuantityUnits(entry), contract.precision);
}

export function marketplaceCartEntryLineTotal(entry) {
  const contract = marketplaceCartEntryContract(entry);
  return multiplyMinorByQuantityUnits(
    Number(entry?.listing?.price),
    marketplaceCartEntryQuantityUnits(entry),
    contract.precision,
  );
}

/**
 * Reconcile a cart snapshot with the latest cached listing contract.
 * A unit change is never silently reinterpreted. A precision change is safe
 * only when the existing decimal quantity is exactly representable at the
 * latest precision; the server still independently resolves the contract.
 */
export function rebaseMarketplaceCartEntry(entry, listing) {
  const previousContract = marketplaceCartEntryContract(entry);
  const currentContract = marketplaceQuantityContract(listing, { strict: true });
  if (previousContract.unit !== currentContract.unit) {
    throw new Error('Marketplace listing quantity unit changed; remove and add the item again.');
  }
  const previousUnits = marketplaceCartEntryQuantityUnits(entry);
  const decimalIntent = formatQuantityUnits(previousUnits, previousContract.precision);
  const currentUnits = parseQuantityUnits(decimalIntent, currentContract.precision, {
    label: 'Marketplace cart quantity',
  });
  return createMarketplaceCartEntry(listing, currentUnits);
}

export function marketplaceCartEntryIsFractional(entry) {
  const contract = marketplaceCartEntryContract(entry);
  return marketplaceCartEntryQuantityUnits(entry) % contract.scale !== 0;
}

export function marketplaceCartEntryStepperUnits(entryOrListing) {
  const listing = entryOrListing?.listing || entryOrListing;
  return marketplaceQuantityContract(listing).stepUnits;
}
