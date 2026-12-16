// Every team's production lines (Durable Object storage key "productionState").
// A team starts with the project's own lines, schedule and machine time
// (Excel Capacidad) and can buy one more line: one month of the line's crew
// (Excel Empleados_2 direct labor ÷ project lines) + LINE_OPENING_EXTRA_COST,
// and the crew is hired. Rules shared with the dashboard live in
// src/sims/project-feasibility/game/productionLines.js.
import { getGameById } from "../models/feasibility-read.model.js";
import { buildFeasibilityModel } from "./feasibility-model.service.js";
import {
  calculateAnnualCapacity,
  createProductionTeamState,
} from "../config/production-lines.config.js";
import {
  lineCrew,
  minimumStaff,
  projectLineCount,
  projectLineSchedule,
  requiredStaff,
} from "../../../src/sims/project-feasibility/game/productionLines.js";
import { PRODUCTION_STATE_VERSION, STORAGE_KEYS } from "../utils/constants/game-room.js";


function firstOf(value) {
  return Array.isArray(value) ? value[0] : value;
}

/** What every team's lines start from: the project's lines and crew. */
export function productionSetupFromCbm(cbm) {
  const lineCount = projectLineCount(cbm);
  const secondsPerUnit = Number(firstOf(cbm?.capacity?.line?.secondsPerUnit));
  return {
    startingBalance: Math.max(0, Number(cbm?.premises?.startingMoney) || 0),
    lineCount,
    schedule: projectLineSchedule(cbm),
    secondsPerUnit: Number.isFinite(secondsPerUnit) && secondsPerUnit > 0 ? secondsPerUnit : null,
    crew: lineCrew(cbm?.employees, lineCount),
  };
}

export async function loadProductionLineSetup(database, gameId) {
  const game = await getGameById(database, gameId);
  if (!game) throw new Error("The room's project was not found");
  return productionSetupFromCbm(await buildFeasibilityModel(database, game));
}

/**
 * Seeds the room's lines once (and re-seeds rooms from the machine-based
 * version, keeping balances). loadSetup only runs when seeding is needed.
 */
export async function ensureProductionState(storage, loadSetup, teams) {
  const stored = await storage.get(STORAGE_KEYS.productionState);
  if (stored?.version === PRODUCTION_STATE_VERSION) return stored;
  const setup = await loadSetup();
  return storage.transaction(async (transaction) => {
    const existing = await transaction.get(STORAGE_KEYS.productionState);
    if (existing?.version === PRODUCTION_STATE_VERSION) return existing;

    const state = {
      version: PRODUCTION_STATE_VERSION,
      crew: setup.crew,
      teams: Object.fromEntries(
        (teams ?? []).map((team) => {
          const fresh = createProductionTeamState(setup.startingBalance, setup);
          const balance = existing?.teams?.[team.id]?.balance;
          return [team.id, Number.isFinite(balance) ? { ...fresh, balance } : fresh];
        }),
      ),
    };
    await transaction.put(STORAGE_KEYS.productionState, state);
    return state;
  });
}

export function getProductionTeam(state, teamId) {
  const team = state.teams[teamId];
  if (!team) return null;
  const activeLineCount = team.lines.filter((line) => line.open).length;
  return {
    ...team,
    activeLineCount,
    requiredStaff: requiredStaff(state.crew, activeLineCount),
    minimumStaff: minimumStaff(state.crew, activeLineCount),
    lines: team.lines.map((line) => ({
      ...line,
      unitsPerHour: line.secondsPerUnit > 0 ? 3600 / line.secondsPerUnit : 0,
      annualCapacity: calculateAnnualCapacity(line),
    })),
  };
}

export function getProductionPayload(state, role, teamId) {
  const teamIds = role === "teacher" ? Object.keys(state.teams) : [teamId];
  const teams = Object.fromEntries(
    teamIds
      .filter((id) => id && state.teams[id])
      .map((id) => [id, getProductionTeam(state, id)]),
  );
  return { crew: state.crew ?? [], teams };
}
