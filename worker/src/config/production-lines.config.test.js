import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateAnnualCapacity,
  createProductionTeamState,
  validateProductionLineUpdate,
} from "./production-lines.config.js";
import { DEFAULT_LINE_SCHEDULE } from "../../../src/utils/constants/game.js";

test("starts with the project's lines open and one more to buy", () => {
  const state = createProductionTeamState(1000, {
    lineCount: 2,
    schedule: { hoursShift: 8, shifts: 2, weekWorkingDays: 5, monthsWorkingWeeks: 4, yearWorkingMonths: 12 },
    secondsPerUnit: 900,
  });
  assert.equal(state.balance, 1000);
  assert.deepEqual(state.lines.map((line) => line.open), [true, true, false]);
  assert.equal(state.lines[2].hoursShift, 8);
  assert.equal(state.lines[0].secondsPerUnit, 900);
});

test("a project with 3 lines can buy a 4th; blank schedule fields use defaults", () => {
  const state = createProductionTeamState(0, { lineCount: 3, schedule: { hoursShift: NaN } });
  assert.deepEqual(state.lines.map((line) => line.open), [true, true, true, false]);
  assert.equal(state.lines[0].hoursShift, DEFAULT_LINE_SCHEDULE.hoursShift);
});

test("computes annual capacity of one line (Capacidad formula)", () => {
  const capacity = calculateAnnualCapacity({ secondsPerUnit: 900, ...DEFAULT_LINE_SCHEDULE });
  assert.equal(capacity, 14_400);
});

test("only the schedule can be edited, with its precision and 24 h limit", () => {
  const line = { ...DEFAULT_LINE_SCHEDULE, secondsPerUnit: 900, id: 1, open: true };
  assert.throws(() => validateProductionLineUpdate(line, "qualityYield", 0.9), /cannot be changed/);
  assert.throws(() => validateProductionLineUpdate(line, "secondsPerUnit", 1), /cannot be changed/);
  assert.throws(() => validateProductionLineUpdate(line, "hoursShift", 7.3), /increments of 0.25/);
  assert.throws(() => validateProductionLineUpdate(line, "shifts", 4), /24 hours/);
  assert.throws(() => validateProductionLineUpdate(line, "hoursShift", 13), /24 hours/);
  assert.equal(validateProductionLineUpdate(line, "shifts", 3).shifts, 3);
});
