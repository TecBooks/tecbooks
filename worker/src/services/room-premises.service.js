import { getGamePremises } from "./premises.service.js";
import { AMOUNT_PREMISES } from "../../../src/utils/constants/game.js";
import { STORAGE_KEYS } from "../utils/constants/game-room.js";

// A game room's premises: a copy of the project's premises kept in the
// GameRoom Durable Object. The teacher's live edits change this copy only, so
// the uploaded project (D1) and every other room stay untouched.
// AMOUNT_PREMISES are plain amounts; every other premise is a rate stored as
// a fraction (0.035 = 3.5%).

export const isRatePremise = (path) =>
  Array.isArray(path) && !AMOUNT_PREMISES.includes(path[0]);

function invalid(message) {
  return new Error(message);
}

/**
 * The room's premises ({ years, premises }), seeded once from the project's
 * D1 premises. Re-seeded if the room now points at another project.
 */
export async function loadRoomPremises(storage, database, projectGameId) {
  const stored = await storage.get(STORAGE_KEYS.roomPremises);
  if (stored?.projectGameId === projectGameId) return stored.data;
  const data = await getGamePremises(database, projectGameId);
  await storage.put(STORAGE_KEYS.roomPremises, { projectGameId, data });
  return data;
}

function validatePremiseValue(path, value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw invalid("Premise values must be numbers");
  }
  if (path[0] === "startingMoney" && value < 0) {
    throw invalid("Starting money can't be negative");
  }
  if (path[0] === "fxClose" && value <= 0) {
    throw invalid("The exchange rate must be greater than 0");
  }
  if (isRatePremise(path) && (value < 0 || value > 1)) {
    throw invalid("Rates must be between 0% and 100%");
  }
}

/**
 * Pure: the room premises with one value changed. `index` is the year index
 * for yearly series; single values (starting money, demand growth) use 0.
 */
export function applyRoomPremiseChange(data, { path, index, value } = {}) {
  if (!data?.premises) throw invalid("Project premises are unavailable");
  if (!Array.isArray(path) || path.length === 0 || path.length > 2) {
    throw invalid("Invalid premise change");
  }
  if (!Number.isInteger(index) || index < 0 || index >= (data.years?.length ?? 0)) {
    throw invalid("Invalid premise year");
  }
  validatePremiseValue(path, value);

  const premises = structuredClone(data.premises);
  const parent = path.length === 2 ? premises[path[0]] : premises;
  const key = path.at(-1);
  if (!parent || typeof parent !== "object" || !Object.hasOwn(parent, key)) {
    throw invalid("Unknown premise");
  }
  if (Array.isArray(parent[key])) {
    if (index >= parent[key].length) throw invalid("Invalid premise year");
    parent[key][index] = value;
  } else {
    if (index !== 0) throw invalid("This premise has a single value");
    parent[key] = value;
  }
  return { ...data, premises };
}

export async function updateRoomPremise(storage, change) {
  return storage.transaction(async (transaction) => {
    const stored = await transaction.get(STORAGE_KEYS.roomPremises);
    if (!stored?.data) throw invalid("Project premises are unavailable");
    const data = applyRoomPremiseChange(stored.data, change);
    await transaction.put(STORAGE_KEYS.roomPremises, { ...stored, data });
    return data;
  });
}
