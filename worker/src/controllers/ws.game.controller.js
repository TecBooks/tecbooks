import {
  closeGameRoom,
  getCurrentGameForTeacher,
} from "../services/game-room.service.js";
import {
  assignStudent,
  assertStudentCanChooseTeam,
  getTeamMembers,
  getTeamState,
} from "../services/team-assignment.service.js";
import { loadRoomPremises, updateRoomPremise } from "../services/room-premises.service.js";
import { parseRiskPremium, RISK_PREMIUM_STORAGE_KEY } from "../services/risk-premium.service.js";
import {
  createEmployee,
  deleteEmployee,
  listProjectEmployees,
  seedTeamEmployees,
  updateEmployee,
} from "../services/team-employees.service.js";
import {
  getMachineSecondsPerUnit,
  MAX_PRODUCTION_LINES,
  validateProductionLineUpdate,
} from "../config/production-lines.config.js";
import {
  getProductionTeam,
} from "../services/production-lines.service.js";
import {
  changeTeamSupplier,
  loadSupplierSetup,
  partCostsFor,
  seedTeamSuppliers,
  teamSupplierView,
} from "../services/team-suppliers.service.js";
import {
  gameEndReached,
  nextAlarmAt,
  pauseRound,
  resumeRound,
  roundStateMessage,
  scheduleGameEnd,
  setTeamReady,
} from "../services/round-control.service.js";

export async function broadcastPresence({ room, exclude }) {
  const teamState = await getTeamState(room.ctx.storage);
  room.broadcast(
    {
      type: "presence",
      online: room.online(exclude),
      teams: teamState?.teams ?? [],
      teamMembers: teamState ? getTeamMembers(teamState) : [],
      teamAssignments: teamState?.assignments ?? {},
      allowTeamChanges: teamState?.allowStudentChanges ?? false,
    },
    exclude,
  );
}

export async function updateTeamState({ room, update }) {
  const teamState = await room.ctx.storage.transaction(async (transaction) => {
    const current = await transaction.get("teamState");
    const next = await update(current, (key) => transaction.get(key));
    await transaction.put("teamState", next);
    return next;
  });
  await publishTeamState({ room, teamState });
}

export async function startGameState({ room, gameState }) {
  const teamState = await room.ctx.storage.transaction(async (transaction) => {
    const current = await transaction.get("gameState");
    if ((current?.status ?? "lobby") !== "lobby") {
      throw new Error("The game cannot be started from its current state");
    }

    const currentTeams = await transaction.get("teamState");
    const nextTeams = { ...currentTeams, allowStudentChanges: false };
    await transaction.put("teamState", nextTeams);
    await transaction.put("gameState", gameState);
    return nextTeams;
  });
  await publishTeamState({ room, teamState });
}

export async function publishTeamState({ room, teamState }) {
  for (const ws of room.ctx.getWebSockets()) {
    const user = ws.deserializeAttachment();
    if (user?.role === "student") {
      user.teamId = teamState.assignments[user.userId] ?? null;
      ws.serializeAttachment(user);
    }
  }
  await broadcastPresence({ room });
}

export async function assignStudentToTeam({ room, payload }) {
  await updateTeamState({
    room,
    update: async (teamState, get) => {
      const gameState = await get("gameState");
      if ((gameState?.status ?? "lobby") !== "lobby") {
        throw new Error("Teams cannot be changed after the game starts");
      }
      if (
        !Object.prototype.hasOwnProperty.call(
          teamState.assignments,
          payload.studentId,
        )
      ) {
        throw new Error("Student is not connected to this game");
      }

      return assignStudent(teamState, payload.studentId, payload.teamId);
    },
  });
}

export async function setStudentTeamChanges({ room, payload }) {
  if (typeof payload.enabled !== "boolean") {
    throw new Error("Team change setting must be a boolean");
  }

  await updateTeamState({
    room,
    update: async (teamState, get) => {
      const gameState = await get("gameState");
      if ((gameState?.status ?? "lobby") !== "lobby") {
        throw new Error(
          "Team changes can only be configured before the game starts",
        );
      }
      return {
        ...teamState,
        allowStudentChanges: payload.enabled,
      };
    },
  });
}

export async function chooseStudentTeam({ room, user, payload }) {
  await updateTeamState({
    room,
    update: async (teamState, get) => {
      const gameState = await get("gameState");
      assertStudentCanChooseTeam(teamState, gameState?.status ?? "lobby");
      return assignStudent(teamState, user.userId, payload.teamId);
    },
  });
}

