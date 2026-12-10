import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import * as XLSX from "xlsx";
import { parseNovusProject } from "./parseNovusProject.js";
import { computeCashBalanceByYear } from "../costTable/cashFlowCalculations.js";
import { computeIRR } from "@/utils/dashboard/financialEvaluation";

const SPANISH = "public/official-input-template.xlsx";
const ENGLISH = "src/test-fixtures/official-input-template_EN.xlsx";

const load = (file) => readFileSync(file);
const workbook = (file) => XLSX.read(load(file), { type: "buffer", cellStyles: true });
const toBuffer = (wb) => XLSX.write(wb, { type: "array", bookType: "xlsx" });
const cellAt = (ws, r, c) => ws[XLSX.utils.encode_cell({ r, c })];

const irrOf = (project) =>
  computeIRR(Object.values(computeCashBalanceByYear(project).endingBalanceByYear));

describe("Spanish template is unchanged", () => {
  let parsed;
  beforeAll(() => {
    parsed = parseNovusProject(load(SPANISH));
  });

  it("parses valid with no coherence issues, years 2025-2035", () => {
    expect(parsed.validation.valid).toBe(true);
    expect(parsed.validation.coherence).toEqual([]);
    expect(parsed.project.timeline.years[0]).toBe(2025);
    expect(parsed.project.timeline.years.at(-1)).toBe(2035);
  });

  it("keeps the reference IRR (119.8%)", () => {
    expect(irrOf(parsed.project)).toBeCloseTo(1.1983544, 5);
  });
});

describe("English template", () => {
  let parsed;
  beforeAll(() => {
    parsed = parseNovusProject(load(ENGLISH));
  });

  it("detects year zero 2026 from its sheets and parses valid", () => {
    expect(parsed.yearZero.selected).toBe(2026);
    expect(parsed.validation.errors).toEqual([]);
    expect(parsed.project.timeline.years[0]).toBe(2026);
  });

  it("reads the BOM sale price, product name and material cost by label", () => {
    expect(parsed.project.bom.productName).toBe("F1 Pandemia Furiosa");
    expect(parsed.project.bom.salePrice).toBe(9085.2);
    expect(parsed.project.derivedBase.bomMaterialCost).toBe(7571);
  });

  it("reads the yearly COs list by year, with year zero = the selected year", () => {
    expect(parsed.project.demand.yearZeroYear).toBe(2026);
    expect(parsed.project.demand.yearZeroTotal).toBe(16000);
    expect(parsed.project.demand.yearlyTotals[0]).toEqual({ year: 2026, total: 16000 });
  });

  it("classifies employees with the English labels (DL/IL/ME, operations/administration)", () => {
    const counts = {};
    parsed.project.derivedBase.employees.forEach((e) => {
      counts[e.category] = (counts[e.category] ?? 0) + 1;
    });
    expect(counts).toEqual({ direct: 2, indirect: 6, engineering: 5, administrative: 12 });
  });

  it("skips the salaries row in Services (English 'Wages and Salaries')", () => {
    expect(parsed.project.services.some((s) => /wages and salaries/i.test(s.subcategory))).toBe(false);
  });

  it("accepts the English investment categories and their depreciation rates", () => {
    expect(Object.keys(parsed.project.assets.byCategory)).toEqual(
      expect.arrayContaining(["TRANSPORTATION EQUIPMENT.", "BUILDINGS.", "COMPUTER EQUIPMENT."]),
    );
    expect(parsed.validation.errors.join(" ")).not.toMatch(/has no depreciation rate/);
  });

  it("finds the English machine table (Line / Machine) and its columns", () => {
    expect(parsed.project.capacity.machines.length).toBeGreaterThan(0);
    expect(parsed.project.capacity.machines[0].operators).toBe(1);
    expect(parsed.project.capacity.line.qualityYield[0]).toBe(0.8);
  });
});

describe("dynamic reads (same numbers wherever the columns are)", () => {
  it("reads the yearly COs list from other columns when its headers move", () => {
    const original = parseNovusProject(load(SPANISH)).project.demand.yearlyTotals;

    const wb = workbook(SPANISH);
    const ws = wb.Sheets.COs;
    // Move "Año Cero | Total" from H/I (cols 7-8) to K/L (cols 10-11).
    for (let r = 0; r <= 12; r += 1) {
      const year = cellAt(ws, r, 7);
      const total = cellAt(ws, r, 8);
      delete ws[XLSX.utils.encode_cell({ r, c: 7 })];
      delete ws[XLSX.utils.encode_cell({ r, c: 8 })];
      if (year) ws[XLSX.utils.encode_cell({ r, c: 10 })] = year;
      if (total) ws[XLSX.utils.encode_cell({ r, c: 11 })] = total;
    }
    ws["K1"] = { t: "s", v: "Year Zero" };
    ws["L1"] = { t: "s", v: "Total" };

    const moved = parseNovusProject(toBuffer(wb)).project.demand.yearlyTotals;
    expect(moved).toEqual(original);
  });

  it("reads a BOM with more parts than the template (no fixed list length)", () => {
    const wb = workbook(SPANISH);
    const ws = wb.Sheets.BOM;
    const base = parseNovusProject(load(SPANISH)).project.bom.parts.length;
    // First empty row under the list, then 5 new parts.
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true });
    let firstEmpty = 2;
    while (rows[firstEmpty] && (rows[firstEmpty][0] || rows[firstEmpty][1])) firstEmpty += 1;
    const extra = Array.from({ length: 5 }, (_, i) => [`Z${i}`, `Extra part ${i}`, 1, 10]);
    XLSX.utils.sheet_add_aoa(ws, extra, { origin: { r: firstEmpty, c: 0 } });

    const parts = parseNovusProject(toBuffer(wb)).project.bom.parts;
    expect(parts.length).toBe(base + 5);
    expect(parts.at(-1).description).toBe("Extra part 4");
  });

  it("captures a new Investment category and its Premisas depreciation rate", () => {
    const wb = workbook(SPANISH);
    const premisas = wb.Sheets.Premisas;
    const inversion = wb.Sheets.Inversion;
    const years = Array.from({ length: 11 }, (_, i) => 2025 + i);

    // Depreciation row (Premisas), under the existing year columns B..L.
    XLSX.utils.sheet_add_aoa(
      premisas,
      [["Porcentaje depreciacion Laboratorio", ...years.map(() => 0.12)]],
      { origin: { r: 36, c: 0 } },
    );
    // New category block (Inversion): header row with years, then one asset.
    XLSX.utils.sheet_add_aoa(
      inversion,
      [
        ["LABORATORIO.", ...years],
        ["Lab-1", ...years.map(() => 50000)],
      ],
      { origin: { r: 40, c: 0 } },
    );

    const parsed = parseNovusProject(toBuffer(wb));
    expect(parsed.project.assets.byCategory["LABORATORIO."]).toHaveLength(1);
    expect(parsed.project.premises.depreciationByCategory.laboratorio).toBeDefined();
    expect(parsed.validation.errors.join(" ")).not.toMatch(/LABORATORIO/);
  });
});
