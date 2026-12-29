import { TeamScenario } from "../domain/game/TeamScenario.js";

// Thin wrappers over domain/game/TeamScenario.js (the game's single
// calculation: dashboards, Overview and the worker's round close).

/**
 * A game team's decisions applied on the room project's model (any family).
 * Novus decisions: { premises, employees, partCosts, lines }; Standard:
 * { roomEdits, teamEdits }. `rate` converts the room's MXN amounts into the
 * CBM's currency (1 = MXN). Returns the decided CBM; `cbm` is not mutated.
 */
export function applyTeamDecisions(cbm, decisions = {}, rate = 1) {
  return new TeamScenario(cbm, decisions, { rate }).cbm();
}

/**
 * One year of the cash flow (base values): what that year adds to the cash
 * balance = ending balance - beginning balance. A game round closes one year
 * with this. null when the year is outside the horizon.
 */
export function yearNetCashFlow(cbm, yearIndex) {
  return TeamScenario.netFlowOf(TeamScenario.cashBalanceOf(cbm), yearIndex);
}
