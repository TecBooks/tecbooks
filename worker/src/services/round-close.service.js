// Closing a game round = closing one year of the project for every team.
// The financial model is the frontend's own (src/sims/project-feasibility,
// bundled through the "@" alias in wrangler.jsonc), so a team's balance moves
// by exactly the net cash flow its dashboard shows for that year.
//
// Imported lazily (await import) by ws.game.controller.js: the model pulls in
// "@/..." paths that only the wrangler bundle resolves, not node --test.
import { getGameById } from "../models/feasibility-read.model.js";
import { buildFeasibilityModel } from "./feasibility-model.service.js";
import {
  applyTeamDecisions,
  yearNetCashFlow,
} from "../../../src/sims/project-feasibility/game/teamDecisions.js";

/**
 * { [teamId]: { year, netFlow } } for timeline year `yearIndex` (round 1 =
 * year zero). Teams whose year is outside the horizon are left out. `premises`
 * is the room's copy (teacher's live edits); the project's D1 premises are the
 * fallback. linesByTeam: each team's production lines (productionState).
 */
export async function closeTeamYears(
  database,
  projectGameId,
  teams,
  { premises, employeesByTeam = {}, partCostsByTeam = {}, linesByTeam = {} },
  yearIndex,
) {
  const game = await getGameById(database, projectGameId);
  if (!game) throw new Error("The room's project was not found");
  const base = await buildFeasibilityModel(database, game);

  const results = {};
  for (const team of teams ?? []) {
    const model = applyTeamDecisions(structuredClone(base), {
      premises,
      employees: employeesByTeam[team.id],
      partCosts: partCostsByTeam[team.id],
      lines: linesByTeam[team.id],
    });
    const flow = yearNetCashFlow(model, yearIndex);
    if (flow) results[team.id] = flow;
  }
  return results;
}
