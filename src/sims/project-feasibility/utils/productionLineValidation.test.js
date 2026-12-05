import { describe, expect, it } from "vitest";
import {
  getProductionFieldLimits,
  validateProductionLineField,
} from "./productionLineValidation";

const line = {
  qualityYield: 0.8,
  secondsPerUnit: 420,
  hoursShift: 7.5,
  shifts: 2,
  weekWorkingDays: 5,
  monthsWorkingWeeks: 4,
  yearWorkingMonths: 12,
};

describe("production line field validation", () => {
  it("limits three daily shifts to eight hours each and explains the range", () => {
    const threeShifts = { ...line, shifts: 3 };
    expect(getProductionFieldLimits("hoursShift", threeShifts).max).toBe(8);
    expect(
      validateProductionLineField("hoursShift", "8.25", threeShifts).error,
    ).toContain("0.25–8 horas");
    expect(
      validateProductionLineField("hoursShift", "8", threeShifts).error,
    ).toBe("");
  });

  it("rejects fractional shifts and values outside the configured ranges", () => {
    expect(validateProductionLineField("shifts", "2.5", line).error).toContain(
      "incrementos de 1",
    );
    expect(
      validateProductionLineField("weekWorkingDays", "8", line).error,
    ).toContain("1–7 días");
  });
});
