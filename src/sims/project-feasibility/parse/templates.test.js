import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import * as XLSX from "xlsx";
import { parseNovusProject } from "./parseNovusProject.js";
import { isStandardProject } from "../standard/isStandardProject.js";

const F1_INPUTNOVUS = "public/official-input-template_EN.xlsx";
const F1_STANDARD = "src/test-fixtures/F1_Standard_1.0.xlsx";

const standardWorkbook = () => XLSX.read(readFileSync(F1_STANDARD), { type: "buffer" });

/** Write a value in the cell of `column` on the row whose column A is `key`. */
function setByKey(workbook, sheetName, key, column, value) {
  const sheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 });
  const index = rows.findIndex((row) => row?.[0] === key);
  if (index < 0) throw new Error(`${key} not found on ${sheetName}`);
  sheet[`${column}${index + 1}`] = { t: typeof value === "number" ? "n" : "s", v: value };
}

function setCell(workbook, sheetName, address, value) {
  workbook.Sheets[sheetName][address] = { t: "s", v: value };
}

describe("templates and strategies are picked from the file", () => {
  it("reads a Standard Manufacturing file with the full model", () => {
    const parsed = parseNovusProject(readFileSync(F1_STANDARD));
    expect(parsed.template.id).toBe("standard-manufacturing");
    expect(parsed.strategy.id).toBe("cbm");
    expect(parsed.validation.valid).toBe(true);
  });

  it("reads an InputNovus file with the full model", () => {
    const parsed = parseNovusProject(readFileSync(F1_INPUTNOVUS), { yearZero: 2026, projectionYears: 10 });
    expect(parsed.template.id).toBe("inputnovus");
    expect(parsed.strategy.id).toBe("cbm");
  });

  it("reads a multi-product Standard file with the Standard view instead of blocking it", () => {
    const workbook = standardWorkbook();
    // Row 7 is the blank line after the only product in "Products and services".
    setCell(workbook, "Demand", "A7", "product_second");
    setCell(workbook, "Demand", "B7", "Second product");
    const parsed = parseNovusProject(workbook, { fileName: "two-products.xlsx" });

    expect(parsed.strategy.id).toBe("standard-document");
    expect(parsed.validation.errors).toEqual([]);
    expect(parsed.project.products_and_services.map((p) => p.name)).toEqual(["F1 Pandemia Furiosa", "Second product"]);
    expect(parsed.validation.warnings.some((w) => w.startsWith('Read as "Standard view') && w.includes("2 products"))).toBe(true);
    expect(isStandardProject({ cbm: parsed.project })).toBe(true);
    expect(parsed.project.timeline.years[0]).toBe(2026);
  });

  it("does not read another business family as Manufacturing", () => {
    const workbook = standardWorkbook();
    setByKey(workbook, "General", "business_family", "C", "Services");
    const parsed = parseNovusProject(workbook);
    expect(parsed.project).toBeNull();
    expect(parsed.validation.errors[0]).toContain('business family "services" has no reader yet');
  });

  it("uses the file name prefix when the business family is blank", () => {
    const workbook = standardWorkbook();
    setByKey(workbook, "General", "business_family", "C", "");
    const parsed = parseNovusProject(workbook, { fileName: "STD-MFG_plant.xlsx" });
    expect(parsed.template.id).toBe("standard-manufacturing");
    expect(parsed.validation.warnings[0]).toContain('"Business family" is empty');
  });
});
