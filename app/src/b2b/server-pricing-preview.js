import { applyPercentDiscount } from '../utils/money.js';

export function quantityToUnits(value, precision) {
  const text = String(value ?? '0').trim();
  const match = /^(\\d+)(?:\\.(\\d+))?$/.exec(text);
  if (!match || !Number.isInteger(precision) || precision < 0 || precision > 6) return null;
  const fraction = match[2] || '';
  if (fraction.replace(/0+$/, '').length > precision) return null;
  const scale = 10n ** BigInt(precision);
  const fractionalUnits = BigInt(fraction.slice(0, precision).padEnd(precision, '0') || '0');
  return BigInt(match[1]) * scale + fractionalUnits;
}

export function calculateServerPreviewUnitPrice(product, quantity, preview) {
  const productId = String(product.id || '');
  const unitCode = String(product.unit || '').trim().toLowerCase();
  const precision = Number(product.quantity_precision ?? product.quantityPrecision ?? 0);
  const now = Date.now();
  const customerRule = (preview.customerPricingRules || []).find(rule => {
    if (String(rule.productId) !== productId || String(rule.status || '').toLowerCase() !== 'active') return false;
    const currency = String(product.currency || config.currency || '').toUpperCase();
    if (currency && rule.currency && String(rule.currency).toUpperCase() !== currency) return false;
    if (rule.effectiveFrom && Date.parse(rule.effectiveFrom) > now) return false;
    if (rule.effectiveTo && Date.parse(rule.effectiveTo) < now) return false;
    return Number.isSafeInteger(Number(rule.priceMinor));
  });
  if (customerRule) return Math.max(0, Number(customerRule.priceMinor));

  let price = Number(product.price);
  if (!Number.isSafeInteger(price)) return Math.max(0, Number(product.price) || 0);
  if (preview.customerTier?.discountPct) price = applyPercentDiscount(price, preview.customerTier.discountPct);
  if (!preview.volumeDiscountsEnabled) return Math.max(0, price);

  const quantityUnits = quantityToUnits(quantity || 0, precision);
  if (quantityUnits == null) return Math.max(0, price);
  const eligible = (preview.volumeDiscountRules || []).filter(rule => {
    if (String(rule.productId) !== productId || String(rule.unitCode || '').trim().toLowerCase() !== unitCode
      || String(rule.status || '').toLowerCase() !== 'active'
      || Number(rule.quantityPrecision ?? 0) !== precision) return false;
    try { return quantityUnits >= BigInt(String(rule.minQtyUnits)); } catch { return false; }
  }).sort((a, b) => {
    const left = BigInt(String(a.minQtyUnits));
    const right = BigInt(String(b.minQtyUnits));
    if (left !== right) return left > right ? -1 : 1;
    if (a.ruleType !== b.ruleType) return a.ruleType === 'FIXED_UNIT_PRICE' ? -1 : 1;
    return Number(a.displayOrder || 0) - Number(b.displayOrder || 0);
  });
  const volumeRule = eligible[0];
  if (!volumeRule) return Math.max(0, price);
  if (volumeRule.ruleType === 'FIXED_UNIT_PRICE') {
    const fixed = Number(volumeRule.fixedUnitPriceMinor);
    return Number.isSafeInteger(fixed) && fixed >= 0 ? fixed : Math.max(0, price);
  }
  return Math.max(0, applyPercentDiscount(price, Number(volumeRule.discountPct || 0)));
}

