// Payroll each team edits during a game. It lives in the GameRoom Durable
// Object (storage key "teamEmployees": { [teamId]: Employee[] }), seeded from
// the selected project's employees, so the uploaded project is never changed
// and every team starts from the same payroll.
//
// Employee = the CBM Empleados_2 shape plus an id:
// { id, name, type, percepcion, cantidad, imss, infonavit, valesDespensa,
//   primaVacacional, aguinaldo, fondoAhorro, comedor, isr }
// Rates are decimals (0.03 = 3%), as in the CBM.

import { mapEmployeeRows } from "../mappers/game-to-cbm.mapper.js";
import {
  getGameTeamId,
  listEmployeeCompensation,
  listTeamEmployees,
} from "../models/feasibility-read.model.js";
import { MIN_PER_POSITION } from "../../../src/utils/constants/game.js";
import { PAYROLL_LIMITS } from "../utils/constants/game-room.js";

export const EMPLOYEE_RATE_FIELDS = [
  "imss",
  "infonavit",
  "valesDespensa",
  "primaVacacional",
  "aguinaldo",
  "fondoAhorro",
  "comedor",
  "isr",
];

function invalid(message) {
  return new Error(message);
}

function cleanText(value, max, label, required) {
  const text = typeof value === "string" ? value.trim() : "";
  if (required && !text) throw invalid(`${label} is required`);
  if (text.length > max) throw invalid(`${label} is longer than ${max} characters`);
  return text;
}

function cleanNumber(value, { label, max, integer = false }) {
  if (value === null || value === undefined || value === "") return 0;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) throw invalid(`${label} must be a number of 0 or more`);
  if (number > max) throw invalid(`${label} cannot be more than ${max}`);
  if (integer && !Number.isInteger(number)) throw invalid(`${label} must be a whole number`);
  return number;
}

/** Validated employee fields (no id). Throws an Error with a user-facing message. */
export function sanitizeEmployee(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw invalid("Invalid employee");
  const employee = {
    name: cleanText(input.name, PAYROLL_LIMITS.name, "Name", true),
    type: cleanText(input.type, PAYROLL_LIMITS.type, "Type", false),
    percepcion: cleanNumber(input.percepcion, { label: "Salary", max: PAYROLL_LIMITS.salary }),
    cantidad: cleanNumber(input.cantidad, { label: "Quantity", max: PAYROLL_LIMITS.quantity, integer: true }),
  };
  for (const field of EMPLOYEE_RATE_FIELDS) {
    employee[field] = cleanNumber(input[field], { label: field, max: PAYROLL_LIMITS.rate });
  }
  return employee;
}

// Positions come from the project (fromProject) or were added by the team.
// A project position can't be removed: it keeps at least MIN_PER_POSITION
// people, and "deleting" it brings it down to that minimum. Positions the
// team added can be deleted. Rooms seeded before the flag existed: every
// position counts as a project position.
export const isProjectPosition = (employee) => employee?.fromProject !== false;

function assertMinimum(employee, before) {
  // A project row uploaded with 0 people may keep 0 until someone raises it.
  const allowedZero = before && Number(before.cantidad) < MIN_PER_POSITION && employee.cantidad === Number(before.cantidad);
  if (employee.cantidad < MIN_PER_POSITION && !allowedZero) {
    throw invalid(`Each position needs at least ${MIN_PER_POSITION} person`);
  }
  return employee;
}

export function createEmployee(list, input, id) {
  if (list.length >= PAYROLL_LIMITS.positions) throw invalid(`A team can have at most ${PAYROLL_LIMITS.positions} positions`);
  return [...list, assertMinimum({ id, fromProject: false, ...sanitizeEmployee(input) })];
}

export function updateEmployee(list, id, input) {
  const index = list.findIndex((employee) => employee.id === id);
  if (index < 0) throw invalid("Employee not found");
  const before = list[index];
  const next = [...list];
  next[index] = assertMinimum(
    { id, fromProject: isProjectPosition(before), ...sanitizeEmployee({ ...before, ...input }) },
    before,
  );
  return next;
}

export function deleteEmployee(list, id) {
  const employee = list.find((candidate) => candidate.id === id);
  if (!employee) throw invalid("Employee not found");
  if (!isProjectPosition(employee)) return list.filter((candidate) => candidate.id !== id);
  if (Number(employee.cantidad) <= MIN_PER_POSITION) {
    throw invalid(`Project positions can't be removed; this one is already at ${MIN_PER_POSITION} person`);
  }
  return list.map((candidate) => (candidate.id === id ? { ...candidate, cantidad: MIN_PER_POSITION } : candidate));
}

/** Every team gets its own copy of the project's employees, each with an id. */
export function seedTeamEmployees(teams, projectEmployees, makeId) {
  return Object.fromEntries(
    (teams ?? []).map((team) => [
      team.id,
      (projectEmployees ?? []).map((employee) => ({
        id: makeId(),
        fromProject: true,
        // Uploaded rows were already validated; only fit them to the edit limits.
        ...sanitizeEmployee({
          ...employee,
          name: String(employee.name || "Employee").slice(0, PAYROLL_LIMITS.name),
          type: String(employee.type ?? "").slice(0, PAYROLL_LIMITS.type),
        }),
      })),
    ]),
  );
}

/** The selected project's employees from D1, in CBM shape. */
export async function listProjectEmployees(database, projectGameId) {
  if (!Number.isInteger(projectGameId)) return [];
  const teamId = await getGameTeamId(database, projectGameId);
  if (!teamId) return [];
  const employees = await listTeamEmployees(database, teamId);
  const compensation = await listEmployeeCompensation(
    database,
    employees.map((employee) => employee.id),
  );
  return mapEmployeeRows(employees, compensation);
}
