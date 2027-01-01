import { getGameById } from "../models/feasibility-read.model.js";
import { buildFeasibilityModel } from "../services/feasibility-model.service.js";
import { productionSetupFromCbm } from "../services/production-lines.service.js";
import { GameRules } from "../../../src/sims/project-feasibility/domain/game/GameRules.js";
import { TeamScenario } from "../../../src/sims/project-feasibility/domain/game/TeamScenario.js";
import { STORAGE_KEYS } from "../utils/constants/game-room.js";

/**
 * The room's project in D1 (its `games` row = projectGameId): the base CBM
 * every team plays on, its family's GameRules and what each team starts with.
 *
 * The CBM is built from D1 ONCE per room and kept in the Durable Object's
 * storage (STORAGE_KEYS.roomProject), so round closes and the players'
 * `GET /api/games/rooms/:code/model` don't rebuild it (D1 reads + CPU; the
 * Workers Free plan allows 10 ms of CPU per call). The room plays the
 * project as it was when the room first loaded it; editing the project in
 * the calculator later doesn't change a room already playing it.
 */
export class ProjectSource {
  #database;
  #store;
  #projectGameId;
  #cbm = null;
  #json = null;

  /** @param {import('./RoomStore.js').RoomStore} [store] the room's storage (no store = no cache) */
  constructor(database, projectGameId, store = null) {
    if (!Number.isInteger(projectGameId)) throw new Error("The room's project is unavailable");
    this.#database = database;
    this.#store = store;
    this.#projectGameId = projectGameId;
  }

  get projectGameId() {
    return this.#projectGameId;
  }

  /** The room's base CBM: memory → DO storage → D1 (then stored). */
  async cbm() {
    if (this.#cbm) return this.#cbm;
    const stored = await this.#store?.get(STORAGE_KEYS.roomProject);
    if (stored?.projectGameId === this.#projectGameId && stored.cbm) {
      this.#cbm = stored.cbm;
      return this.#cbm;
    }
    const game = await getGameById(this.#database, this.#projectGameId);
    if (!game) throw new Error("The room's project was not found");
    this.#cbm = await buildFeasibilityModel(this.#database, game);
    try {
      await this.#store?.put(STORAGE_KEYS.roomProject, { projectGameId: this.#projectGameId, cbm: this.#cbm });
    } catch (error) {
      // Too big for one storage value: keep it in memory only (rebuilt after hibernation).
      console.warn("[GameRoom] room project not cached:", error?.message);
    }
    return this.#cbm;
  }

  /** The base CBM as JSON text (what players download), serialized once per instance. */
  async json() {
    if (!this.#json) this.#json = JSON.stringify(await this.cbm());
    return this.#json;
  }

  async rules() {
    return GameRules.forCbm(await this.cbm());
  }

  /**
   * What every team starts from: its opening cash and, for Novus families,
   * the project's lines, schedule, machine time and line crew.
   */
  async teamSetup() {
    const cbm = await this.cbm();
    const rules = GameRules.forCbm(cbm);
    const startingBalance = new TeamScenario(cbm).startingBalance();
    if (!rules.productionLines) {
      return { startingBalance, lineCount: 0, schedule: null, secondsPerUnit: null, crew: [], productionLines: false };
    }
    return { ...productionSetupFromCbm(cbm), startingBalance, productionLines: true };
  }
}
