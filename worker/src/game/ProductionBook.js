import { validateProductionLineUpdate } from "../config/production-lines.config.js";
import {
  ensureProductionState,
  getProductionPayload,
  getProductionTeam,
} from "../services/production-lines.service.js";
import {
  hireLineCrew,
  lineOpeningCost,
} from "../../../src/sims/project-feasibility/game/productionLines.js";
import { STORAGE_KEYS } from "../utils/constants/game-room.js";

/**
 * Every team's money and production lines (`productionState`: { version,
 * crew, teams: { [teamId]: { balance, lines } } }). Families without lines
 * (Standard) only keep the balance. Line rules: game/productionLines.js and
 * config/production-lines.config.js.
 */
export class ProductionBook {
  #state;

  constructor(state) {
    this.#state = state ?? null;
  }

  /** Seeds the room once (setup = ProjectSource.teamSetup(), read only when seeding). */
  static async ensure(store, loadSetup, teams) {
    return new ProductionBook(await ensureProductionState(store, loadSetup, teams));
  }

  static async load(store) {
    return new ProductionBook(await store.get(STORAGE_KEYS.productionState));
  }

  get state() {
    return this.#state;
  }

  get crew() {
    return this.#state?.crew ?? [];
  }

  hasTeam(teamId) {
    return Boolean(this.#state?.teams?.[teamId]);
  }

  team(teamId) {
    return this.#state?.teams?.[teamId] ?? null;
  }

  /** A team with its lines' capacity and staffing needs (what the clients show). */
  view(teamId) {
    return this.#state ? getProductionTeam(this.#state, teamId) : null;
  }

  /** The teacher sees every team, a student only theirs. */
  payload(role, teamId) {
    return this.#state ? getProductionPayload(this.#state, role, teamId) : null;
  }

  linesByTeam() {
    return Object.fromEntries(Object.entries(this.#state?.teams ?? {}).map(([teamId, team]) => [teamId, team.lines]));
  }

  #withTeam(teamId, team) {
    return new ProductionBook({ ...this.#state, teams: { ...this.#state.teams, [teamId]: team } });
  }

  /**
   * Opens the team's next line: pays one month of its crew +
   * LINE_OPENING_EXTRA_COST and hires the crew. Returns { book, payroll }.
   */
  buyLine(teamId, lineId, payroll, makeId) {
    const team = this.team(teamId);
    if (!team) throw new Error("Team production was not found");
    const nextLockedLine = team.lines.find((line) => !line.open);
    if (!Number.isInteger(lineId) || !nextLockedLine || nextLockedLine.id !== lineId) {
      throw new Error("Production lines must be opened in order");
    }
    const cost = lineOpeningCost(this.crew, payroll);
    if (team.balance < cost) throw new Error("The team does not have enough money to open this line");
    const hired = hireLineCrew(payroll, this.crew, makeId);
    const book = this.#withTeam(teamId, {
      ...team,
      balance: team.balance - cost,
      lines: team.lines.map((line) => (line.id === lineId ? { ...line, open: true } : line)),
    });
    return { book, payroll: hired };
  }

  updateLine(teamId, lineId, field, value) {
    const team = this.team(teamId);
    if (!team) throw new Error("Team production was not found");
    const line = team.lines.find((current) => current.id === lineId);
    if (!line || !line.open) throw new Error("This production line is not open");
    const updated = validateProductionLineUpdate(line, field, value);
    return this.#withTeam(teamId, {
      ...team,
      lines: team.lines.map((current) => (current.id === lineId ? updated : current)),
    });
  }

  /** A closed year: each team's balance + its net flow. Returns { book, closed }. */
  applyFlows(flows) {
    if (!this.#state) return { book: this, closed: {} };
    const teams = { ...this.#state.teams };
    const closed = {};
    for (const [teamId, flow] of Object.entries(flows)) {
      if (!teams[teamId]) continue;
      const balance = teams[teamId].balance + flow.netFlow;
      teams[teamId] = { ...teams[teamId], balance };
      closed[teamId] = { ...flow, balance };
    }
    return { book: new ProductionBook({ ...this.#state, teams }), closed };
  }
}
