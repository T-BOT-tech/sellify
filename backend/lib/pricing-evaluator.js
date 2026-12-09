// Canonical, pure commercial price evaluation.
// Pricing computes a contextual result; Commerce persists the accepted snapshot.
// This module has no database, browser, tenant, or authorization side effects.
const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);

function pricingError(message, code) {
  return Object.assign(new Error(message), { code, statusCode: 409 });
}

function parseQuantityUnits(value, precision) {
  const raw = String(value ?? '').trim();
  const match = raw.match(/^(?:0|[1-9][0-9]*)(?:\.([0-9]+))?$/);
  if (!match) throw pricingError('Quantity must be a positive decimal value', 'PRICING_QUANTITY_INVALID');
  const fraction = (match[1] || '').replace(/0+$/, '');
  if (fraction.length > precision) {
    throw pricingError('Quantity exceeds Catalog precision', 'PRICING_QUANTITY_PRECISION_EXCEEDED');
  }
  const scale = 10n ** BigInt(precision);
  const whole = BigInt(raw.split('.')[0]);
  const fractionUnits = BigInt((fraction || '').padEnd(precision, '0') || '0');
  const units = whole * scale + fractionUnits;
  if (units <= 0n || units > MAX_SAFE) {
    throw pricingError('Quantity must be positive and within the supported range', 'PRICING_QUANTITY_INVALID');
  }
  return units;
}

function formatQuantity(units, precision) {
  const scale = 10n ** BigInt(precision);
  const whole = units / scale;
  if (precision === 0) return String(whole);
  const fraction = String(units % scale).padStart(precision, '0').replace(/0+$/, '');
  return fraction ? String(whole) + '.' + fraction : String(whole);
}

function normalizePercent(value, label) {
  const pct = Number(value);
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
    throw pricingError(label + ' must be between 0 and 100', 'PRICING_DISCOUNT_INVALID');
  }
  return pct;
}

function applyPercentDiscount(minor, pct) {
  if (pct === 0) return minor;
  return Math.max(0, Math.round(minor * (1 - pct / 100)));
}

function activeAt(rule, evaluatedAt) {
  if (!rule || String(rule.status || 'active').toLowerCase() !== 'active') return false;
  const from = rule.effectiveFrom ?? rule.effective_from ?? null;
  const to = rule.effectiveTo ?? rule.effective_to ?? null;
  const instant = Date.parse(evaluatedAt);
  const start = from == null || from === '' ? null : Date.parse(from);
  const end = to == null || to === '' ? null : Date.parse(to);
  if ((from != null && from !== '' && !Number.isFinite(start))
    || (to != null && to !== '' && !Number.isFinite(end))
    || (start != null && end != null && start > end)) {
    throw pricingError('Pricing rule has an invalid effective window', 'PRICING_RULE_EFFECTIVE_WINDOW_INVALID');
  }
  return (start == null || start <= instant) && (end == null || end >= instant);
}

function lineTotal(unitPriceMinor, quantityUnits, precision) {
  const numerator = BigInt(unitPriceMinor) * quantityUnits;
  const denominator = 10n ** BigInt(precision);
  const rounded = (numerator + denominator / 2n) / denominator;
  if (rounded > MAX_SAFE) throw pricingError('Evaluated line total exceeds the supported money range', 'PRICING_AMOUNT_OUT_OF_RANGE');
  return Number(rounded);
}

/**
 * Evaluate one Catalog line.
 *
 * Profiles preserve the current channel contracts:
 * - QUOTE: canonical customer/product fixed price, otherwise Catalog base.
 * - POS: canonical customer/product fixed price first; otherwise the existing
 *   B2B tier discount followed by the best matching volume discount.
 * - STANDARD: Catalog base unless a canonical customer/product rule applies.
 *
 * POS tier/volume inputs must be loaded by a trusted server-side caller. Never
 * pass browser-authored discounts or price totals as authoritative inputs.
 */
