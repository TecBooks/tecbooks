import { GameRules } from "../../../src/sims/project-feasibility/domain/game/GameRules.js";
import { inputValueExists } from "../../../src/sims/project-feasibility/standard/standardEdits.js";

/**
 * Standard families' decisions (`standardEdits`): input-cell edits keyed like
 * the calculator's (standard/standardEdits.js, workbook units).
 * - room:  the teacher's PREMISES edits, for every team
 * - teams: each team's edits of its other input sheets
 * Who edits which sheet: GameRules.canEditSheet.
 */
export class StandardEditsBook {
  #room;
  #teams;

  constructor(state) {
    this.#room = state?.room ?? {};
    this.#teams = state?.teams ?? {};
  }

  get state() {
    return { room: this.#room, teams: this.#teams };
  }

  get room() {
    return this.#room;
  }

  team(teamId) {
    return this.#teams[teamId] ?? {};
  }

  /** TeamScenario decisions of one team. */
  decisionsFor(teamId) {
    return { roomEdits: this.#room, teamEdits: this.team(teamId) };
  }

  /**
   * One cell edit. scope 'room' (teacher) or 'team' (with teamId). value null
   * removes the edit (back to the workbook's value). `sheets` = the project's
   * Standard sheets, to reject cells that are not inputs.
   */
  edit({ scope, teamId, key, value }, sheets) {
    const sheet = GameRules.sheetOfEditKey(key);
    if (!sheet) throw new Error("Invalid input cell");
    if (!GameRules.canEditSheet(scope, sheet)) {
      throw new Error(scope === "room" ? "The teacher edits the PREMISES sheet only" : `${sheet} is not a team decision`);
    }
    if (!inputValueExists(sheets, key)) throw new Error("This cell is not an input of the project");
    const current = scope === "room" ? this.#room : this.team(teamId);
    const next = { ...current };
    if (value === null) delete next[key];
    else if (typeof value === "number" && Number.isFinite(value)) next[key] = value;
    else throw new Error("Input values must be numbers");
    return this.#with(scope, teamId, next);
  }

  reset({ scope, teamId }) {
    return this.#with(scope, teamId, {});
  }

  #with(scope, teamId, edits) {
    if (scope === "room") return new StandardEditsBook({ room: edits, teams: this.#teams });
    if (!teamId) throw new Error("Join a team first");
    return new StandardEditsBook({ room: this.#room, teams: { ...this.#teams, [teamId]: edits } });
  }
}
