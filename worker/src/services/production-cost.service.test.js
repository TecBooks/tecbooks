import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_LINE_PARAMETERS } from "../config/production-lines.config.js";
import { calculateMonthlyProductionOperatingCost } from "./production-cost.service.js";

test("uses monthly payroll, services, line allocation, and machine maintenance", () => {
  const cost = calculateMonthlyProductionOperatingCost({
    productionPayroll: 1200,
    monthlyServices: 300,
    machinePurchaseCost: 10_000,
    line: DEFAULT_LINE_PARAMETERS,
  });

  assert.equal(cost, 1500 + 10_000 * 0.01);
});

test("scales monthly operation cost with the line schedule", () => {
  const cost = calculateMonthlyProductionOperatingCost({
    productionPayroll: 1200,
    monthlyServices: 300,
    machinePurchaseCost: 10_000,
    line: { ...DEFAULT_LINE_PARAMETERS, shifts: 3 },
  });

  assert.equal(cost, (1500 + 100) * 1.5);
});

test("allocates shared costs across open lines using a baseline schedule", () => {
  const cost = calculateMonthlyProductionOperatingCost({
    productionPayroll: 1200,
    monthlyServices: 300,
    machinePurchaseCost: 10_000,
    activeLineCount: 2,
    line: DEFAULT_LINE_PARAMETERS,
  });

  assert.equal(cost, 750 + 100);
});
