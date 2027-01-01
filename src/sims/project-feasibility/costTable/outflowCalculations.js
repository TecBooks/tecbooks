import { feasibilityModelFor } from "../domain/model.js";
import {
  extraAssetCategories,
  outflowRows,
  outflowBaseValue as baseValue,
} from "../domain/statements/cashFlowRows.js";

// Thin wrappers: Cash Outflows ("Salidas", Flujo rows 13-30). Row definitions
// live in domain/statements/cashFlowRows.js, the capex in FeasibilityModel.capex().

/** Inversion categories that are none of Buildings/Transport/Compute/Machinery. */
export function getExtraAssetCategories(cbm) {
  return extraAssetCategories(cbm.assets?.byCategory);
}

/** RF-63: cash spent on assets per year (acquisition year only). */
export function computeCapexByYear(cbm, years) {
  return feasibilityModelFor(cbm).capex(years);
}

/** Fixed outflow rows + one row per extra Inversion category. */
export function buildOutflowRows(cbm) {
  return outflowRows(cbm.assets?.byCategory);
}

/** rowByYear: costOfSalesByYear keyed by year. capexByYear: computeCapexByYear's output. */
export function outflowBaseValue(rowKey, year, rowByYear, capexByYear) {
  return baseValue(rowKey, year, rowByYear, capexByYear);
}
