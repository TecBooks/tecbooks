import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import * as XLSX from "xlsx";
import { parseNovusProject } from "../parseNovusProject.js";
import { readStandardWorkbook } from "./readStandardWorkbook.js";
import { standardToCbm } from "./standardToCbm.js";
import { COHERENCE_NOT_FOR_STANDARD, toStandardTerms } from "./standardTerms.js";
import { computeCashBalanceByYear } from "../../costTable/cashFlowCalculations.js";
import { computeIRR } from "@/utils/dashboard/financialEvaluation";
import { sumSalariesByCategory } from "@/utils/dashboard/costCalculations";
import { cbmToCostTableInputs } from "../../costTable/cbmToCostTableInputs.js";

// The same project (F1) in both templates. The Standard file was filled from
// the InputNovus one; reading both must give the same CBM result.
const F1_INPUTNOVUS = "public/official-input-template_EN.xlsx";
const F1_STANDARD = "src/test-fixtures/F1_Standard_1.0.xlsx";

const cashByYear = (project) => computeCashBalanceByYear(project).endingBalanceByYear;
const irrOf = (project) => computeIRR(Object.values(cashByYear(project)));

describe("same project in InputNovus and Standard 1.0", () => {
  let novus;
  let standard;
  beforeAll(() => {
    novus = parseNovusProject(readFileSync(F1_INPUTNOVUS), { yearZero: 2026, projectionYears: 10 });
    standard = parseNovusProject(readFileSync(F1_STANDARD));
  });

  it("both are valid, on the same horizon", () => {
    expect(novus.validation.errors).toEqual([]);
    expect(standard.validation.errors).toEqual([]);
    expect(standard.project.timeline.years).toEqual(novus.project.timeline.years);
    expect(standard.yearZero.selected).toBe(2026);
    expect(standard.project.metadata.source).toBe("standard-excel");
  });

  it("gives the same cash flow every year and the same IRR", () => {
    const a = cashByYear(novus.project);
    const b = cashByYear(standard.project);
    expect(Object.keys(b)).toEqual(Object.keys(a));
    for (const year of Object.keys(a)) {
      expect(b[year]).toBeCloseTo(a[year], 2);
    }
    expect(irrOf(novus.project)).toBeCloseTo(0.2481, 4);
    expect(irrOf(standard.project)).toBeCloseTo(irrOf(novus.project), 10);
  });

  it("reads the same product, parts, employees and services", () => {
    expect(standard.project.bom.salePrice).toBe(novus.project.bom.salePrice);
    expect(standard.project.derivedBase.bomMaterialCost).toBe(novus.project.derivedBase.bomMaterialCost);
    expect(standard.project.derivedBase.annualCapacity).toBe(novus.project.derivedBase.annualCapacity);
    expect(standard.project.derivedBase.operatorCount).toBe(novus.project.derivedBase.operatorCount);
    const people = (project) => project.employees.reduce((sum, e) => sum + e.cantidad, 0);
    expect(people(standard.project)).toBe(people(novus.project));
    const monthly = (project) => project.services.reduce((sum, s) => sum + s.monthlyAmount, 0);
    expect(monthly(standard.project)).toBe(monthly(novus.project));
  });

  it("puts Standard positions in the same Inflows salary buckets", () => {
    const buckets = (project) => sumSalariesByCategory(cbmToCostTableInputs(project).employees);
    const a = buckets(novus.project);
    const b = buckets(standard.project);
    expect(a.MOD).toBeGreaterThan(0);
    for (const key of Object.keys(a)) expect(b[key]).toBeCloseTo(a[key], 2);
  });
});

