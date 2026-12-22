import fs from "fs";
import * as XLSX from "xlsx";
import { describe, it, expect } from "vitest";
import { parseNovusProject } from "../parse/parseNovusProject.js";
import {
  YearSeries,
  Project,
  AssetClass,
  assetClassOf,
  BusinessFamily,
  FeasibilityModel,
  ManufacturingModel,
  Amortization,
  Evaluation,
  NovusReader,
  readers,
  parseProjectFile,
  feasibilityModelFor,
} from "./index.js";
import { decideProject, computeTrema } from "@/utils/dashboard/financialEvaluation.js";

const CASES = ["case1_base_en", "case2_projection_en", "case3_es_edge"];

function fixtureBytes(name) {
  return fs.readFileSync(new URL(`../../../test-fixtures/cbm-golden/${name}.xlsx`, import.meta.url));
}

const parsed = Object.fromEntries(
  CASES.map((name) => [name, parseNovusProject(fixtureBytes(name), { fileName: `${name}.xlsx` })]),
);

describe("YearSeries", () => {
  const years = [2026, 2027, 2028];

  it("reads a year-zero-indexed array by year, with an explicit fallback", () => {
    const series = YearSeries.fromIndexed([10, undefined], years, 2026, 0);
    expect(series.toMap()).toEqual({ 2026: 10, 2027: 0, 2028: 0 });
    expect(YearSeries.fromIndexed([10], years).at(2027)).toBeUndefined();
    // A year before the series start reads index -1 → fallback.
    expect(YearSeries.fromIndexed([1, 2, 3], years, 2027, 0).toArray()).toEqual([0, 1, 2]);
  });

  it("reads a {year: value} map and keeps year order", () => {
    const series = YearSeries.fromMap({ 2028: 3, 2026: 1 }, years, 0);
    expect(series.toArray()).toEqual([1, 0, 3]);
    expect(series.years).toEqual(years);
    expect(series.at(1999)).toBeUndefined();
    expect(series.atIndex(2)).toBe(3);
  });

  it("maps, zips and sums without mutating", () => {
    const a = YearSeries.of(years, (_, index) => index + 1);
    const b = YearSeries.constant(years, 10);
    const doubled = a.map((value) => value * 2);
    expect(doubled.toArray()).toEqual([2, 4, 6]);
    expect(a.toArray()).toEqual([1, 2, 3]);
    expect(a.zip(b, (x, y) => x + y).toArray()).toEqual([11, 12, 13]);
    expect(new YearSeries(years, [1, undefined, NaN]).sum()).toBe(1);
  });
});

describe.each(CASES)("Project · %s", (name) => {
  const cbm = parsed[name].project;
  const project = Project.fromCbm(cbm);

  it("toCbm(fromCbm(cbm)) gives the same CBM back, as a copy", () => {
    const back = project.toCbm();
    expect(back).toEqual(cbm);
    expect(back).not.toBe(cbm);
  });

  it("is a manufacturing project over the CBM's own years", () => {
    expect(project.general.family).toBe(BusinessFamily.MANUFACTURING);
    expect(project.years).toEqual(cbm.timeline.years);
    expect(project.startYear).toBe(cbm.timeline.years[0]);
    expect(project.positions).toHaveLength(cbm.derivedBase.employees.length);
  });

  it("counts machinery once: Investment's category when it has one, else Capacity's machines", () => {
    const machinery = project.machinery();
    const investmentKey = Object.keys(cbm.assets.byCategory).find((label) => assetClassOf(label) === AssetClass.MACHINERY);
    if (investmentKey) {
      expect(machinery.label).toBe(investmentKey);
      expect(machinery.assets).toBe(cbm.assets.byCategory[investmentKey]);
    } else {
      expect(machinery.label).toBe("Machinery and Equipment");
      expect(machinery.assets).toBe(cbm.capacity.machines);
    }
  });

  it("builds its family's model, memoized per instance", () => {
    const model = feasibilityModelFor(cbm);
    expect(model).toBeInstanceOf(ManufacturingModel);
    expect(model.incomeStatement()).toBe(model.incomeStatement());
    expect(feasibilityModelFor(cbm).incomeStatement()).not.toBe(model.incomeStatement());
  });

  it("Evaluation names the template's TIR / VPN / decision", () => {
    const model = feasibilityModelFor(cbm);
    const evaluation = model.evaluation();
    const trema = Evaluation.trema(0.1, 0.04, 0.05);
    expect(trema).toBe(computeTrema(0.1, 0.04, 0.05));
    expect(evaluation.decision(trema)).toEqual(
      decideProject(evaluation.npvTemplate(trema), evaluation.irrTemplate(), trema),
    );
  });
});

