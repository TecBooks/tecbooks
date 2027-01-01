import { feasibilityModelFor } from "../domain/model.js";
import { Logger } from "../utils/logger.js";

const logger = new Logger("BuildCostOfSales");

/**
 * The Income Statement rows (cost of sales, operating expenses, financing,
 * taxes, net income) per year - shared by Cost Table, Profit Summary, Cash
 * Flow, Break-even and the KPI alerts. Thin wrapper over
 * FeasibilityModel.incomeStatement().
 *
 * @returns {{ costOfSalesByYear: Object[], unclassifiedEmployees: string[] } | { error: string }}
 */
export function buildCostOfSales(cbm) {
  if (!cbm) {
    logger.warn("buildCostOfSales: no cbm - project is stored as rows");
    return {
      error:
        "This project is stored as rows. Cost tables will load from the server in a follow-up.",
    };
  }
  return feasibilityModelFor(cbm).incomeStatement();
}
