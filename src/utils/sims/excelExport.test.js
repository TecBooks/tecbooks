import { describe, it, expect } from "vitest";
import { parseCellValue, buildWorkbook } from "./excelExport.js";

describe("parseCellValue", () => {
  it("reads currency and grouped numbers as numbers", () => {
    expect(parseCellValue("MX$1,234.50")).toBe(1234.5);
    expect(parseCellValue("$2,000")).toBe(2000);
  });

  it("keeps the sign of negatives written with parentheses or a minus", () => {
    expect(parseCellValue("(MX$1,200.00)")).toBe(-1200);
    expect(parseCellValue("-MX$3")).toBe(-3);
  });

  it("maps percentages to fractions with a percent format", () => {
    expect(parseCellValue("12.50%")).toEqual({ value: 0.125, numFmt: "0.00%" });
  });

  it("keeps text such as N/A or a dash as text", () => {
    expect(parseCellValue("N/A")).toBe("N/A");
    expect(parseCellValue("—")).toBe("—");
    expect(parseCellValue("")).toBe("");
  });
});

describe("buildWorkbook", () => {
  it("creates one sheet per entry, with unique names of at most 31 characters", async () => {
    const long = "A very long table title that goes past the Excel limit";
    const workbook = await buildWorkbook([
      { name: long, rows: [["Concept", "Value"], ["NPV", 1]] },
      { name: long, rows: [["Concept", "Value"], ["IRR", 0.2]] },
      { name: "Inputs/Outputs", rows: [["a"]] },
    ]);
    const names = workbook.worksheets.map((ws) => ws.name);
    expect(names).toHaveLength(3);
    names.forEach((name) => expect(name.length).toBeLessThanOrEqual(31));
    expect(new Set(names.map((n) => n.toLowerCase())).size).toBe(3);
    expect(names[2]).not.toMatch(/[\\/?*[\]:]/);
  });

  it("writes numeric cells as numbers and percentages with their format", async () => {
    const workbook = await buildWorkbook([
      { name: "Data", rows: [["Label", "Value"], ["Share", { value: 0.5, numFmt: "0.00%" }]] },
    ]);
    const sheet = workbook.getWorksheet("Data");
    expect(sheet.getCell("B2").value).toBe(0.5);
    expect(sheet.getCell("B2").numFmt).toBe("0.00%");
  });
});