describe("Project edge cases", () => {
  it("machinery is null with neither an Investment category nor Capacity machines", () => {
    expect(Project.fromCbm({ assets: { byCategory: {} }, capacity: { machines: [] } }).machinery()).toBeNull();
  });

  it("classifies asset labels in both languages", () => {
    expect(assetClassOf("TRANSPORTATION EQUIPMENT.")).toBe(AssetClass.TRANSPORT);
    expect(assetClassOf("Equipo de transporte")).toBe(AssetClass.TRANSPORT);
    expect(assetClassOf("EDIFICIOS.")).toBe(AssetClass.BUILDINGS);
    expect(assetClassOf("Equipo de computo")).toBe(AssetClass.COMPUTE);
    expect(assetClassOf("Maquinaria y equipo")).toBe(AssetClass.MACHINERY);
    expect(assetClassOf("Animales")).toBeNull();
  });

  it("toCbm of a missing CBM is that same missing value", () => {
    expect(Project.fromCbm(null).toCbm()).toBeNull();
  });
});

describe("FeasibilityModel", () => {
  it("is abstract", () => {
    expect(() => new FeasibilityModel(Project.fromCbm({}))).toThrow(/abstract/);
  });

  it("refuses a family with no registered model", () => {
    const project = Project.fromCbm({});
    Object.defineProperty(project, "general", { value: { family: "AGRIBUSINESS" } });
    expect(() => FeasibilityModel.forProject(project)).toThrow(/AGRIBUSINESS/);
  });
});

describe("Amortization.fixedRate", () => {
  it("pays the whole principal back within the term", () => {
    const years = [2026, 2027, 2028, 2029];
    const { creditPaymentByYear, pendingPrincipalByYear } = Amortization.fixedRate(1200, 24, 0.12, years);
    expect(creditPaymentByYear).toEqual({ 2026: 600, 2027: 600, 2028: 0, 2029: 0 });
    expect(pendingPrincipalByYear[2027]).toBeCloseTo(0, 9);
  });
});

describe("Workbook readers", () => {
  it("Novus reads the golden workbooks, same result as parseNovusProject", () => {
    const bytes = fixtureBytes("case3_es_edge");
    const workbook = XLSX.read(bytes, { type: "array" });
    expect(new NovusReader().canRead(workbook)).toBe(true);
    expect(readers.readerFor(workbook).id).toBe("novus");
    const viaRegistry = readers.parse(bytes, { fileName: "case3_es_edge.xlsx" });
    expect(viaRegistry.project).toEqual(parsed.case3_es_edge.project);
    expect(viaRegistry.validation).toEqual(parsed.case3_es_edge.validation);
  });

  it("an unknown workbook goes to the fallback, which reports the missing sheets", () => {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["x"]]), "Other");
    expect(new NovusReader().canRead(workbook)).toBe(false);
    const result = readers.parse(workbook, {});
    expect(result.project).toBeNull();
    expect(result.validation.valid).toBe(false);
    expect(result.validation.errors[0]).toMatch(/Missing sheet/);
  });

  it("parseProjectFile applies the file gates before reading", async () => {
    const result = await parseProjectFile({ name: "notes.txt", size: 10, arrayBuffer: async () => new ArrayBuffer(0) });
    expect(result.project).toBeNull();
    expect(result.validation.valid).toBe(false);
  });
});
