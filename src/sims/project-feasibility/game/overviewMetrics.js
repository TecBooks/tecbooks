import { TeamScenario } from "../domain/game/TeamScenario.js";

/**
 * Game Overview numbers for a team's decided CBM (applyTeamDecisions), any
 * family - see TeamScenario.metricsOf:
 * - netFlowByYear: what each year adds to cash (= what a round close adds to
 *   the team balance)
 * - irr / npv / marr: the family's own evaluation (Novus: exactly as the Cash
 *   Flows tab, with the room's risk premium; Standard: the model's evaluation).
 */
export function overviewMetrics(cbm, riskPremium) {
  return TeamScenario.metricsOf(cbm, riskPremium);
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
