import { describe, it, expect } from "vitest";
import {
  directStaff,
  hireLineCrew,
  lineCrew,
  lineOpeningCost,
  lineQualityYield,
  minimumStaff,
  requiredStaff,
  staffCoverage,
} from "./productionLines.js";

// F1-like payroll: 22 operators + 2 supervisors over 2 lines.
const operator = { name: "DL Operator", cantidad: 22, percepcion: 12000 };
const supervisor = { name: "DL Supervisor", cantidad: 2, percepcion: 15000 };
const engineer = { name: "ME Process Engineer", cantidad: 1, percepcion: 30000 };
const payroll = [operator, supervisor, engineer];

describe("production lines", () => {
  it("a line's crew is the project's direct labor divided by its lines", () => {
    const crew = lineCrew(payroll, 2);
    expect(crew.map(({ name, perLine, hire }) => [name, perLine, hire])).toEqual([
      ["DL Operator", 11, 11],
      ["DL Supervisor", 1, 1],
    ]);
    expect(requiredStaff(crew, 2)).toBe(24);
    expect(minimumStaff(crew, 3)).toBe(18);
    expect(staffCoverage(payroll, crew, 2)).toBe(1);
    expect(staffCoverage(payroll, crew, 3)).toBeCloseTo(24 / 36);
  });

  it("quality: -50% of the shortfall, -1.5 points per hour over 8", () => {
    expect(lineQualityYield(0.92, 1, 7.5)).toBe(0.92);
    expect(lineQualityYield(0.92, 0.5, 8)).toBeCloseTo(0.92 * 0.75);
    expect(lineQualityYield(0.92, 1, 10)).toBeCloseTo(0.89);
    expect(lineQualityYield(0.1, 0, 24)).toBe(0.05);
  });

  it("opening costs one month of the crew + 400,000 and hires the crew", () => {
    const crew = lineCrew(payroll, 2);
    const plain = [{ ...operator, cantidad: 22 }, { ...supervisor, cantidad: 2 }];
    expect(lineOpeningCost(crew, plain)).toBe(11 * 12000 + 15000 + 400_000);
    const hired = hireLineCrew(payroll, crew, () => "new");
    expect(directStaff(hired)).toBe(36);
    expect(hired.find((employee) => employee.name === "ME Process Engineer").cantidad).toBe(1);
  });
});
