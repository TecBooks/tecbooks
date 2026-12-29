import { closeGameRoom, getCurrentGameForTeacher } from "../services/game-room.service.js";
import { loadRoomPremises, updateRoomPremise } from "../services/room-premises.service.js";
import { getRiskPremium, parseRiskPremium } from "../services/risk-premium.service.js";
import { listProjectEmployees } from "../services/team-employees.service.js";
import { loadSupplierSetup } from "../services/team-suppliers.service.js";
import { STORAGE_KEYS } from "../utils/constants/game-room.js";
import { Broadcaster } from "./Broadcaster.js";
import { ProductionBook } from "./ProductionBook.js";
import { ProjectSource } from "./ProjectSource.js";
import { RoomStore } from "./RoomStore.js";
import { RoundClock } from "./RoundClock.js";
import { RoundCloser } from "./RoundCloser.js";
import { RoundResults } from "./RoundResults.js";
import { StandardEditsBook } from "./StandardEditsBook.js";
import { TeamPayrolls } from "./TeamPayrolls.js";
import { TeamRoster } from "./TeamRoster.js";
import { TeamSuppliers } from "./TeamSuppliers.js";

const makeId = () => crypto.randomUUID();

/**
 * One game room: lobby, rounds, teams and their decisions, round closes and
 * the final results. The GameRoom Durable Object builds one per event; state
 * lives in its storage (RoomStore), sockets are reached through Broadcaster.
 *
 * What a room plays with depends on its project's family (GameRules):
 * Novus families decide payroll, suppliers and production lines; Standard
 * families decide input cells of their workbook (StandardEditsBook).
 *
 * `room` = the Durable Object: { ctx, env, closingRound, projectSource }.
 */
export class GameSession {
  #room;
  #store;
  #out;

  constructor(room) {
    this.#room = room;
    this.#store = new RoomStore(room.ctx.storage);
    this.#out = new Broadcaster(room.ctx);
  }

  get store() {
    return this.#store;
  }

  get out() {
    return this.#out;
  }

  // --- project and rules -----------------------------------------------------

  /** The room's project (one per Durable Object instance, so its CBM is reused). */
  async source() {
    const projectGameId = await this.#store.projectGameId();
    if (!Number.isInteger(projectGameId)) throw new Error("The room's project is unavailable");
    if (this.#room.projectSource?.projectGameId !== projectGameId) {
      this.#room.projectSource = new ProjectSource(this.#room.env.DB, projectGameId, this.#store);
    }
    return this.#room.projectSource;
  }

  /**
   * The room project's base CBM as JSON (players' `GET /rooms/:code/model`),
   * from the room cache: built from D1 once per room, not once per player.
   * X-Project-Game-Id = the room's project (set by the worker).
   */
  async projectModel(request) {
    const json = (body, status = 200) => new Response(body, { status, headers: { "Content-Type": "application/json" } });
    const notFound = () => json(JSON.stringify({ error: "game_not_found" }), 404);
    const projectGameId = Number(request.headers.get("X-Project-Game-Id"));
    if (!Number.isInteger(projectGameId) || projectGameId <= 0) return notFound();
    if ((await this.#store.projectGameId()) !== projectGameId) {
      await this.#store.put(STORAGE_KEYS.projectGameId, projectGameId);
    }
    try {
      return json(await (await this.source()).json());
    } catch {
      return notFound();
    }
  }

  /** GameRules of the room's project family (stored once per project). */
  async rules() {
    const projectGameId = await this.#store.projectGameId();
    if (!Number.isInteger(projectGameId)) return null;
    const stored = await this.#store.get(STORAGE_KEYS.gameRules);
    if (stored?.projectGameId === projectGameId) return stored.rules;
    const rules = await (await this.source()).rules();
    await this.#store.put(STORAGE_KEYS.gameRules, { projectGameId, rules });
    return rules;
  }

  async #require(rule, message) {
    const rules = await this.rules();
    if (!rules?.[rule]) throw new Error(message);
    return rules;
  }

