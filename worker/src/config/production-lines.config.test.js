import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateAnnualCapacity,
  createProductionTeamState,
  DEFAULT_LINE_PARAMETERS,
  getMachinePurchaseCost,
  getMachineSecondsPerUnit,
  validateProductionLineUpdate,
} from "./production-lines.config.js";
import {
  calculateMonthlyProductionOperatingCost,
  MONTHLY_MACHINE_MAINTENANCE_RATE,
} from "../services/production-cost.service.js";

test("starts with one open line and the requested production defaults", () => {
    const state = createProductionTeamState(1000);

    assert.equal(state.balance, 1000);
    assert.equal(state.lines.length, 3);
    assert.deepEqual(
      Object.fromEntries(
        Object.keys(DEFAULT_LINE_PARAMETERS).map((field) => [
          field,
          state.lines[0][field],
        ]),
      ),
      DEFAULT_LINE_PARAMETERS,
    );
    assert.deepEqual(
      { open: state.lines[0].open },
      { open: true },
    );
    assert.deepEqual(state.lines.slice(1).map((line) => line.open), [false, false]);
  });

test("computes hourly and annual capacity from the editable inputs", () => {
  const capacity = calculateAnnualCapacity({
    secondsPerUnit: 420,
    hoursShift: 7.5,
    shifts: 2,
    weekWorkingDays: 5,
    monthsWorkingWeeks: 4,
    yearWorkingMonths: 12,
  });

  assert.ok(
    Math.abs(capacity - (3600 / 420) * 7.5 * 2 * 5 * 4 * 12) < 0.0001,
  );
});

test("uses the first positive machine acquisition cost and cycle-time fallback", () => {
  assert.equal(getMachinePurchaseCost({ acquisitionByYear: [0, 250, 500] }), 250);
  assert.equal(getMachinePurchaseCost({ acquisitionByYear: [], unitPrice: 300 }), 300);
  assert.equal(getMachineSecondsPerUnit({ processSeconds: 30, cycleTime: 20 }), 20);
  assert.equal(getMachineSecondsPerUnit({ processSeconds: 30, cycleTime: null }), 30);
});

test("validates the supported precision for editable fractional fields", () => {
  const line = {
    ...DEFAULT_LINE_PARAMETERS,
    id: 1,
    open: true,
  };
  assert.throws(
    () => validateProductionLineUpdate(line, "qualityYield", 0.805),
    /increments of 0.01/,
  );
  assert.throws(
    () => validateProductionLineUpdate(line, "hoursShift", 7.3),
    /increments of 0.25/,
  );
});

test("calculates monthly production payroll, services, and machine maintenance", () => {
  assert.equal(
    calculateMonthlyProductionOperatingCost({
      productionPayroll: 1200,
      monthlyServices: 300,
      machinePurchaseCost: 10_000,
      line: DEFAULT_LINE_PARAMETERS,
    }),
    1500 + 10_000 * MONTHLY_MACHINE_MAINTENANCE_RATE,
  );
  assert.equal(
    calculateMonthlyProductionOperatingCost({
      productionPayroll: 1200,
      monthlyServices: 300,
      machinePurchaseCost: 10_000,
      activeLineCount: 2,
      line: DEFAULT_LINE_PARAMETERS,
    }),
    750 + 10_000 * MONTHLY_MACHINE_MAINTENANCE_RATE,
  );
});

test("rejects shift schedules beyond 24 hours and derived values", () => {
  const line = {
    ...DEFAULT_LINE_PARAMETERS,
    id: 1,
    open: true,
  };

  assert.throws(() => validateProductionLineUpdate(line, "shifts", 4), /24 hours/);
  assert.throws(() => validateProductionLineUpdate(line, "hoursShift", 13), /24 hours/);
  assert.throws(
    () => validateProductionLineUpdate(line, "unitsPerHour", 10),
    /cannot be changed/,
  );
});
