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
const MAX_NAME = 80;
const MAX_TYPE = 40;
const MAX_SALARY = 10_000_000;
const MAX_RATE = 10;
const MAX_QUANTITY = 10_000;
const MAX_EMPLOYEES = 200;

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
    name: cleanText(input.name, MAX_NAME, "Name", true),
    type: cleanText(input.type, MAX_TYPE, "Type", false),
    percepcion: cleanNumber(input.percepcion, { label: "Salary", max: MAX_SALARY }),
    cantidad: cleanNumber(input.cantidad, { label: "Quantity", max: MAX_QUANTITY, integer: true }),
  };
  for (const field of EMPLOYEE_RATE_FIELDS) {
    employee[field] = cleanNumber(input[field], { label: field, max: MAX_RATE });
  }
  return employee;
}

export function createEmployee(list, input, id) {
  if (list.length >= MAX_EMPLOYEES) throw invalid(`A team can have at most ${MAX_EMPLOYEES} positions`);
  return [...list, { id, ...sanitizeEmployee(input) }];
}

export function updateEmployee(list, id, input) {
  const index = list.findIndex((employee) => employee.id === id);
  if (index < 0) throw invalid("Employee not found");
  const next = [...list];
  next[index] = { id, ...sanitizeEmployee({ ...list[index], ...input }) };
  return next;
}

export function deleteEmployee(list, id) {
  if (!list.some((employee) => employee.id === id)) throw invalid("Employee not found");
  return list.filter((employee) => employee.id !== id);
}

/** Every team gets its own copy of the project's employees, each with an id. */
export function seedTeamEmployees(teams, projectEmployees, makeId) {
  return Object.fromEntries(
    (teams ?? []).map((team) => [
      team.id,
      (projectEmployees ?? []).map((employee) => ({
        id: makeId(),
        // Uploaded rows were already validated; only fit them to the edit limits.
        ...sanitizeEmployee({
          ...employee,
          name: String(employee.name || "Employee").slice(0, MAX_NAME),
          type: String(employee.type ?? "").slice(0, MAX_TYPE),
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