export async function startGame({ room, user }) {
  const gameId = await room.ctx.storage.get("gameId");
  const gameState = await room.ctx.storage.get("gameState");

  if (gameState?.status === "running") {
    throw new Error("The game is already running");
  }
  if (gameState?.status === "game_over") {
    throw new Error("The game is over");
  }
  if ((gameState?.status ?? "lobby") !== "lobby") {
    throw new Error("The game cannot be started from its current state");
  }

  const { timeRoundSeconds, totalRounds } = await getCurrentGameForTeacher(
    room.env,
    gameId,
    Number(user.userId),
  );
  const serverNow = Date.now();
  const endsAt = serverNow + timeRoundSeconds * 1000;
  const nextState = {
    status: "running",
    currentRound: 1,
    totalRounds,
    timeRoundSeconds,
    endsAt,
    gameEndsAt: null,
    readyTeams: [],
  };

  await startGameState({ room, gameState: nextState });
  await room.ctx.storage.setAlarm(endsAt);
  room.broadcast(roundStateMessage(nextState, serverNow, "round_started"));
}

// Alarm (round end or scheduled game end) and the teacher's "end round now".
// `force` ends the round even if its time is not up.
export async function endRound({ room, force = false }) {
  // Closing a round awaits D1; don't let the alarm and the teacher close it twice.
  if (room.closingRound) return;
  room.closingRound = true;
  try {
    const gameState = await room.ctx.storage.get("gameState");
    if (gameState?.status !== "running") return;

    const serverNow = Date.now();
    if (gameEndReached(gameState, serverNow)) {
      await finishGame(room, gameState);
      return;
    }
    if (!force && gameState.endsAt > serverNow) {
      await room.ctx.storage.setAlarm(nextAlarmAt(gameState));
      return;
    }
    if (gameState.currentRound >= gameState.totalRounds) {
      await finishGame(room, gameState);
      return;
    }

    // The round that just ended closes its project year for every team.
    await closeRoundYear(room, gameState.currentRound);
    const nextState = {
      ...gameState,
      currentRound: gameState.currentRound + 1,
      endsAt: serverNow + gameState.timeRoundSeconds * 1000,
      readyTeams: [],
    };
    await room.ctx.storage.put("gameState", nextState);
    await room.ctx.storage.setAlarm(nextAlarmAt(nextState));
    room.broadcast(roundStateMessage(nextState, serverNow, "round_started"));
  } finally {
    room.closingRound = false;
  }
}

// Closes the current round's year, then ends the game.
async function finishGame(room, gameState) {
  await closeRoundYear(room, gameState.currentRound);
  const finishedState = { ...gameState, status: "game_over" };
  await room.ctx.storage.put("gameState", finishedState);
  await room.ctx.storage.deleteAlarm();
  // Persist only the end of the game to D1 (not every state change): the
  // join code stops working and the cron won't have to close it.
  await closeGameRoom(room.env, await room.ctx.storage.get("gameId"));
  // Game over: every team sees the full results (podium + history).
  room.broadcast({
    type: "game_over",
    currentRound: finishedState.currentRound,
    totalRounds: finishedState.totalRounds,
    roundResults: (await room.ctx.storage.get("roundResults")) ?? [],
  });
}

// --- Teacher round controls + team readiness (services/round-control.service.js)

async function changeGameState(room, change) {
  const serverNow = Date.now();
  const next = await room.ctx.storage.transaction(async (transaction) => {
    const updated = change(await transaction.get("gameState"), serverNow);
    await transaction.put("gameState", updated);
    return updated;
  });
  const alarmAt = nextAlarmAt(next);
  if (alarmAt) await room.ctx.storage.setAlarm(alarmAt);
  else await room.ctx.storage.deleteAlarm();
  room.broadcast(roundStateMessage(next, serverNow));
}

export async function pauseGameRound({ room }) {
  await changeGameState(room, pauseRound);
}

export async function resumeGameRound({ room }) {
  await changeGameState(room, resumeRound);
}

export async function endRoundNow({ room }) {
  const gameState = await room.ctx.storage.get("gameState");
  if (gameState?.status === "paused") await changeGameState(room, resumeRound);
  else if (gameState?.status !== "running") throw new Error("The game is not running");
  await endRound({ room, force: true });
}

// payload.minutes: > 0 schedules the end, 0 ends the game now, null cancels.
export async function scheduleGameEndAction({ room, payload }) {
  const minutes = payload?.minutes === null ? null : Number(payload?.minutes);
  if (minutes !== 0) {
    await changeGameState(room, (state, now) => scheduleGameEnd(state, now, minutes));
    return;
  }
  const gameState = await room.ctx.storage.get("gameState");
  if (gameState?.status !== "running" && gameState?.status !== "paused") {
    throw new Error("The game is not running");
  }
  if (room.closingRound) return;
  room.closingRound = true;
  try {
    await finishGame(room, gameState);
  } finally {
    room.closingRound = false;
  }
}

