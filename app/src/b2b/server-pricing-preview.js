import { applyPercentDiscount } from '../utils/money.js';

export function quantityToUnits(value, precision) {
  if (!Number.isInteger(precision) || precision < 0 || precision > 6) return null;
  if (typeof value === 'number'
    && (!Number.isFinite(value) || Math.abs(value) * (10 ** precision) > Number.MAX_SAFE_INTEGER)) return null;
  const text = String(value ?? '0').trim();
  const match = /^(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) return null;
  const fraction = match[2] || '';
  if (fraction.replace(/0+$/, '').length > precision) return null;
  const scale = 10n ** BigInt(precision);
  const fractionalUnits = BigInt(fraction.slice(0, precision).padEnd(precision, '0') || '0');
  return BigInt(match[1]) * scale + fractionalUnits;
}

function activeAt(rule, now) {
  if (String(rule.status || '').toLowerCase() !== 'active') return false;
  for (const [field, comparison] of [['effectiveFrom', 'from'], ['effectiveTo', 'to']]) {
    if (!rule[field]) continue;
    const timestamp = Date.parse(rule[field]);
    if (!Number.isFinite(timestamp)) return false;
    if (comparison === 'from' && timestamp > now) return false;
    if (comparison === 'to' && timestamp < now) return false;
  }
  return true;
}

export function calculateServerPreviewUnitPrice(product, quantity, snapshot) {
  if (!product || !snapshot || !Array.isArray(snapshot.products)) return null;
  const productId = String(product.id || '');
  const canonical = snapshot.products.find(item => String(item.id) === productId);
  if (!canonical) return null;

  const catalogPrice = Number(canonical.catalogPriceMinor);
  if (!Number.isSafeInteger(catalogPrice) || catalogPrice < 0) return null;
  const currentPrice = Number(product.price);
  if (!Number.isSafeInteger(currentPrice) || currentPrice !== catalogPrice) return null;

  const canonicalUnit = String(canonical.unitCode || '').trim().toLowerCase();
  const currentUnit = String(product.unit || '').trim().toLowerCase();
  if (currentUnit !== canonicalUnit) return null;
  const precision = Number(canonical.quantityPrecision);
  if (!Number.isInteger(precision) || precision < 0 || precision > 6) return null;
  const currentPrecision = Number(product.quantity_precision ?? product.quantityPrecision ?? 0);
  if (!Number.isInteger(currentPrecision) || currentPrecision !== precision) return null;

  const currency = String(canonical.currency || snapshot.currency || '').trim().toUpperCase();
  const currentCurrency = String(product.currency || product.currencyCode || '').trim().toUpperCase();
  if (currentCurrency && currentCurrency !== currency) return null;
  const now = Date.now();

  const customerRule = (snapshot.customerProductRules || []).find(rule => {
    if (String(rule.productId) !== productId || !activeAt(rule, now)) return false;
    if (currency && rule.currency && String(rule.currency).trim().toUpperCase() !== currency) return false;
    return Number.isSafeInteger(Number(rule.priceMinor)) && Number(rule.priceMinor) >= 0;
  });
  if (customerRule) return Number(customerRule.priceMinor);

  let price = catalogPrice;
  const tierDiscount = Number(snapshot.customerTier?.discountPct || 0);
  if (Number.isFinite(tierDiscount) && tierDiscount > 0 && tierDiscount <= 100) {
    price = applyPercentDiscount(price, tierDiscount);
  }
  if (!snapshot.volumeDiscountsEnabled) return price;

  const quantityUnits = quantityToUnits(quantity ?? 0, precision);
  if (quantityUnits == null) return null;
  const unitCode = String(canonical.unitCode || '').trim().toLowerCase();
  const eligible = [];
  for (const rule of snapshot.volumeDiscountRules || []) {
    if (String(rule.productId) !== productId || !activeAt(rule, now)) continue;
    if (String(rule.unitCode || '').trim().toLowerCase() !== unitCode) continue;
    if (Number(rule.quantityPrecision) !== precision) continue;
    let threshold;
    try { threshold = BigInt(String(rule.minQtyUnits)); } catch { continue; }
    if (threshold < 0n || quantityUnits < threshold) continue;
    eligible.push({ rule, threshold });
  }
  eligible.sort((a, b) => {
    if (a.threshold !== b.threshold) return a.threshold > b.threshold ? -1 : 1;
    if (a.rule.ruleType !== b.rule.ruleType) return a.rule.ruleType === 'FIXED_UNIT_PRICE' ? -1 : 1;
    return Number(a.rule.displayOrder || 0) - Number(b.rule.displayOrder || 0);
  });
  const selected = eligible[0]?.rule;
  if (!selected) return price;
  if (selected.ruleType === 'FIXED_UNIT_PRICE') {
    const fixedPrice = Number(selected.fixedUnitPriceMinor);
    return Number.isSafeInteger(fixedPrice) && fixedPrice >= 0 ? fixedPrice : price;
  }
  const discount = Number(selected.discountPct || 0);
  if (Number.isFinite(discount) && discount > 0 && discount <= 100) {
    price = applyPercentDiscount(price, discount);
  }
  return price;
}
