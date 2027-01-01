import { capacityForIndex, integratedSalary } from "../model/applyDerivedBase.js";
import { projectYears } from "../timeline.js";
import { LINE_OPENING_EXTRA_COST, LINE_SCHEDULE_FIELDS, MIN_QUALITY_YIELD, MIN_STAFF_SHARE, NORMAL_SHIFT_HOURS, QUALITY_LOSS_PER_EXTRA_HOUR, STAFF_SHORTFALL_PENALTY } from "../../../utils/constants/game.js";

// Game production lines: the project's own lines (Excel Capacidad sheet) and
// the direct-labor crew each one needs (Excel Empleados_2). Shared by the
// dashboard, the round close (through applyTeamDecisions) and the worker's
// line purchase / payroll checks, so all of them use the same rules.

const finite = (value) => typeof value === "number" && Number.isFinite(value);
const firstOf = (value) => (Array.isArray(value) ? value[0] : value);

/** Direct labor (DL / MOD positions) runs the lines - same rule as applyDerivedBase. */
export function isLineCrewPosition(employee) {
  const name = String(employee?.name ?? "").trim().toUpperCase();
  return name.startsWith("DL ") || name.startsWith("MOD ");
}

/** Lines the project runs in year zero (Capacidad sheet), at least 1. */
export function projectLineCount(cbm) {
  const lines = Number(firstOf(cbm?.capacity?.line?.productionLines));
  return Number.isFinite(lines) && lines >= 1 ? Math.round(lines) : 1;
}

/** Year-zero schedule of one project line, the start of every game line. */
export function projectLineSchedule(cbm) {
  const line = cbm?.capacity?.line ?? {};
  return Object.fromEntries(LINE_SCHEDULE_FIELDS.map((field) => [field, Number(firstOf(line[field]))]));
}

/**
 * Crew of one line: every direct position of the project's payroll divided by
 * the project's lines. perLine may be fractional (3 people / 2 lines = 1.5),
 * so a team starts at exactly 100% staffing; hire = whole people a new line adds.
 */
export function lineCrew(projectEmployees, lineCount) {
  const lines = Math.max(1, lineCount);
  return (projectEmployees ?? [])
    .filter((employee) => isLineCrewPosition(employee) && Number(employee.cantidad) > 0)
    .map((employee) => {
      const perLine = Number(employee.cantidad) / lines;
      return {
        name: employee.name,
        perLine,
        hire: Math.max(1, Math.round(perLine)),
        employee,
      };
    });
}

export function directStaff(employees) {
  return (employees ?? [])
    .filter(isLineCrewPosition)
    .reduce((total, employee) => total + Math.max(0, Number(employee.cantidad) || 0), 0);
}

export function requiredStaff(crew, openLines) {
  return (crew ?? []).reduce((total, position) => total + position.perLine, 0) * openLines;
}

export function minimumStaff(crew, openLines) {
  return Math.ceil(MIN_STAFF_SHARE * requiredStaff(crew, openLines) - 1e-9);
}

export function staffCoverage(employees, crew, openLines) {
  const required = requiredStaff(crew, openLines);
  return required > 0 ? Math.min(1, directStaff(employees) / required) : 1;
}

/**
 * A line's quality: the project's yield, minus understaffing and shifts longer
 * than normalHours (NORMAL_SHIFT_HOURS, or the project's own shift if longer).
 */
export function lineQualityYield(baseYield, coverage, hoursShift, normalHours = NORMAL_SHIFT_HOURS) {
  if (!finite(baseYield)) return baseYield;
  const shortfall = 1 - Math.min(1, Math.max(0, coverage));
  const extraHours = Math.max(0, (Number(hoursShift) || 0) - Math.max(NORMAL_SHIFT_HOURS, normalHours || 0));
  const value =
    baseYield * (1 - STAFF_SHORTFALL_PENALTY * shortfall) - QUALITY_LOSS_PER_EXTRA_HOUR * extraHours;
  return Math.min(1, Math.max(MIN_QUALITY_YIELD, value));
}

/** Units a line can make in a year (Capacidad's "Anual Capacity", one line). */
export function lineAnnualCapacity(line, secondsPerUnit) {
  if (!finite(secondsPerUnit) || secondsPerUnit <= 0) return 0;
  return (
    (3600 / secondsPerUnit) *
    line.hoursShift *
    line.shifts *
    line.weekWorkingDays *
    line.monthsWorkingWeeks *
    line.yearWorkingMonths
  );
}

