import {
  DEFAULT_LINE_PARAMETERS,
} from "../config/production-lines.config.js";

export const MONTHLY_MACHINE_MAINTENANCE_RATE = 0.01;

const REFERENCE_MONTHLY_OPERATING_HOURS =
  DEFAULT_LINE_PARAMETERS.hoursShift *
  DEFAULT_LINE_PARAMETERS.shifts *
  DEFAULT_LINE_PARAMETERS.weekWorkingDays *
  DEFAULT_LINE_PARAMETERS.monthsWorkingWeeks;

export function calculateMonthlyProductionOperatingCost({
  productionPayroll,
  monthlyServices,
  machinePurchaseCost = 0,
  activeLineCount = 1,
  line,
}) {
  const scheduledMonthlyHours =
    line.hoursShift *
    line.shifts *
    line.weekWorkingDays *
    line.monthsWorkingWeeks;
  const scheduleFactor =
    scheduledMonthlyHours / REFERENCE_MONTHLY_OPERATING_HOURS;
  const sharedCostPerLine =
    (productionPayroll + monthlyServices) / Math.max(1, activeLineCount);
  const monthlyMaintenance =
    machinePurchaseCost * MONTHLY_MACHINE_MAINTENANCE_RATE;

  return (sharedCostPerLine + monthlyMaintenance) * scheduleFactor;
}