  async clock() {
    return new RoundClock(await this.#store.gameState());
  }

  async roster() {
    return new TeamRoster(await this.#store.teamState());
  }

  // --- connection ------------------------------------------------------------

  /**
   * A socket joins (headers set by the worker after checking the game session
   * token). Sends `welcome` with the room's state for this viewer.
   */
  async connect(request) {
    const gameId = Number(request.headers.get("X-Game-Id"));
    if (!Number.isInteger(gameId) || gameId <= 0) return new Response("Invalid game room", { status: 400 });
    const teamCount = Number(request.headers.get("X-Num-Teams"));
    if (!Number.isInteger(teamCount) || teamCount < 2) return new Response("Invalid team settings", { status: 400 });

    const me = {
      role: request.headers.get("X-Role"),
      userId: request.headers.get("X-User-Id"),
      name: request.headers.get("X-Name"),
      gameId,
    };
    const { roster, clock } = await this.#store.transaction(async (tx) => {
      let roster = new TeamRoster((await tx.teamState()) ?? TeamRoster.create(teamCount).state);
      if (me.role === "student") roster = roster.admit(me);
      const clock = new RoundClock(await tx.gameState());
      if (!clock.isLobby() && roster.allowStudentChanges) roster = roster.setTeamChanges(false);
      await tx.put(STORAGE_KEYS.teamState, roster.state);
      return { roster, clock };
    });
    if (me.role === "student") me.teamId = roster.teamOf(me.userId);

    // eslint-disable-next-line no-undef
    const [client, server] = Object.values(new WebSocketPair());
    const projectSelection = projectSelectionFrom(request.headers);
    await this.#store.put(STORAGE_KEYS.gameId, gameId);
    if (projectSelection) await this.#store.put(STORAGE_KEYS.projectGameId, projectSelection.gameId);

    const project = projectSelection ? await this.#projectWelcome(me, roster) : {};
    const results = new RoundResults(await this.#store.roundResults());

    this.#room.ctx.acceptWebSocket(server, [me.role]);
    server.serializeAttachment(me);
    server.send(
      JSON.stringify({
        type: "welcome",
        you: me,
        status: clock.status,
        teams: roster.teams,
        teamMembers: roster.members(),
        teamAssignments: roster.assignments,
        allowTeamChanges: roster.allowStudentChanges,
        projectSelection,
        premises: project.premises ?? null,
        production: project.production ?? null,
        rules: project.rules ?? null,
        standardEdits: project.standardEdits ?? null,
        roundResults: results.visibleTo(me, clock.isOver()),
        riskPremium: await getRiskPremium(this.#store),
      }),
    );
    if (clock.isPlaying()) server.send(JSON.stringify(clock.toMessage(Date.now(), "round_started")));
    else if (clock.isOver()) {
      server.send(JSON.stringify({ type: "game_over", currentRound: clock.currentRound, totalRounds: clock.totalRounds }));
    }
    await this.presence();
    return new Response(null, { status: 101, webSocket: client });
  }

  async #projectWelcome(me, roster) {
    const rules = await this.rules();
    const source = await this.source();
    const premises =
      rules.kind === "novus" ? await loadRoomPremises(this.#store, this.#room.env.DB, source.projectGameId) : null;
    const book = await ProductionBook.ensure(this.#store, () => source.teamSetup(), roster.teams);
    const edits = new StandardEditsBook(await this.#store.get(STORAGE_KEYS.standardEdits));
    const standardEdits =
      rules.kind === "standard"
        ? { room: edits.room, team: me.role === "student" ? edits.team(me.teamId) : null }
        : null;
    return { rules, premises, production: book.payload(me.role, me.teamId), standardEdits };
  }

  async presence(exclude) {
    const roster = await this.roster();
    this.#out.all({ type: "presence", online: this.#out.online(exclude), ...roster.toPresence() }, exclude);
  }

  // --- lobby: teams ----------------------------------------------------------

  async #changeRoster(change) {
    const roster = await this.#store.transaction(async (tx) => {
      const next = change(new TeamRoster(await tx.teamState()), new RoundClock(await tx.gameState()));
      await tx.put(STORAGE_KEYS.teamState, next.state);
      return next;
    });
    this.#out.syncTeams(roster.assignments);
    await this.presence();
  }

  assignStudent(studentId, teamId) {
    return this.#changeRoster((roster, clock) => {
      if (!clock.isLobby()) throw new Error("Teams cannot be changed after the game starts");
      return roster.assign(studentId, teamId);
    });
  }

  setTeamChanges(enabled) {
    return this.#changeRoster((roster, clock) => {
      if (typeof enabled !== "boolean") throw new Error("Team change setting must be a boolean");
      if (!clock.isLobby()) throw new Error("Team changes can only be configured before the game starts");
      return roster.setTeamChanges(enabled);
    });
  }

  chooseTeam(user, teamId) {
    return this.#changeRoster((roster, clock) => roster.choose(user.userId, teamId, clock.status));
  }

  // --- rounds ----------------------------------------------------------------

  async start(user) {
    const clock = await this.clock();
    if (clock.isRunning()) throw new Error("The game is already running");
    if (clock.isOver()) throw new Error("The game is over");
    if (!clock.isLobby()) throw new Error("The game cannot be started from its current state");

    const config = await getCurrentGameForTeacher(this.#room.env, await this.#store.gameId(), Number(user.userId));
    const now = Date.now();
    const started = RoundClock.start(config, now);
    const roster = await this.#store.transaction(async (tx) => {
      if (!new RoundClock(await tx.gameState()).isLobby()) {
        throw new Error("The game cannot be started from its current state");
      }
      const closed = new TeamRoster(await tx.teamState()).setTeamChanges(false);
      await tx.put(STORAGE_KEYS.teamState, closed.state);
      await tx.put(STORAGE_KEYS.gameState, started.state);
      return closed;
    });
    this.#out.syncTeams(roster.assignments);
    await this.presence();
    await this.#store.setAlarm(started.nextAlarmAt());
    this.#out.all(started.toMessage(now, "round_started"));
  }

  /** Alarm (round end or scheduled game end) and the teacher's "end round now". */
  async endRound({ force = false } = {}) {
    // Closing a round awaits D1; don't let the alarm and the teacher close it twice.
    if (this.#room.closingRound) return;
    this.#room.closingRound = true;
    try {
      const clock = await this.clock();
      if (!clock.isRunning()) return;
      const now = Date.now();
      if (clock.gameEndReached(now)) return await this.#finish(clock);
      if (!force && !clock.expired(now)) return await this.#store.setAlarm(clock.nextAlarmAt());
      if (clock.isLastRound()) return await this.#finish(clock);

      // The round that just ended closes its project year for every team.
      await this.#closeRoundYear(clock.currentRound);
      const next = clock.advance(now);
      await this.#store.put(STORAGE_KEYS.gameState, next.state);
      await this.#store.setAlarm(next.nextAlarmAt());
      this.#out.all(next.toMessage(now, "round_started"));
    } finally {
      this.#room.closingRound = false;
    }
  }

  // Closes the current round's year, then ends the game.
  async #finish(clock) {
    await this.#closeRoundYear(clock.currentRound);
    const finished = clock.finish();
    await this.#store.put(STORAGE_KEYS.gameState, finished.state);
    await this.#store.deleteAlarm();
    // Persist only the end of the game to D1: the join code stops working.
    await closeGameRoom(this.#room.env, await this.#store.gameId());
    // Game over: every team sees the full results (podium + history).
    this.#out.all({
      type: "game_over",
      currentRound: finished.currentRound,
      totalRounds: finished.totalRounds,
      roundResults: (await this.#store.roundResults()) ?? [],
    });
  }

  async #changeClock(change) {
    const now = Date.now();
    const next = await this.#store.transaction(async (tx) => {
      const updated = change(new RoundClock(await tx.gameState()), now);
      await tx.put(STORAGE_KEYS.gameState, updated.state);
      return updated;
    });
    const alarmAt = next.nextAlarmAt();
    if (alarmAt) await this.#store.setAlarm(alarmAt);
    else await this.#store.deleteAlarm();
    this.#out.all(next.toMessage(now));
  }

  pause() {
    return this.#changeClock((clock, now) => clock.pause(now));
  }

  resume() {
    return this.#changeClock((clock, now) => clock.resume(now));
  }

  async endRoundNow() {
    const clock = await this.clock();
    if (clock.status === "paused") await this.resume();
    else if (!clock.isRunning()) throw new Error("The game is not running");
    await this.endRound({ force: true });
  }

  /** minutes > 0 schedules the end, 0 ends the game now, null cancels. */
  async scheduleGameEnd(rawMinutes) {
    const minutes = rawMinutes === null ? null : Number(rawMinutes);
    if (minutes !== 0) return this.#changeClock((clock, now) => clock.scheduleGameEnd(now, minutes));
    const clock = await this.clock();
    if (!clock.isPlaying()) throw new Error("The game is not running");
    if (this.#room.closingRound) return;
    this.#room.closingRound = true;
    try {
      await this.#finish(clock);
    } finally {
      this.#room.closingRound = false;
    }
  }

  markTeamReady(user, ready) {
    if (user.role !== "student") throw new Error("Only students mark their team as ready");
    if (!user.teamId) throw new Error("Join a team first");
    return this.#changeClock((clock) => clock.setTeamReady(user.teamId, ready));
  }

  // --- room settings (teacher) -------------------------------------------------

  /** MARR = market rate + inflation + this. Lobby and game, not after it. */
  async setRiskPremium(rawValue) {
    const value = parseRiskPremium(rawValue);
    if ((await this.clock()).isOver()) throw new Error("The game is over");
    await this.#store.put(STORAGE_KEYS.riskPremium, value);
    this.#out.all({ type: "risk_premium", value });
  }

  studentAction(user, payload) {
    this.#out.all({ type: "action", by: user.name, payload });
  }

  /** The room's copy of the Novus premises (never the uploaded project). */
  async updatePremise({ path, index, value } = {}) {
    if ((await this.clock()).isOver()) throw new Error("The game is over");
    if ((await this.rules())?.kind !== "novus") throw new Error("This game's premises are edited in its PREMISES sheet");
    await updateRoomPremise(this.#store, { path, index, value });
    this.#out.all({ type: "premise_updated", path, index, value });
  }

  // --- team payroll (Novus) ----------------------------------------------------

  async #payrolls() {
    const stored = await this.#store.get(STORAGE_KEYS.teamEmployees);
    if (stored) return new TeamPayrolls(stored);
    const roster = await this.roster();
    const seeded = TeamPayrolls.seed(
      roster.teams,
      await listProjectEmployees(this.#room.env.DB, await this.#store.projectGameId()),
      makeId,
    );
    return this.#store.transaction(async (tx) => {
      const current = await tx.get(STORAGE_KEYS.teamEmployees);
      if (current) return new TeamPayrolls(current);
      await tx.put(STORAGE_KEYS.teamEmployees, seeded.byTeam);
      return seeded;
    });
  }

  async getEmployees(user, requestedTeamId) {
    await this.#require("payroll", "This game has no payroll decisions");
    const teamId = user.role === "teacher" ? requestedTeamId : user.teamId;
    if (!teamId) throw new Error("Join a team first");
    return { type: "team_employees", teamId, employees: (await this.#payrolls()).of(teamId) };
  }

  async #changeEmployees(user, change) {
    if (user.role !== "student") throw new Error("Only students edit their team's payroll");
    const teamId = user.teamId;
    if (!teamId) throw new Error("Join a team first");
    await this.#require("payroll", "This game has no payroll decisions");
    (await this.clock()).assertDecisionsOpen();

    await this.#payrolls();
    const employees = await this.#store.transaction(async (tx) => {
      const payrolls = new TeamPayrolls(await tx.get(STORAGE_KEYS.teamEmployees));
      const before = payrolls.of(teamId);
      const next = change(before);
      const book = new ProductionBook(await tx.productionState());
      TeamPayrolls.assertLineStaff(book.team(teamId), book.crew, before, next);
      await tx.put(STORAGE_KEYS.teamEmployees, payrolls.with(teamId, next).byTeam);
      return next;
    });
    this.#out.team(teamId, { type: "team_employees", teamId, employees });
  }

  createEmployee(user, employee) {
    return this.#changeEmployees(user, (list) => TeamPayrolls.create(list, employee, makeId()));
  }

  updateEmployee(user, id, employee) {
    return this.#changeEmployees(user, (list) => TeamPayrolls.update(list, id, employee));
  }

  deleteEmployee(user, id) {
    return this.#changeEmployees(user, (list) => TeamPayrolls.remove(list, id));
  }

  // --- team suppliers (Novus) --------------------------------------------------

  async #suppliers() {
    let setup = await this.#store.get(STORAGE_KEYS.supplierSetup);
    if (!setup) setup = await loadSupplierSetup(this.#room.env.DB, (await this.source()).projectGameId);
    const seeded = TeamSuppliers.seed(setup, (await this.roster()).teams);
    return this.#store.transaction(async (tx) => {
      const storedSetup = (await tx.get(STORAGE_KEYS.supplierSetup)) ?? setup;
      const assignments = (await tx.get(STORAGE_KEYS.teamSuppliers)) ?? seeded.assignments;
      await tx.put(STORAGE_KEYS.supplierSetup, storedSetup);
      await tx.put(STORAGE_KEYS.teamSuppliers, assignments);
      return new TeamSuppliers(storedSetup, assignments);
    });
  }

  async getSuppliers(user, requestedTeamId) {
    await this.#require("suppliers", "This game has no supplier decisions");
    const teamId = user.role === "teacher" ? requestedTeamId : user.teamId;
    if (!teamId) throw new Error("Join a team first");
    return { type: "team_suppliers", teamId, ...(await this.#suppliers()).view(teamId) };
  }

  async changeSupplier(user, requiredMaterialId, supplierId) {
    if (user.role !== "student") throw new Error("Only students choose their team's suppliers");
    const teamId = user.teamId;
    if (!teamId) throw new Error("Join a team first");
    await this.#require("suppliers", "This game has no supplier decisions");
    const clock = await this.clock();
    clock.assertDecisionsOpen();
    if (!clock.isRunning()) throw new Error("Suppliers can only be changed while the game runs");

    const { setup } = await this.#suppliers();
    const suppliers = await this.#store.transaction(async (tx) => {
      const next = new TeamSuppliers(setup, (await tx.get(STORAGE_KEYS.teamSuppliers)) ?? {}).change(
        teamId,
        requiredMaterialId,
        supplierId,
      );
      await tx.put(STORAGE_KEYS.teamSuppliers, next.assignments);
      return next;
    });
    this.#out.team(teamId, { type: "team_suppliers", teamId, ...suppliers.view(teamId) });
  }

  // --- production lines (Novus) ------------------------------------------------

  async #changeProduction(user, change) {
    if (user.role !== "student") throw new Error("Only students can change their team's production");
    const teamId = user.teamId;
    if (!teamId) throw new Error("Join a team before managing its production");
    await this.#require("productionLines", "This game has no production lines");
    const result = await this.#store.transaction(async (tx) => {
      const clock = new RoundClock(await tx.gameState());
      clock.assertDecisionsOpen();
      if (!clock.isRunning()) throw new Error("Production can only be changed after the game starts");
      const book = new ProductionBook(await tx.productionState());
      if (!book.hasTeam(teamId)) throw new Error("Team production was not found");
      const changed = await change(book, teamId, tx);
      await tx.put(STORAGE_KEYS.productionState, changed.book.state);
      return changed;
    });
    this.#out.team(teamId, { type: "production_updated", teamId, team: result.book.view(teamId) });
    return { teamId, ...result };
  }

  async buyProductionLine(user, lineId) {
    if (user.role === "student" && user.teamId && (await this.rules())?.payroll) await this.#payrolls();
    const { teamId, payroll } = await this.#changeProduction(user, async (book, team, tx) => {
      const payrolls = new TeamPayrolls(await tx.get(STORAGE_KEYS.teamEmployees));
      const bought = book.buyLine(team, Number(lineId), payrolls.of(team), makeId);
      await tx.put(STORAGE_KEYS.teamEmployees, payrolls.with(team, bought.payroll).byTeam);
      return bought;
    });
    if (payroll) this.#out.team(teamId, { type: "team_employees", teamId, employees: payroll });
  }

  updateProductionLine(user, { lineId, field, value } = {}) {
    return this.#changeProduction(user, (book, team) => ({ book: book.updateLine(team, Number(lineId), field, value) }));
  }

  // --- input edits (Standard families) ----------------------------------------

  async getStandardEdits(user, requestedTeamId) {
    await this.#require("standardInputs", "This game has no input decisions");
    const teamId = user.role === "teacher" ? requestedTeamId : user.teamId;
    const book = new StandardEditsBook(await this.#store.get(STORAGE_KEYS.standardEdits));
    return { type: "standard_edits", room: book.room, teamId: teamId ?? null, team: teamId ? book.team(teamId) : null };
  }

  /** Teacher: PREMISES cells for the room. Student: the team's other inputs (while the game runs). */
  async standardEdit(user, { key, value } = {}) {
    await this.#require("standardInputs", "This game has no input decisions");
    const scope = user.role === "teacher" ? "room" : "team";
    const teamId = scope === "team" ? user.teamId : null;
    if (scope === "team" && !teamId) throw new Error("Join a team first");
    const clock = await this.clock();
    if (clock.isOver()) throw new Error("The game is over");
    if (scope === "team") {
      clock.assertDecisionsOpen();
      if (!clock.isRunning()) throw new Error("Decisions can only be changed while the game runs");
    }
    const sheets = (await (await this.source()).cbm()).standard?.sheets;
    await this.#saveEdits((book) => book.edit({ scope, teamId, key, value: value ?? null }, sheets), scope, teamId);
  }

  async resetStandardEdits(user) {
    await this.#require("standardInputs", "This game has no input decisions");
    const scope = user.role === "teacher" ? "room" : "team";
    const teamId = scope === "team" ? user.teamId : null;
    const clock = await this.clock();
    if (clock.isOver()) throw new Error("The game is over");
    if (scope === "team") clock.assertDecisionsOpen();
    await this.#saveEdits((book) => book.reset({ scope, teamId }), scope, teamId);
  }

  async #saveEdits(change, scope, teamId) {
    const book = await this.#store.transaction(async (tx) => {
      const next = change(new StandardEditsBook(await tx.get(STORAGE_KEYS.standardEdits)));
      await tx.put(STORAGE_KEYS.standardEdits, next.state);
      return next;
    });
    if (scope === "room") this.#out.all({ type: "standard_edits", scope: "room", edits: book.room });
    else this.#out.team(teamId, { type: "standard_edits", scope: "team", teamId, edits: book.team(teamId) });
  }

  // --- round close = one project year ------------------------------------------

  /** Each team's TeamScenario decisions for the round close. */
  async #decisionsFor() {
    const rules = await this.rules();
    if (rules.kind === "standard") {
      const edits = new StandardEditsBook(await this.#store.get(STORAGE_KEYS.standardEdits));
      return (teamId) => edits.decisionsFor(teamId);
    }
    const source = await this.source();
    const premises = await loadRoomPremises(this.#store, this.#room.env.DB, source.projectGameId);
    const payrolls = await this.#payrolls();
    const partCosts = (await this.#suppliers()).partCostsByTeam();
    const lines = (await ProductionBook.load(this.#store)).linesByTeam();
    return (teamId) => ({
      premises: premises?.premises,
      employees: payrolls.byTeam[teamId],
      partCosts: partCosts[teamId],
      lines: lines[teamId],
    });
  }

  // Applies the year `round` stands for (round 1 = year zero) to every team's
  // balance. A failure here must not stop the game: it is reported and the
  // round moves on.
  async #closeRoundYear(round) {
    try {
      if (!Number.isInteger(await this.#store.projectGameId())) return;
      const teams = (await this.roster()).teams;
      const flows = await new RoundCloser(await this.source()).closeYear(teams, await this.#decisionsFor(), round - 1);

      const { book, closed } = await this.#store.transaction(async (tx) => {
        const applied = (await ProductionBook.load(tx)).applyFlows(flows);
        if (applied.book.state) await tx.put(STORAGE_KEYS.productionState, applied.book.state);
        const results = new RoundResults(await tx.roundResults()).record(round, applied.closed);
        await tx.put(STORAGE_KEYS.roundResults, results.rounds);
        return applied;
      });

      if (book.state) {
        for (const teamId of Object.keys(closed)) {
          this.#out.team(teamId, { type: "production_updated", teamId, team: book.view(teamId) });
        }
      }
      // Each team sees its own result; the teacher sees every team's.
      this.#out.each((who) => ({ type: "round_closed", round, results: RoundResults.visibleTo(closed, who ?? {}) }));
    } catch (error) {
      console.error("Round close failed", error);
      this.#out.all({ type: "error", message: "The results of this round could not be calculated." });
    }
  }
}

function projectSelectionFrom(headers) {
  const selection = {
    programId: Number(headers.get("X-Program-Id")),
    programName: decodeURIComponent(headers.get("X-Program-Name") ?? ""),
    projectId: Number(headers.get("X-Project-Id")),
    projectName: decodeURIComponent(headers.get("X-Project-Name") ?? ""),
    gameId: Number(headers.get("X-Project-Game-Id")),
  };
  const valid = ["programId", "projectId", "gameId"].every(
    (field) => Number.isInteger(selection[field]) && selection[field] > 0,
  );
  return valid ? selection : null;
}