export async function markTeamReady({ room, user, payload }) {
  if (user.role !== "student") throw new Error("Only students mark their team as ready");
  if (!user.teamId) throw new Error("Join a team first");
  await changeGameState(room, (state) => setTeamReady(state, user.teamId, payload?.ready));
}

// Team decisions are frozen while the round is paused and after the game.
function assertDecisionsOpen(gameState) {
  if (gameState?.status === "paused") throw new Error("The round is paused");
  if (gameState?.status === "game_over") throw new Error("The game is over");
}

// Teacher sets the room's risk premium (MARR = market rate + inflation +
// risk premium). Allowed in the lobby and during the game, not after it.
export async function setRiskPremium({ room, payload }) {
  const value = parseRiskPremium(payload?.value);
  const gameState = await room.ctx.storage.get("gameState");
  if (gameState?.status === "game_over") throw new Error("The game is over");
  await room.ctx.storage.put(RISK_PREMIUM_STORAGE_KEY, value);
  room.broadcast({ type: "risk_premium", value });
}

export async function studentAction({ room, user, payload }) {
  room.broadcast({ type: "action", by: user.name, payload });
}

// The teacher edits this room's copy of the premises (DO storage), never the
// uploaded project in D1: other rooms and the calculator keep the originals.
export async function updatePremise({ room, payload }) {
  const gameState = await room.ctx.storage.get("gameState");
  if (gameState?.status === "game_over") throw new Error("The game is over");
  const { path, index, value } = payload ?? {};
  await updateRoomPremise(room.ctx.storage, { path, index, value });
  room.broadcast({ type: "premise_updated", path, index, value });
}

// --- Team payroll (services/team-employees.service.js) ---------------------

// Every team's payroll; seeded once from the selected project's employees.
async function loadTeamEmployees(room) {
  const stored = await room.ctx.storage.get("teamEmployees");
  if (stored) return stored;
  const teamState = await getTeamState(room.ctx.storage);
  const projectGameId = await room.ctx.storage.get("projectGameId");
  const seeded = seedTeamEmployees(
    teamState?.teams,
    await listProjectEmployees(room.env.DB, projectGameId),
    () => crypto.randomUUID(),
  );
  return room.ctx.storage.transaction(async (transaction) => {
    const current = await transaction.get("teamEmployees");
    if (current) return current;
    await transaction.put("teamEmployees", seeded);
    return seeded;
  });
}

// A team's payroll goes to its members and to the teacher only.
function sendTeamEmployees(room, teamId, employees) {
  const data = JSON.stringify({ type: "team_employees", teamId, employees });
  for (const ws of room.ctx.getWebSockets()) {
    const who = ws.deserializeAttachment();
    if (who?.role !== "teacher" && who?.teamId !== teamId) continue;
    try {
      ws.send(data);
    } catch {
      console.log("Error sending team employees to a socket");
    }
  }
}

export async function getTeamEmployees({ room, user, payload, reply }) {
  const teamId = user.role === "teacher" ? payload?.teamId : user.teamId;
  if (!teamId) throw new Error("Join a team first");
  const all = await loadTeamEmployees(room);
  reply({ type: "team_employees", teamId, employees: all[teamId] ?? [] });
}

async function changeTeamEmployees(room, user, change) {
  if (user.role !== "student") throw new Error("Only students edit their team's payroll");
  const teamId = user.teamId;
  if (!teamId) throw new Error("Join a team first");
  assertDecisionsOpen(await room.ctx.storage.get("gameState"));

  await loadTeamEmployees(room);
  const employees = await room.ctx.storage.transaction(async (transaction) => {
    const all = (await transaction.get("teamEmployees")) ?? {};
    const next = change(all[teamId] ?? []);
    await transaction.put("teamEmployees", { ...all, [teamId]: next });
    return next;
  });
  sendTeamEmployees(room, teamId, employees);
}

export async function createTeamEmployee({ room, user, payload }) {
  await changeTeamEmployees(room, user, (list) =>
    createEmployee(list, payload?.employee, crypto.randomUUID()),
  );
}

export async function updateTeamEmployee({ room, user, payload }) {
  await changeTeamEmployees(room, user, (list) =>
    updateEmployee(list, payload?.id, payload?.employee),
  );
}

export async function deleteTeamEmployee({ room, user, payload }) {
  await changeTeamEmployees(room, user, (list) => deleteEmployee(list, payload?.id));
}

