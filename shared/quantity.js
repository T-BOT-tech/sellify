function quantityError(message) {
  return Object.assign(new Error(message), { code: 'QUANTITY_INVALID' });
}

function assertPrecision(precision) {
  if (!Number.isInteger(precision) || precision < 0 || precision > 6) {
    throw quantityError('Quantity precision must be an integer from 0 to 6');
  }
}

export function parseQuantityUnits(value, precision, options = {}) {
  assertPrecision(precision);
  const label = String(options.label || 'Quantity');
  const scaleNumber = 10 ** precision;

  // Numeric inputs can contain harmless IEEE-754 representation noise from
  // browser quantity steppers (for example 0.30000000000000004). Normalize
  // only when the value is within the existing POS precision tolerance.
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) {
      throw quantityError(label + ' must be a positive finite quantity');
    }
    const scaled = value * scaleNumber;
    const rounded = Math.round(scaled);
    if (!Number.isSafeInteger(rounded) || rounded <= 0 || Math.abs(scaled - rounded) > 1e-8) {
      throw quantityError(label + ' exceeds its configured decimal precision');
    }
    return rounded;
  }

  // String inputs are parsed as decimal text, without floating-point
  // conversion. This is used by Offering/Quote APIs and form payloads.
  const raw = String(value ?? '').trim();
  const match = raw.match(/^(?:0|[1-9][0-9]*)(?:\.([0-9]+))?$/);
  if (!match) throw quantityError(label + ' must be a positive decimal quantity');
  const fraction = match[1] || '';
  const retainedFraction = fraction.slice(0, precision);
  const excessFraction = fraction.slice(precision);
  if (/[1-9]/.test(excessFraction)) {
    throw quantityError(label + ' exceeds its configured decimal precision');
  }
  const scale = 10n ** BigInt(precision);
  const wholeText = raw.split('.')[0];
  const fractionText = retainedFraction.padEnd(precision, '0') || '0';
  const units = BigInt(wholeText) * scale + BigInt(fractionText);
  if (units <= 0n || units > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw quantityError(label + ' must be greater than zero and within the supported precision range');
  }
  return Number(units);
}

export function formatQuantityUnits(units, precision) {
  assertPrecision(precision);
  let integerUnits;
  try {
    integerUnits = typeof units === 'bigint' ? units : BigInt(units);
  } catch {
    throw quantityError('Quantity units must be an integer');
  }
  if (integerUnits < 0n || integerUnits > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw quantityError('Quantity units are outside the supported range');
  }
  const scale = 10n ** BigInt(precision);
  const whole = integerUnits / scale;
  if (precision === 0) return String(whole);
  const fraction = String(integerUnits % scale).padStart(precision, '0').replace(/0+$/, '');
  return fraction ? String(whole) + '.' + fraction : String(whole);
}

export function quantityUnitsToNumber(units, precision) {
  assertPrecision(precision);
  const integerUnits = typeof units === 'bigint' ? units : BigInt(units);
  if (integerUnits < 0n || integerUnits > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw quantityError('Quantity units are outside the supported range');
  }
  return Number(integerUnits) / (10 ** precision);
}

export function multiplyMinorByQuantityUnits(unitPriceMinor, quantityUnits, precision) {
  assertPrecision(precision);
  if (!Number.isSafeInteger(Number(unitPriceMinor)) || Number(unitPriceMinor) < 0) {
    throw quantityError('Unit price must be a non-negative integer in minor currency units');
  }
  const price = BigInt(unitPriceMinor);
  const quantity = typeof quantityUnits === 'bigint' ? quantityUnits : BigInt(quantityUnits);
  if (quantity < 0n || quantity > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw quantityError('Quantity units are outside the supported range');
  }
  const scale = 10n ** BigInt(precision);
  // Exact integer half-up rounding for non-negative monetary amounts.
  const roundedMinor = (price * quantity + (scale / 2n)) / scale;
  if (roundedMinor > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw quantityError('Line total exceeds supported money precision');
  }
  return Number(roundedMinor);
}
