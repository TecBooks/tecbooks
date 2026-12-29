import { TeamScenario } from "../../../src/sims/project-feasibility/domain/game/TeamScenario.js";

/**
 * Closing a game round = closing one year of the project for every team: each
 * team's TeamScenario (the same calculation its dashboard shows) gives what
 * that year adds to cash. Round 1 = year zero.
 */
export class RoundCloser {
  #source;

  /** @param {import('./ProjectSource.js').ProjectSource} source */
  constructor(source) {
    this.#source = source;
  }

  /**
   * { [teamId]: { year, netFlow } } for timeline year `yearIndex`. Teams whose
   * year is outside the horizon are left out. decisionsFor(teamId) = the
   * team's TeamScenario decisions (room amounts in MXN).
   */
  async closeYear(teams, decisionsFor, yearIndex) {
    const base = await this.#source.cbm();
    const results = {};
    // TeamScenario never mutates the base (teamScenario.test.js), so every team shares it: no clone per team.
    for (const team of teams ?? []) {
      const flow = new TeamScenario(base, decisionsFor(team.id)).yearNetCashFlow(yearIndex);
      if (flow) results[team.id] = flow;
    }
    return results;
  }
}
