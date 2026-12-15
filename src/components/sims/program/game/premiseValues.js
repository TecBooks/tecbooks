// Mirrors worker/src/services/room-premises.service.js: rates are stored as
// fractions (0.035) and edited as percentages (3.5); these two are amounts.
const AMOUNT_PREMISES = new Set(['startingMoney', 'fxClose']);
export const isRatePremise = (path) => !AMOUNT_PREMISES.has(path[0]);

const trimNumber = (value) => String(Number(value.toFixed(6)));
export function premiseText(path, value) {
  if (!Number.isFinite(value)) return '';
  return trimNumber(isRatePremise(path) ? value * 100 : value);
}

/** Typed text → stored value, or { error }. Accepts "3.5", "3,5" and "3.5%". */
export function parsePremiseText(path, text) {
  const cleaned = String(text).trim().replace(',', '.').replace(/%$/, '').trim();
  if (cleaned === '' || !/^-?(\d+\.?\d*|\.\d+)$/.test(cleaned)) return { error: 'Enter a number' };
  const number = Number(cleaned);
  if (isRatePremise(path)) {
    if (number < 0 || number > 100) return { error: 'Use 0 to 100' };
    return { value: Number((number / 100).toFixed(8)) };
  }
  if (path[0] === 'fxClose' && number <= 0) return { error: 'Must be above 0' };
  if (number < 0) return { error: "Can't be negative" };
  return { value: number };
}
