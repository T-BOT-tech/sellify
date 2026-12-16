// Shared currency minor-unit precision contract.
// Keep this as the single source used by browser forms and backend money parsing.
// Existing currencies retain their persisted Sellify scale; changing a scale
// for a currency with stored amounts requires a separate data migration.
const DECIMAL_PLACES = Object.freeze({
  INR: 2, USD: 2, EUR: 2, GBP: 2, KES: 2, ETB: 2, NGN: 2, GHS: 2, TZS: 2, ZAR: 2,
  XOF: 2,
  XAF: 0, BIF: 0, RWF: 0, UGX: 0,
  CDF: 2, SOS: 2, SSP: 2, ZMW: 2,
});
const DEFAULT_DECIMAL_PLACES = 2;

export function currencyMinorDigits(currencyCode) {
  const code = String(currencyCode || '').trim().toUpperCase();
  return Object.prototype.hasOwnProperty.call(DECIMAL_PLACES, code)
    ? DECIMAL_PLACES[code]
    : DEFAULT_DECIMAL_PLACES;
}