// --- Team suppliers (services/team-suppliers.service.js) -------------------

// The project's BOM + catalog (read once) and every team's supplier per part,
// seeded with the project supplier (Excel cost) the first time anyone needs them.
async function loadTeamSuppliers(room) {
  let setup = await room.ctx.storage.get("supplierSetup");
  if (!setup) {
    const projectGameId = await room.ctx.storage.get("projectGameId");
    if (!Number.isInteger(projectGameId)) throw new Error("The room's project is unavailable");
    setup = await loadSupplierSetup(room.env.DB, projectGameId);
  }
  const teamState = await getTeamState(room.ctx.storage);
  const seeded = seedTeamSuppliers(teamState?.teams, setup);
  return room.ctx.storage.transaction(async (transaction) => {
    const storedSetup = (await transaction.get("supplierSetup")) ?? setup;
    const assignments = (await transaction.get("teamSuppliers")) ?? seeded;
    await transaction.put("supplierSetup", storedSetup);
    await transaction.put("teamSuppliers", assignments);
    return { setup: storedSetup, assignments };
  });
}

// A team's suppliers go to its members and to the teacher only.
function sendTeamSuppliers(room, teamId, view) {
  const data = JSON.stringify({ type: "team_suppliers", teamId, ...view });
  for (const ws of room.ctx.getWebSockets()) {
    const who = ws.deserializeAttachment();
    if (who?.role !== "teacher" && who?.teamId !== teamId) continue;
    try {
      ws.send(data);
    } catch {
      console.log("Error sending team suppliers to a socket");
    }
  }
}

export async function getTeamSuppliers({ room, user, payload, reply }) {
  const teamId = user.role === "teacher" ? payload?.teamId : user.teamId;
  if (!teamId) throw new Error("Join a team first");
  const { setup, assignments } = await loadTeamSuppliers(room);
  reply({ type: "team_suppliers", teamId, ...teamSupplierView(setup, assignments[teamId]) });
}

export async function changeTeamSupplierChoice({ room, user, payload }) {
  if (user.role !== "student") throw new Error("Only students choose their team's suppliers");
  const teamId = user.teamId;
  if (!teamId) throw new Error("Join a team first");
  const gameState = await room.ctx.storage.get("gameState");
  assertDecisionsOpen(gameState);
  if (gameState?.status !== "running") throw new Error("Suppliers can only be changed while the game runs");

  const { setup } = await loadTeamSuppliers(room);
  const assignment = await room.ctx.storage.transaction(async (transaction) => {
    const all = (await transaction.get("teamSuppliers")) ?? {};
    const next = changeTeamSupplier(all[teamId] ?? {}, setup, payload?.requiredMaterialId, payload?.supplierId);
    await transaction.put("teamSuppliers", { ...all, [teamId]: next });
    return next;
  });
  sendTeamSuppliers(room, teamId, teamSupplierView(setup, assignment));
}

// --- Round close = one project year (services/round-close.service.js) ------

// Applies the year `round` stands for (round 1 = year zero) to every team's
// balance: + that year's net cash flow with the team's payroll and suppliers.
// A failure here must not stop the game: it is reported and the round moves on.
async function closeRoundYear(room, round) {
  try {
    const projectGameId = await room.ctx.storage.get("projectGameId");
    if (!Number.isInteger(projectGameId)) return;
    const teams = (await getTeamState(room.ctx.storage))?.teams ?? [];
    const employeesByTeam = await loadTeamEmployees(room);
    const { assignments } = await loadTeamSuppliers(room);
    const partCostsByTeam = Object.fromEntries(
      Object.entries(assignments).map(([teamId, assignment]) => [teamId, partCostsFor(assignment)]),
    );

    const premises = await loadRoomPremises(room.ctx.storage, room.env.DB, projectGameId);

    const { closeTeamYears } = await import("../services/round-close.service.js");
    const flows = await closeTeamYears(
      room.env.DB,
      projectGameId,
      teams,
      { premises: premises?.premises, employeesByTeam, partCostsByTeam },
      round - 1,
    );

    const { state, results } = await room.ctx.storage.transaction(async (transaction) => {
      const current = await transaction.get("productionState");
      const teamsState = { ...(current?.teams ?? {}) };
      const closed = {};
      for (const [teamId, flow] of Object.entries(flows)) {
        if (!teamsState[teamId]) continue;
        const balance = teamsState[teamId].balance + flow.netFlow;
        teamsState[teamId] = { ...teamsState[teamId], balance };
        closed[teamId] = { ...flow, balance };
      }
      const next = current ? { ...current, teams: teamsState } : null;
      if (next) await transaction.put("productionState", next);
      const history = (await transaction.get("roundResults")) ?? [];
      await transaction.put("roundResults", [...history, { round, results: closed }]);
      return { state: next, results: closed };
    });

    if (state) {
      for (const teamId of Object.keys(results)) publishProductionTeam({ room, state, teamId });
    }
    sendRoundClosed(room, round, results);
  } catch (error) {
    console.error("Round close failed", error);
    room.broadcast({ type: "error", message: "The results of this round could not be calculated." });
  }
}

