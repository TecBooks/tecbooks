import { normalizeLabel } from '../../../parse/cells.js'

const positive = (value) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined)

/**
 * Plant calendar rows of Capacity › Installed capacity by year. The templates
 * name them differently (F1: operating_days_per_week, Transformative:
 * working_days_per_week), so they are found by pattern.
 */
export const PLANT_CALENDAR = [
  ['hoursShift', 'hours per shift', /hours_per_shift/],
  ['shifts', 'shifts per day', /shifts_per_day/],
  ['productionLines', 'production lines', /production_lines/],
  ['weekWorkingDays', 'days per week', /days_per_week/],
  ['monthsWorkingWeeks', 'weeks per month', /weeks_per_month/],
  ['yearWorkingMonths', 'months per year', /months_per_year/],
]

/** The Installed capacity row for a PLANT_CALENDAR pattern (or undefined). */
export function calendarRow(installed, pattern) {
  return Object.entries(installed ?? {}).find(([key]) => pattern.test(key))?.[1]
}

/**
 * Capacity › Processes with their times per year (Operaciones op_03/op_04):
 * cycle = process time ÷ operators; effective = cycle ÷ efficiency(year);
 * labor = process time ÷ efficiency(year). Efficiency comes from
 * Capacity › Annual data by process (`efficiency_<process key>`, or a row
 * with the process description and an Efficiency category); blank = 1.
 * Processes without any time are left out.
 *
 * @returns {{ key, description, processSeconds, cycle, efficiency: number[], effective: number[], labor: number[] }[]}
 *   per-year arrays aligned with `years`.
 */
export function processRouting(capacity, years) {
  const efficiencyRows = Object.entries(capacity?.annualByProcess ?? {})
  return (capacity?.processes ?? [])
    .filter((process) => positive(process.processSeconds) || positive(process.cycleSeconds))
    .map((process) => {
      const operators = positive(process.operators)
      const processSeconds = positive(process.processSeconds) ?? process.cycleSeconds * (operators ?? 1)
      const cycle = operators ? processSeconds / operators : (positive(process.cycleSeconds) ?? processSeconds)
      const description = normalizeLabel(process.description)
      const efficiencyRow = efficiencyRows.find(
        ([key, entry]) =>
          (process.key && key === `efficiency_${process.key}`) ||
          (/efficien/.test(normalizeLabel(entry.category ?? key)) && normalizeLabel(entry.label) === description),
      )?.[1]
      const efficiency = years.map((year) => positive(efficiencyRow?.byYear?.[year]) ?? 1)
      return {
        key: process.key ?? process.description,
        description: process.description ?? process.key,
        processSeconds,
        cycle,
        efficiency,
        effective: efficiency.map((value) => cycle / value),
        labor: efficiency.map((value) => processSeconds / value),
      }
    })
}

/** Bottleneck effective seconds per unit, per year (op_05: the slowest process), or undefined without processes. */
export function bottleneckSeconds(routing, years) {
  if (routing.length === 0) return years.map(() => undefined)
  return years.map((_, index) => Math.max(...routing.map((process) => process.effective[index])))
}
