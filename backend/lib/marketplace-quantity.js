import {
  parseQuantityUnits,
  quantityUnitsToNumber,
  multiplyMinorByQuantityUnits,
} from './quantity.js';

export const MAX_MARKETPLACE_QUANTITY = 100000;

function marketplaceQuantityError(message, statusCode = 400, code = 'MARKETPLACE_QUANTITY_INVALID') {
  return Object.assign(new Error(message), { statusCode, code });
}

export function getMarketplaceQuantityContract(product) {
  const unit = typeof product?.unit === 'string' ? product.unit.trim().slice(0, 40) : '';
  const precision = Number(product?.quantity_precision ?? product?.quantityPrecision ?? 0);
  if (!Number.isInteger(precision) || precision < 0 || precision > 6 || (precision > 0 && !unit)) {
    throw marketplaceQuantityError('Seller catalog quantity unit and precision are invalid', 409, 'MARKETPLACE_QUANTITY_CONTRACT_INVALID');
  }
  return { unit: unit || null, quantity_precision: precision };
}

export function normalizeMarketplaceQuantity(value, product) {
  const contract = getMarketplaceQuantityContract(product);
  let quantityUnits;
  try {
    quantityUnits = parseQuantityUnits(value, contract.quantity_precision, { label: 'Marketplace quantity' });
  } catch (error) {
    throw marketplaceQuantityError(error?.message || 'Marketplace quantity is invalid');
  }
  const maximumUnits = BigInt(MAX_MARKETPLACE_QUANTITY) * (10n ** BigInt(contract.quantity_precision));
  if (BigInt(quantityUnits) > maximumUnits) {
    throw marketplaceQuantityError('Line item quantity exceeds marketplace risk limit', 409, 'MARKETPLACE_RISK_LIMIT');
  }
  return {
    qty: quantityUnitsToNumber(quantityUnits, contract.quantity_precision),
    quantity_units: quantityUnits,
    quantity_precision: contract.quantity_precision,
    unit: contract.unit,
  };
}

export function aggregateMarketplaceQuantityUnits(currentUnits, nextUnits, precision) {
  if (!Number.isInteger(precision) || precision < 0 || precision > 6
    || !Number.isSafeInteger(currentUnits) || currentUnits < 0
    || !Number.isSafeInteger(nextUnits) || nextUnits <= 0) {
    throw marketplaceQuantityError('Marketplace quantity aggregation is invalid');
  }
  const total = BigInt(currentUnits) + BigInt(nextUnits);
  const maximumUnits = BigInt(MAX_MARKETPLACE_QUANTITY) * (10n ** BigInt(precision));
  if (total <= 0n || total > maximumUnits || total > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw marketplaceQuantityError('Aggregated line item quantity exceeds marketplace risk limit', 409, 'MARKETPLACE_RISK_LIMIT');
  }
  return Number(total);
}

export function marketplaceStockQuantityUnits(value, precision) {
  const stock = Number(value);
  if (!Number.isFinite(stock) || stock < 0) {
    throw marketplaceQuantityError('Canonical inventory balance is invalid', 409, 'MARKETPLACE_INVENTORY_QUANTITY_INVALID');
  }
  if (stock === 0) return 0;
  try {
    return parseQuantityUnits(stock, precision, { label: 'Available inventory' });
  } catch {
    throw marketplaceQuantityError(
      'Canonical inventory balance exceeds the seller catalog quantity precision',
      409,
      'MARKETPLACE_INVENTORY_PRECISION_MISMATCH',
    );
  }
}

export function marketplaceQuantityNumber(quantityUnits, precision) {
  try {
    return quantityUnitsToNumber(quantityUnits, precision);
  } catch (error) {
    throw marketplaceQuantityError(error?.message || 'Marketplace quantity snapshot is invalid', 409, 'MARKETPLACE_QUANTITY_SNAPSHOT_INVALID');
  }
}

export function marketplaceQuantityLineTotal(priceMinor, quantityUnits, precision) {
  try {
    return multiplyMinorByQuantityUnits(priceMinor, quantityUnits, precision);
  } catch (error) {
    throw marketplaceQuantityError(error?.message || 'Marketplace line total is invalid', 409, 'MARKETPLACE_LINE_TOTAL_INVALID');
  }
}
