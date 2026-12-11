import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { parseNovusProject } from "../parse/parseNovusProject.js";
import { applyTeamDecisions, yearNetCashFlow } from "./teamDecisions.js";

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