export function evaluatePrice(input = {}) {
  const profile = String(input.profile || 'STANDARD').trim().toUpperCase();
  if (!['STANDARD', 'QUOTE', 'POS'].includes(profile)) {
    throw pricingError('Unsupported pricing profile', 'PRICING_PROFILE_UNSUPPORTED');
  }
  const currency = String(input.currency || '').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) {
    throw pricingError('A canonical three-letter currency is required', 'PRICING_CURRENCY_INVALID');
  }
  const basePriceMinor = Number(input.catalogPriceMinor);
  if (!Number.isSafeInteger(basePriceMinor) || basePriceMinor < 0) {
    throw pricingError('Catalog price must be a non-negative integer minor-unit amount', 'PRICING_CATALOG_PRICE_INVALID');
  }
  const precision = Number(input.quantityPrecision ?? 0);
  if (!Number.isInteger(precision) || precision < 0 || precision > 6) {
    throw pricingError('Catalog quantity precision must be between 0 and 6', 'PRICING_QUANTITY_PRECISION_INVALID');
  }
  const quantityUnits = parseQuantityUnits(input.quantity ?? 1, precision);
  const evaluatedAtValue = input.evaluatedAt == null ? new Date().toISOString() : String(input.evaluatedAt);
  const evaluatedAtMillis = Date.parse(evaluatedAtValue);
  if (!Number.isFinite(evaluatedAtMillis)) {
    throw pricingError('Evaluation timestamp must be a valid ISO-8601 instant', 'PRICING_EVALUATION_TIME_INVALID');
  }
  const evaluatedAt = new Date(evaluatedAtMillis).toISOString();

  const appliedRules = [];
  let unitPriceMinor = basePriceMinor;
  let source = 'CATALOG_BASE';
  const fixedRule = input.customerPriceRule || null;
  if (fixedRule && activeAt(fixedRule, evaluatedAt)) {
    const ruleCurrency = String(fixedRule.currency || currency).trim().toUpperCase();
    const fixedPrice = Number(fixedRule.priceMinor ?? fixedRule.price_minor);
    if (ruleCurrency !== currency) {
      throw pricingError('Customer price currency must match the Catalog currency', 'PRICING_CURRENCY_MISMATCH');
    }
    if (!Number.isSafeInteger(fixedPrice) || fixedPrice < 0) {
      throw pricingError('Customer price must be a non-negative integer minor-unit amount', 'PRICING_CUSTOMER_PRICE_INVALID');
    }
    unitPriceMinor = fixedPrice;
    source = 'CUSTOMER_PRODUCT_FIXED';
    appliedRules.push({
      type: 'CUSTOMER_PRODUCT_FIXED',
      id: String(fixedRule.id || ''),
      priceMinor: fixedPrice,
      currency,
    });
  } else if (profile === 'POS') {
    const tier = input.customerTier && String(input.customerTier.status || 'active').toLowerCase() === 'active'
      ? input.customerTier : null;
    if (tier) {
      const discountPct = normalizePercent(tier.discountPct ?? tier.discount_pct, 'Customer tier discount');
      if (discountPct > 0) {
        unitPriceMinor = applyPercentDiscount(unitPriceMinor, discountPct);
        source = 'B2B_TIER';
        appliedRules.push({
          type: 'B2B_TIER',
          id: String(tier.id || ''),
          name: String(tier.name || ''),
          discountPct,
        });
      }
    }
    if (input.volumeDiscountsEnabled) {
      const rules = Array.isArray(input.volumeDiscountRules) ? input.volumeDiscountRules : [];
      const productId = String(input.productId ?? input.product_id ?? '').trim();
      const unitCode = String(input.unitCode ?? input.unit_code ?? input.unit ?? '').trim().toLowerCase();
      const eligible = rules
        .map(rule => ({
          ...rule,
          minQty: Number(rule.minQty ?? rule.min_qty),
          discountPct: Number(rule.discountPct ?? rule.discount_pct),
          productId: String(rule.productId ?? rule.product_id ?? '').trim(),
          unitCode: String(rule.unitCode ?? rule.unit_code ?? '').trim().toLowerCase(),
        }))
        .filter(rule => Boolean(productId && unitCode)
          && rule.productId === productId && rule.unitCode === unitCode
          && String(rule.status || 'active').toLowerCase() === 'active'
          && Number.isInteger(rule.minQty) && rule.minQty > 0
          && rule.minQty <= Number(formatQuantity(quantityUnits, precision)))
        .sort((a, b) => b.minQty - a.minQty);
      const volumeRule = eligible[0] || null;
      if (volumeRule) {
        const discountPct = normalizePercent(volumeRule.discountPct, 'Volume discount');
        if (discountPct > 0) {
          unitPriceMinor = applyPercentDiscount(unitPriceMinor, discountPct);
          source = source === 'B2B_TIER' ? 'B2B_TIER_AND_VOLUME' : 'VOLUME_DISCOUNT';
          appliedRules.push({
            type: 'VOLUME_DISCOUNT',
            id: String(volumeRule.id || ''),
            minQty: volumeRule.minQty,
            discountPct,
          });
        }
      }
    }
  }

  return {
    schemaVersion: 1,
    status: 'EVALUATED',
    profile,
    source,
    currency,
    evaluatedAt,
    quantity: formatQuantity(quantityUnits, precision),
    quantityPrecision: precision,
    unitPriceMinor,
    lineTotalMinor: lineTotal(unitPriceMinor, quantityUnits, precision),
    appliedRules,
  };
}
