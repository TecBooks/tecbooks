import {
  createEmployee,
  deleteEmployee,
  seedTeamEmployees,
  updateEmployee,
} from "../services/team-employees.service.js";
import {
  directStaff,
  minimumStaff,
} from "../../../src/sims/project-feasibility/game/productionLines.js";

/**
 * Every team's payroll (`teamEmployees`: { [teamId]: Employee[] }), seeded
 * once from the project's employees. Novus families only. Position rules:
 * services/team-employees.service.js.
 */
export class TeamPayrolls {
  #byTeam;

  constructor(byTeam) {
    this.#byTeam = byTeam ?? {};
  }

  static seed(teams, projectEmployees, makeId) {
    return new TeamPayrolls(seedTeamEmployees(teams, projectEmployees, makeId));
  }

  get byTeam() {
    return this.#byTeam;
  }

  of(teamId) {
    return this.#byTeam[teamId] ?? [];
  }

  with(teamId, employees) {
    return new TeamPayrolls({ ...this.#byTeam, [teamId]: employees });
  }

  static create(list, input, id) {
    return createEmployee(list, input, id);
  }

  static update(list, id, input) {
    return updateEmployee(list, id, input);
  }

  static remove(list, id) {
    return deleteEmployee(list, id);
  }

  /**
   * Open lines keep at least MIN_STAFF_SHARE of their direct-labor crew. Only
   * cuts are checked: a team already below the minimum may still hire.
   */
  static assertLineStaff(productionTeam, crew, before, next) {
    if (!productionTeam || !crew?.length) return;
    const openLines = productionTeam.lines.filter((line) => line.open).length;
    const minimum = minimumStaff(crew, openLines);
    const staff = directStaff(next);
    if (staff < directStaff(before) && staff < minimum) {
      throw new Error(
        `Your ${openLines} open lines need at least ${minimum} direct-labor people (DL positions); this leaves ${staff}.`,
      );
    }
  }
}
