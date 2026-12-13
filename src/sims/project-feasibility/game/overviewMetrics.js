import { computeCashBalanceByYear } from "../costTable/cashFlowCalculations.js";
import { cbmToOperatingExpenseInputs } from "../costTable/cbmToCostTableInputs.js";
import { computeIRR, computeNPV, computeTrema } from "@/utils/dashboard/financialEvaluation";

// Same default as the Cash Flows tab's MARR / IRR / NPV panel
// (ProjectEvaluationSummary), where the risk premium is a manual input. In a
// game the teacher sets it for the room (worker risk-premium.service.js).
export const DEFAULT_RISK_PREMIUM = 0.1;

/**
 * Game Overview numbers for a team's model (the result of applyTeamDecisions).
 * Composes the dashboard's own calculations without changing them:
 * - netFlowByYear: what each year adds to cash (= yearNetCashFlow, what a
 *   round close adds to the team balance)
 * - irr / npv / marr: exactly as the Cash Flows tab computes them (series =
 *   ending balance by year, MARR = market rate + inflation + risk premium).
 */
export function overviewMetrics(cbm, riskPremium = DEFAULT_RISK_PREMIUM) {
  const { years, saldoInicialByYear, endingBalanceByYear } = computeCashBalanceByYear(cbm);
  if (years.length === 0) return null;

  const netFlowByYear = years.map((year) => ({
    year,
    netFlow: endingBalanceByYear[year] - saldoInicialByYear[year],
  }));
  const opex = cbmToOperatingExpenseInputs(cbm, years);
  const marr = computeTrema(
    opex.nationalLeadingRate[years[0]] || 0,
    opex.nationalInflation[years[0]] || 0,
    Number.isFinite(riskPremium) ? riskPremium : DEFAULT_RISK_PREMIUM,
  );
  const series = Object.values(endingBalanceByYear);
  return {
    years,
    netFlowByYear,
    irr: computeIRR(series),
    npv: computeNPV(series, marr),
    marr,
  };
}

/**
 * Chart rows: closed years show what really happened to the team (round
 * results), the current and future years the projection with the team's
 * current decisions. Projected balance = current balance + projected flows.
 */
export function netFlowChartRows(metrics, closedResults, currentBalance) {
  if (!metrics) return [];
  const closedByYear = new Map((closedResults ?? []).map((result) => [result.year, result]));
  let running = Number.isFinite(currentBalance) ? currentBalance : null;

  return metrics.netFlowByYear.map(({ year, netFlow }) => {
    const closed = closedByYear.get(year);
    if (closed) {
      return { year, closedFlow: closed.netFlow, projectedFlow: null, balance: closed.balance, closed: true };
    }
    if (running != null) running += netFlow;
    return { year, closedFlow: null, projectedFlow: netFlow, balance: running, closed: false };
  });
}
