// GameRoom Durable Object settings. Game rules shared with the frontend live
// in src/utils/constants/game.js.
import { PLANT_LOCATION } from "../../../../src/utils/constants/game.js";

/** Every key the GameRoom keeps in its storage. */
export const STORAGE_KEYS = Object.freeze({
  gameId: "gameId",
  projectGameId: "projectGameId",
  gameState: "gameState",
  teamState: "teamState",
  productionState: "productionState",
  teamEmployees: "teamEmployees",
  supplierSetup: "supplierSetup",
  teamSuppliers: "teamSuppliers",
  roundResults: "roundResults",
  riskPremium: "riskPremium",
  roomPremises: "roomPremises",
  // { projectGameId, rules } - GameRules of the room's project family.
  gameRules: "gameRules",
  // Standard families: { room: { [editKey]: value }, teams: { [teamId]: { [editKey]: value } } }.
  standardEdits: "standardEdits",
  // { projectGameId, cbm } - the room project's CBM, built from D1 once (ProjectSource).
  roomProject: "roomProject",
});

/** productionState shape version; older rooms are re-seeded (keeping balances). */
export const PRODUCTION_STATE_VERSION = 2;

/** Rooms older than this are closed by the scheduled cleanup. */
export const STALE_ROOM_MAX_AGE_HOURS = 24;

/** Join codes: ROOM_CODE_LENGTH characters from this alphabet. */
export const ROOM_CODE_ALPHABET = "ABCDFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz1234567890";
export const ROOM_CODE_LENGTH = 6;

/** Limits of a team's payroll edits. */
export const PAYROLL_LIMITS = Object.freeze({
  name: 80,
  type: 40,
  salary: 10_000_000,
  rate: 10,
  quantity: 10_000,
  positions: 200,
});

/** Every team starts on the project's own supplier: Excel cost, 100% quality. */
export const PROJECT_SUPPLIER_ID = 0;
export const PROJECT_SUPPLIER = Object.freeze({
  id: PROJECT_SUPPLIER_ID,
  name: "Project supplier",
  country: PLANT_LOCATION.country,
  city: PLANT_LOCATION.city,
  latitude: PLANT_LOCATION.latitude,
  longitude: PLANT_LOCATION.longitude,
  priceLevel: 1,
  qualityYield: 1,
  isProjectSupplier: true,
});
