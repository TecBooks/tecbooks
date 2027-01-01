import { lineAnnualCapacity } from "../../../src/sims/project-feasibility/game/productionLines.js";
import {
  DEFAULT_LINE_SCHEDULE,
  LINE_SCHEDULE_FIELDS,
  MIN_MAX_PRODUCTION_LINES,
} from "../../../src/utils/constants/game.js";

export function calculateAnnualCapacity(line) {
  return lineAnnualCapacity(line, line.secondsPerUnit);
}

/** Project schedule with defaults for blank fields. */
export function lineScheduleFrom(projectSchedule) {
  return Object.fromEntries(
    LINE_SCHEDULE_FIELDS.map((field) => {
      const value = Number(projectSchedule?.[field]);
      return [field, Number.isFinite(value) && value > 0 ? value : DEFAULT_LINE_SCHEDULE[field]];
    }),
  );
}

/**
 * A team's lines at the start: the project's lines open, with the project's
 * schedule and machine time, plus one more to buy.
 */
export function createProductionTeamState(startingBalance, { lineCount = 1, schedule, secondsPerUnit, productionLines = true } = {}) {
  // Families without production lines (Standard: Human Capital, Real Estate,
  // Agribusiness) only keep the team's balance.
  if (productionLines === false) return { balance: startingBalance, lines: [] };
  const total = Math.max(MIN_MAX_PRODUCTION_LINES, lineCount + 1);
  const lineSchedule = lineScheduleFrom(schedule);
  return {
    balance: startingBalance,
    lines: Array.from({ length: total }, (_, index) => ({
      id: index + 1,
      open: index < lineCount,
      secondsPerUnit,
      ...lineSchedule,
    })),
  };
}

const INTEGER_FIELDS = ["shifts", "weekWorkingDays", "monthsWorkingWeeks", "yearWorkingMonths"];

export function validateProductionLineUpdate(line, field, value) {
  if (!LINE_SCHEDULE_FIELDS.includes(field)) {
    throw new Error("This production line field cannot be changed");
  }
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error("Production line values must be finite numbers");
  }

  const next = { ...line, [field]: value };
  if (INTEGER_FIELDS.includes(field) && !Number.isInteger(value)) {
    throw new Error("This production line value must be an integer");
  }
  if (field === "hoursShift" && (value < 0.25 || value > 24)) {
    throw new Error("Hours per shift must be between 0.25 and 24");
  }
  if (field === "hoursShift" && Math.abs(value / 0.25 - Math.round(value / 0.25)) >= 1e-8) {
    throw new Error("Hours per shift must use increments of 0.25");
  }
  if (field === "shifts" && (value < 1 || value > Math.floor(24 / line.hoursShift))) {
    throw new Error("Shift hours cannot exceed 24 hours per day");
  }
  if (field === "hoursShift" && next.hoursShift * next.shifts > 24) {
    throw new Error("Shift hours cannot exceed 24 hours per day");
  }
  if (field === "weekWorkingDays" && (value < 1 || value > 7)) {
    throw new Error("Working days per week must be between 1 and 7");
  }
  if (field === "monthsWorkingWeeks" && (value < 1 || value > 5)) {
    throw new Error("Working weeks per month must be between 1 and 5");
  }
  if (field === "yearWorkingMonths" && (value < 1 || value > 12)) {
    throw new Error("Working months per year must be between 1 and 12");
  }

  return next;
}
