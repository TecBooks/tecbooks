import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { parseNovusProject } from "../parse/parseNovusProject.js";
import { applyTeamDecisions, yearNetCashFlow } from "./teamDecisions.js";
import { isLineCrewPosition, projectLineCount, projectLineSchedule } from "./productionLines.js";

let base;

beforeAll(() => {
  const { project } = parseNovusProject(readFileSync("public/official-input-template.xlsx"));
  // Room models carry required_materials.id on each BOM part.
  project.bom.parts = project.bom.parts.map((part, index) => ({ ...part, requiredMaterialId: index + 1 }));
  base = project;
});

describe("applyTeamDecisions", () => {
  it("without decisions keeps the project's own cash flow", () => {
    const model = applyTeamDecisions(structuredClone(base));
    const flow = yearNetCashFlow(model, 1);
    expect(flow.year).toBe(base.timeline.years[1]);
    expect(Number.isFinite(flow.netFlow)).toBe(true);
  });

  it("dearer suppliers lower the year's net cash flow", () => {
    const before = yearNetCashFlow(applyTeamDecisions(structuredClone(base)), 1).netFlow;
    const partCosts = Object.fromEntries(
      base.bom.parts.map((part) => [part.requiredMaterialId, part.cost * 2]),
    );
    const after = yearNetCashFlow(applyTeamDecisions(structuredClone(base), { partCosts }), 1).netFlow;
    expect(after).toBeLessThan(before);
  });

  it("a bigger payroll lowers the year's net cash flow", () => {
    const before = yearNetCashFlow(applyTeamDecisions(structuredClone(base)), 1).netFlow;
    const employees = base.employees.map((employee) => ({ ...employee, cantidad: employee.cantidad + 5 }));
    const after = yearNetCashFlow(applyTeamDecisions(structuredClone(base), { employees }), 1).netFlow;
    expect(after).toBeLessThan(before);
  });

  it("converts the room's MXN amounts with the rate and leaves the input untouched", () => {
    const input = structuredClone(base);
    const snapshot = JSON.stringify(input.employees);
    const employees = [{ ...base.employees[0], percepcion: 1000 }];
    const model = applyTeamDecisions(input, { employees, partCosts: { 1: 10 } }, 0.05);
    expect(model.employees[0].percepcion).toBeCloseTo(50);
    expect(model.bom.parts[0].cost).toBeCloseTo(0.5);
    expect(JSON.stringify(input.employees)).toBe(snapshot);
  });

  it("returns null for a year outside the horizon", () => {
    expect(yearNetCashFlow(applyTeamDecisions(structuredClone(base)), 99)).toBeNull();
  });
});

describe("applyTeamDecisions with production lines", () => {
  const projectLines = (cbm, overrides = {}) => {
    const count = projectLineCount(cbm);
    const schedule = projectLineSchedule(cbm);
    return Array.from({ length: count + 1 }, (_, index) => ({
      id: index + 1,
      open: index < count,
      secondsPerUnit: cbm.capacity.line.secondsPerUnit[0],
      ...schedule,
      ...overrides,
    }));
  };
  const flows = (model) => model.timeline.years.map((_, index) => yearNetCashFlow(model, index)?.netFlow);

  it("the project's own lines, schedule and payroll give exactly the calculator numbers", () => {
    const calculator = applyTeamDecisions(structuredClone(base));
    const game = applyTeamDecisions(structuredClone(base), {
      employees: base.employees,
      lines: projectLines(base),
    });
    expect(flows(game)).toEqual(flows(calculator));
    expect(game.capacity.line.qualityYield).toEqual(calculator.capacity.line.qualityYield);
  });

  it("firing direct labor lowers quality and the year's net cash flow", () => {
    const lines = projectLines(base);
    const before = applyTeamDecisions(structuredClone(base), { lines });
    const employees = base.employees.map((employee) =>
      isLineCrewPosition(employee) ? { ...employee, cantidad: Math.ceil(employee.cantidad / 2) } : employee,
    );
    const after = applyTeamDecisions(structuredClone(base), { employees, lines });
    expect(after.capacity.line.qualityYield[1]).toBeLessThan(before.capacity.line.qualityYield[1]);
    expect(yearNetCashFlow(after, 1).netFlow).toBeLessThan(yearNetCashFlow(before, 1).netFlow);
  });

  it("long shifts lower quality", () => {
    const before = applyTeamDecisions(structuredClone(base), { lines: projectLines(base) });
    const after = applyTeamDecisions(structuredClone(base), { lines: projectLines(base, { hoursShift: 10 }) });
    expect(after.capacity.line.qualityYield[1]).toBeCloseTo(before.capacity.line.qualityYield[1] - 0.03);
  });

  it("units sold are capped at capacity x quality", () => {
    const year = base.timeline.years[2];
    const full = applyTeamDecisions(structuredClone(base), { lines: projectLines(base) });
    const demand = full.demand.yearlyTotals.find((row) => row.year === year).total;
    const lines = projectLines(base, { yearWorkingMonths: 1 });
    const model = applyTeamDecisions(structuredClone(base), { lines });
    const sold = model.demand.yearlyTotals.find((row) => row.year === year).total;
    const sellable = model.derivedBase.annualCapacityByYear[2] * model.capacity.line.qualityYield[2];
    expect(sold).toBeLessThan(demand);
    expect(sold).toBeLessThanOrEqual(Math.max(sellable, (demand * sellable) / (full.derivedBase.annualCapacityByYear[2] * full.capacity.line.qualityYield[2])));
    expect(yearNetCashFlow(model, 2).netFlow).toBeLessThan(yearNetCashFlow(full, 2).netFlow);
  });
});