/**
 * One-time cost of opening a line: one month of the crew it hires (team's
 * current salary for that position, project salary otherwise) + extra.
 */
export function lineOpeningCost(crew, teamEmployees) {
  const payroll = (crew ?? []).reduce((total, position) => {
    const teamPosition = (teamEmployees ?? []).find((employee) => employee.name === position.name);
    const { salarioIntegrado } = integratedSalary(teamPosition ?? position.employee);
    return total + salarioIntegrado * position.hire;
  }, 0);
  return payroll + LINE_OPENING_EXTRA_COST;
}

/** Payroll after a line opens: the crew is added to the team's positions. */
export function hireLineCrew(teamEmployees, crew, makeId) {
  const next = [...(teamEmployees ?? [])];
  for (const position of crew ?? []) {
    const index = next.findIndex((employee) => employee.name === position.name);
    if (index >= 0) {
      next[index] = { ...next[index], cantidad: Number(next[index].cantidad) + position.hire };
    } else {
      next.push({ ...position.employee, id: makeId(), fromProject: false, cantidad: position.hire });
    }
  }
  return next;
}

/**
 * The team's lines applied on the model (game only). Mutates `model` (a copy
 * made by applyTeamDecisions):
 * - capacity: the project's own plan for each year (Capacidad sheet, which
 *   may change lines, shifts or machine time by year) scaled by the team's
 *   lines against the project's year-zero lines - more lines or longer
 *   schedules raise it, fewer lower it;
 * - quality yield: each year's project yield minus understaffing and long
 *   shifts (capacity-weighted across lines);
 * - units sold: min(demand, capacity x quality). If the project's own plan
 *   already falls short of demand, the calculator still sells the demand;
 *   then the team sells it scaled by how far it is from that plan.
 * With the project's lines, schedule and payroll nothing changes: the game
 * starts on the calculator's numbers.
 */
export function applyTeamProduction(model, projectCbm, lines, purchaseOrders) {
  const openLines = (lines ?? []).filter((line) => line.open);
  const line = model.capacity?.line ?? {};
  const years = projectYears(model);
  const lineCount = projectLineCount(projectCbm);
  const crew = lineCrew(projectCbm.employees, lineCount);
  const coverage = staffCoverage(model.employees, crew, openLines.length);
  const schedule = projectLineSchedule(projectCbm);

  const series = (field) => years.map((_, index) => (Array.isArray(line[field]) ? line[field][index] : line[field]));
  const baseYield = series("qualityYield");
  const planLines = series("productionLines");
  // Each team line against one project line (1 = same schedule).
  const weights = openLines.map((current) =>
    LINE_SCHEDULE_FIELDS.reduce(
      (ratio, field) => ratio * (schedule[field] > 0 ? current[field] / schedule[field] : 1),
      1,
    ),
  );
  const scale = weights.reduce((sum, weight) => sum + weight, 0) / lineCount;
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);

  const qualityYield = years.map((_, index) => {
    const yields = openLines.map((current) =>
      lineQualityYield(baseYield[index], coverage, current.hoursShift, schedule.hoursShift),
    );
    if (!yields.length || yields.every((value) => value === yields[0])) return yields[0] ?? baseYield[index];
    return yields.reduce((sum, value, lineIndex) => sum + value * weights[lineIndex], 0) / totalWeight;
  });

  model.capacity = {
    ...model.capacity,
    line: {
      ...line,
      qualityYield,
      productionLines: planLines.map((value) => (finite(value) ? value * scale : value)),
    },
  };

  const yearlyTotals = Object.entries(purchaseOrders ?? {})
    .map(([year, total]) => ({ year: Number(year), total }))
    .filter(({ total }) => finite(total))
    .map(({ year, total }) => {
      const index = years.indexOf(year);
      const plan = capacityForIndex(line, index).capacity;
      if (!finite(plan) || !finite(baseYield[index]) || !finite(qualityYield[index])) return { year, total };
      const planSellable = plan * baseYield[index];
      const sellable = plan * scale * qualityYield[index];
      if (sellable >= Math.min(planSellable, total)) return { year, total };
      const cap = planSellable >= total ? sellable : (total * sellable) / planSellable;
      return { year, total: Math.max(0, Math.floor(cap)) };
    });
  model.demand = { ...model.demand, yearlyTotals };
  return { coverage, crew };
}