// Each team sees its own result; the teacher sees every team's.
function sendRoundClosed(room, round, results) {
  for (const ws of room.ctx.getWebSockets()) {
    const who = ws.deserializeAttachment();
    const visible =
      who?.role === "teacher"
        ? results
        : who?.teamId && results[who.teamId]
          ? { [who.teamId]: results[who.teamId] }
          : {};
    try {
      ws.send(JSON.stringify({ type: "round_closed", round, results: visible }));
    } catch {
      console.log("Error sending round results to a socket");
    }
  }
}

// --- Production lines (services/production-lines.service.js) --------------

export async function buyProductionLine({ room, user, payload }) {
  const { teamId, state } = await updateProductionTeam({
    room,
    user,
    update: (team, productionState) => {
      const lineId = Number(payload.lineId);
      if (!Number.isInteger(lineId) || lineId < 2 || lineId > MAX_PRODUCTION_LINES) {
        throw new Error("Choose a valid production line");
      }
      const nextLockedLine = team.lines.find((line) => !line.open);
      if (!nextLockedLine || nextLockedLine.id !== lineId) {
        throw new Error("Production lines must be opened in order");
      }
      const machine = productionState.machines.find(
        (candidate) => candidate.id === Number(payload.machineId),
      );
      if (!machine || !Number.isFinite(machine.purchaseCost) || machine.purchaseCost <= 0) {
        throw new Error("Choose a machine with a valid purchase cost");
      }
      if (team.balance < machine.purchaseCost) {
        throw new Error("The team does not have enough money to buy this machine");
      }

      const line = {
        ...nextLockedLine,
        open: true,
        machineId: machine.id,
        machineName: machine.name,
        machinePurchaseCost: machine.purchaseCost,
        secondsPerUnit: getMachineSecondsPerUnit(machine),
      };
      return {
        ...team,
        balance: team.balance - machine.purchaseCost,
        lines: team.lines.map((current) =>
          current.id === line.id ? line : current,
        ),
      };
    },
  });
  publishProductionTeam({ room, state, teamId });
}

export async function updateProductionLine({ room, user, payload }) {
  const { teamId, state } = await updateProductionTeam({
    room,
    user,
    update: (team) => {
      const lineId = Number(payload.lineId);
      const line = team.lines.find((current) => current.id === lineId);
      if (!line || !line.open) throw new Error("This production line is not open");
      const updatedLine = validateProductionLineUpdate(
        line,
        payload.field,
        payload.value,
      );
      return {
        ...team,
        lines: team.lines.map((current) =>
          current.id === lineId ? updatedLine : current,
        ),
      };
    },
  });
  publishProductionTeam({ room, state, teamId });
}

async function updateProductionTeam({ room, user, update }) {
  if (user.role !== "student") {
    throw new Error("Only students can change their team's production");
  }
  const teamId = user.teamId;
  if (!teamId) throw new Error("Join a team before managing its production");

  const state = await room.ctx.storage.transaction(async (transaction) => {
    const gameState = await transaction.get("gameState");
    assertDecisionsOpen(gameState);
    if (gameState?.status !== "running") {
      throw new Error("Production can only be changed after the game starts");
    }

    const current = await transaction.get("productionState");
    if (!current?.teams?.[teamId]) throw new Error("Team production was not found");
    const nextTeam = update(current.teams[teamId], current);
    const next = {
      ...current,
      teams: { ...current.teams, [teamId]: nextTeam },
    };
    await transaction.put("productionState", next);
    return next;
  });
  return { teamId, state };
}

function publishProductionTeam({ room, state, teamId }) {
  const team = getProductionTeam(state, teamId);
  const message = JSON.stringify({
    type: "production_updated",
    teamId,
    team,
  });
  for (const ws of room.ctx.getWebSockets()) {
    const user = ws.deserializeAttachment();
    if (user?.role !== "teacher" && user?.teamId !== teamId) continue;
    try {
      ws.send(message);
    } catch (error) {
      console.error("Could not publish team production update", error);
    }
  }
}
