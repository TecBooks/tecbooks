export const MAX_PRODUCTION_LINES = 3;

export const DEFAULT_LINE_PARAMETERS = Object.freeze({
  qualityYield: 0.8,
  secondsPerUnit: 420,
  hoursShift: 7.5,
  shifts: 2,
  weekWorkingDays: 5,
  monthsWorkingWeeks: 4,
  yearWorkingMonths: 12,
});

export function getMachinePurchaseCost(machine) {
  const yearlyCosts = (machine.acquisitionByYear ?? [])
    .map((cost) => Number(cost))
    .filter((cost) => Number.isFinite(cost) && cost > 0);

  // A machine purchase is a one-time cost: use its first positive acquisition
  // value, not the sum of book values repeated across every year in Excel.
  const fallbackPrice = Number(machine.unitPrice);
  return yearlyCosts[0] ??
    (Number.isFinite(fallbackPrice) && fallbackPrice > 0 ? fallbackPrice : 0);
}

export function getMachineSecondsPerUnit(machine) {
  // Cycle time directly controls piece throughput; process time is a fallback
  // for workbooks that leave the cycle-time column blank.
  for (const value of [machine.cycleTime, machine.processSeconds]) {
    const seconds = Number(value);
    if (Number.isFinite(seconds) && seconds > 0) return Math.round(seconds);
  }
  return DEFAULT_LINE_PARAMETERS.secondsPerUnit;
}

export function calculateAnnualCapacity(line) {
  const unitsPerHour = 3600 / line.secondsPerUnit;
  return (
    unitsPerHour *
    line.hoursShift *
    line.shifts *
    line.weekWorkingDays *
    line.monthsWorkingWeeks *
    line.yearWorkingMonths
  );
}

export function createProductionTeamState(startingBalance) {
  return {
    balance: startingBalance,
    lines: Array.from({ length: MAX_PRODUCTION_LINES }, (_, index) => ({
      id: index + 1,
      open: index === 0,
      machineId: null,
      machineName: null,
      machinePurchaseCost: 0,
      ...DEFAULT_LINE_PARAMETERS,
    })),
  };
}

export function validateProductionLineUpdate(line, field, value) {
  if (!Object.prototype.hasOwnProperty.call(DEFAULT_LINE_PARAMETERS, field)) {
    throw new Error("This production line field cannot be changed");
  }
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error("Production line values must be finite numbers");
  }

  const next = { ...line, [field]: value };
  const integerFields = [
    "secondsPerUnit",
    "shifts",
    "weekWorkingDays",
    "monthsWorkingWeeks",
    "yearWorkingMonths",
  ];
  if (integerFields.includes(field) && !Number.isInteger(value)) {
    throw new Error("This production line value must be an integer");
  }
  if (field === "qualityYield" && (value <= 0 || value > 1)) {
    throw new Error("Quality yield must be greater than 0 and at most 1");
  }
  if (
    field === "qualityYield" &&
    Math.abs(value * 100 - Math.round(value * 100)) >= 1e-8
  ) {
    throw new Error("Quality yield must use increments of 0.01");
  }
  if (field === "secondsPerUnit" && value <= 0) {
    throw new Error("Seconds per unit must be greater than 0");
  }
  if (
    field === "hoursShift" &&
    (value < 0.25 || value > 24)
  ) {
    throw new Error("Hours per shift must be between 0.25 and 24");
  }
  if (
    field === "hoursShift" &&
    Math.abs(value / 0.25 - Math.round(value / 0.25)) >= 1e-8
  ) {
    throw new Error("Hours per shift must use increments of 0.25");
  }
  if (
    field === "shifts" &&
    (value < 1 || value > Math.floor(24 / line.hoursShift))
  ) {
    throw new Error("Shift hours cannot exceed 24 hours per day");
  }
  if (
    field === "hoursShift" &&
    next.hoursShift * next.shifts > 24
  ) {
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
