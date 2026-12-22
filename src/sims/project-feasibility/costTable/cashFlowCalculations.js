import { feasibilityModelFor, Project } from "../domain/model.js";
import { ENTRADA_ROWS, baseEntradaValue } from "../domain/statements/cashFlowRows.js";

// Thin wrappers over FeasibilityModel.cashBalance() and the Cash Flow row
// definitions (domain/statements/cashFlowRows.js).

export { ENTRADA_ROWS, baseEntradaValue };

/** Opening cash from Premisas (`startingMoney`). Missing → 0. */
export function startingMoneyFromCbm(cbm) {
  return Project.fromCbm(cbm).premises.startingMoney;
}

/**
 * Running cash balance the Cash Flow tab shows, base values only (no user
 * overrides): `saldoInicialByYear` (beginning of year, chained from
 * startingMoney) and `endingBalanceByYear` (Balance Sheet "Caja y Bancos",
 * and the flow TREMA / NPV / IRR are computed on).
 */
export function computeCashBalanceByYear(cbm) {
  if (!cbm) return { saldoInicialByYear: {}, endingBalanceByYear: {}, years: [] };
  return feasibilityModelFor(cbm).cashBalance();
}