describe("Standard reader follows the categories written in the file", () => {
  const captured = () => readStandardWorkbook(XLSX.read(readFileSync(F1_STANDARD), { type: "buffer" }));
  const addRow = (tables, tableKey, row) => {
    tables[tableKey].rows.push({ sheet: tableKey.split(" / ")[0], sheetRow: 999, formulas: {}, ...row });
  };

  it("reads a row added under an existing capex category", () => {
    const workbook = captured();
    addRow(workbook.tables, "Investment / Capital expenditure plan", {
      key: "capex_new_warehouse",
      // The capex table's category column is "Asset class" in Standard 1.0.
      cells: { Item: "New warehouse", "Asset class": "Buildings and construction", Unit: "pesos", 2026: 1000000 },
    });
    const { project } = standardToCbm(workbook);
    expect(project.assets.byCategory["Buildings and construction"]).toHaveLength(2);
    expect(project.assets.buildings.map((asset) => asset.name)).toContain("New warehouse");
  });

  it("reports a capex row with values but no category", () => {
    const workbook = captured();
    addRow(workbook.tables, "Investment / Capital expenditure plan", {
      key: "capex_mystery",
      cells: { Item: "Mystery asset", Unit: "pesos", 2026: 5000 },
    });
    const { report } = standardToCbm(workbook);
    expect(report.warnings.some((w) => w.includes("Investment row 999 (capex_mystery): no category"))).toBe(true);
  });

  it("reads an added monthly expense and reports one in another unit", () => {
    const workbook = captured();
    const before = standardToCbm(captured()).project.services.length;
    addRow(workbook.tables, "Expenses / Operating expenses by year", {
      key: "cloud_hosting",
      cells: { Item: "Cloud hosting", Category: "Administrative expenses", Unit: "pesos per month", 2026: 7000 },
    });
    addRow(workbook.tables, "Expenses / Operating expenses by year", {
      key: "packaging_per_unit",
      cells: { Item: "Packaging", Category: "Manufacturing overhead (variable)", Unit: "pesos per unit sold per year", 2026: 12 },
    });
    const { project, report } = standardToCbm(workbook);
    expect(project.services).toHaveLength(before + 1);
    expect(project.services.at(-1)).toMatchObject({ description: "Cloud hosting", monthlyAmount: 7000 });
    expect(report.warnings.some((w) => w.includes("packaging_per_unit") && w.includes("not a monthly amount"))).toBe(true);
  });
});

describe("same validations as InputNovus, in Standard terms", () => {
  const captured = () => readStandardWorkbook(XLSX.read(readFileSync(F1_STANDARD), { type: "buffer" }));
  const dropYear = (tableObject, year) => {
    tableObject.columns = tableObject.columns.filter((column) => String(column) !== String(year));
    for (const row of tableObject.rows) delete row.cells?.[String(year)];
  };

  it("blocks a yearly table that skips a horizon year", () => {
    const workbook = captured();
    dropYear(workbook.tables["Demand / Sales volume by year"], 2028);
    const { report } = standardToCbm(workbook);
    expect(report.errors.some((e) => e.startsWith("Demand › Sales volume by year") && e.includes("2028"))).toBe(true);
  });

  it("blocks a yearly table with data but no year columns", () => {
    const workbook = captured();
    const capex = workbook.tables["Investment / Capital expenditure plan"];
    for (const year of capex.columns.filter((column) => /^\d{4}$/.test(String(column)))) dropYear(capex, year);
    capex.rows[0].cells.Amount = 1;
    const { report } = standardToCbm(workbook);
    expect(report.errors.some((e) => e.startsWith("Investment › Capital expenditure plan: no year columns"))).toBe(true);
  });

  it("words shared-check messages with Standard sheets and columns", () => {
    expect(toStandardTerms("The product (BOM) must have a name")).toBe('Demand › "Products and services" must name the product');
    expect(toStandardTerms("aguinaldo of Operator is not a number")).toBe("Christmas bonus (days / 12) of Operator is not a number");
    expect(toStandardTerms("Capacity must have at least one machine")).toContain("Processes and productive resources");
  });

  it("does not flag capex bought in later years as a value change", () => {
    const parsed = parseNovusProject(readFileSync(F1_STANDARD));
    expect(parsed.validation.warnings.join("\n")).not.toMatch(/Premisas|COs|Capacidad|Empleados_2/);
    expect(COHERENCE_NOT_FOR_STANDARD.has("asset-value-changes")).toBe(true);
  });
});

describe("upload page horizon picker on a Standard file", () => {
  it("suggests the file's own year, and honors a different pick with a warning", () => {
    const suggested = parseNovusProject(readFileSync(F1_STANDARD));
    expect(suggested.yearZero.candidates).toEqual([{ sheet: "General", firstYear: 2026 }]);

    const picked = parseNovusProject(readFileSync(F1_STANDARD), { projectionYears: 5 });
    expect(picked.project.timeline.years).toEqual([2026, 2027, 2028, 2029, 2030, 2031]);
    expect(picked.yearZero.projectionYears).toBe(5);
    expect(picked.validation.warnings.some((w) => w.includes("reading it as 2026 + 5 years"))).toBe(true);
  });
});

describe("blank Standard template", () => {
  it("is read and blocked with clear errors, not a crash", () => {
    const blank = XLSX.utils.book_new();
    for (const name of ["General", "PREMISES", "Dictionary"]) {
      XLSX.utils.book_append_sheet(blank, XLSX.utils.aoa_to_sheet([[name]]), name);
    }
    const parsed = parseNovusProject(XLSX.write(blank, { type: "array", bookType: "xlsx" }));
    expect(parsed.validation.valid).toBe(false);
    expect(parsed.validation.errors).toContain('General: "First projection year" is missing or not a year');
  });
});
