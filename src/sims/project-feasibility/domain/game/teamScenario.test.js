import fs from "fs";
import * as XLSX from "xlsx";
import { describe, it, expect, beforeAll } from "vitest";
import { StandardReader } from "../readers/StandardReader.js";
import { parseNovusProject } from "../../parse/parseNovusProject.js";
import { applyDerivedBase } from "../../model/applyDerivedBase.js";
import { feasibilityModelFor } from "../model.js";
import { editKey } from "../../standard/standardEdits.js";
import { TeamScenario } from "./TeamScenario.js";
import { GameRules } from "./GameRules.js";

const FIXTURES = new URL("../../../../test-fixtures/standard/", import.meta.url);

function standardCbm(name) {
  const workbook = XLSX.read(fs.readFileSync(new URL(`${name}.xlsx`, FIXTURES)), { type: "buffer" });
  return new StandardReader().read(workbook, { fileName: `${name}.xlsx` }).project;
}

/** The yearly table of the sheet whose title matches. */
function yearlyTable(cbm, sheetPattern, titlePattern) {
  for (const [sheet, { tables }] of Object.entries(cbm.standard.sheets)) {
    if (!sheetPattern.test(sheet)) continue;
    for (const [tableIndex, table] of tables.entries()) {
      if (titlePattern.test(table.title) && table.years.length) return { sheet, tableIndex, table };
    }
  }
  throw new Error(`no ${sheetPattern} / ${titlePattern} table`);
}

/** Edits that multiply every number of every row of a yearly table by `factor`. */
function scaleTable({ sheet, tableIndex, table }, factor) {
  const edits = {};
  table.rows.forEach((row, rowIndex) => {
    for (const year of table.years) {
      const value = row.byYear?.[year];
      if (typeof value === "number") edits[editKey(sheet, tableIndex, rowIndex, year)] = value * factor;
    }
  });
  return edits;
}

const sum = (flows) => flows.reduce((total, entry) => total + entry.netFlow, 0);

describe("GameRules", () => {
  it("Novus families play payroll, suppliers and lines; Standard families play their inputs", () => {
    expect(GameRules.forFamily(undefined)).toMatchObject({ kind: "novus", family: "MANUFACTURING", productionLines: true });
    expect(GameRules.forFamily("TRANSFORMATIVE")).toMatchObject({ kind: "novus", suppliers: true, payroll: true, productionLines: false });
    for (const family of ["HUMAN_CAPITAL", "REAL_ESTATE", "AGRIBUSINESS"]) {
      expect(GameRules.forFamily(family)).toMatchObject({ kind: "standard", standardInputs: true, payroll: false, roomRiskPremium: false });
    }
    expect(() => GameRules.forFamily("ENERGY")).toThrow(/cannot be played/);
    expect(GameRules.isPlayable("ENERGY")).toBe(false);
  });

  it("the teacher edits PREMISES, teams edit every other input sheet, nobody edits General", () => {
    expect(GameRules.canEditSheet("room", "PREMISES")).toBe(true);
    expect(GameRules.canEditSheet("room", "Demand")).toBe(false);
    expect(GameRules.canEditSheet("team", "Demand")).toBe(true);
    expect(GameRules.canEditSheet("team", "PREMISES")).toBe(false);
    expect(GameRules.canEditSheet("team", "General")).toBe(false);
    expect(GameRules.canEditSheet("room", "General")).toBe(false);
    expect(GameRules.sheetOfEditKey(editKey("Demand", 3, 0, 2026))).toBe("Demand");
    expect(GameRules.sheetOfEditKey("not json")).toBeNull();
  });
});

describe("TeamScenario - Novus (official template)", () => {
  let base;
  beforeAll(() => {
    const { project } = parseNovusProject(fs.readFileSync("public/official-input-template.xlsx"));
    project.bom.parts = project.bom.parts.map((part, index) => ({ ...part, requiredMaterialId: index + 1 }));
    base = project;
  });

  it("without decisions gives exactly the calculator's cash balance and evaluation", () => {
    const scenario = new TeamScenario(structuredClone(base));
    const calculator = feasibilityModelFor(applyDerivedBase(structuredClone(base))).cashBalance();
    expect(scenario.cashBalance().endingBalanceByYear).toEqual(calculator.endingBalanceByYear);
    expect(scenario.rules.kind).toBe("novus");
    expect(scenario.startingBalance()).toBe(Math.max(0, base.premises.startingMoney));
    const overview = scenario.overview(0.05);
    expect(overview.netFlowByYear).toHaveLength(base.timeline.years.length);
    expect(sum(overview.netFlowByYear)).toBeCloseTo(
      calculator.endingBalanceByYear[calculator.years.at(-1)] - calculator.saldoInicialByYear[calculator.years[0]],
      4,
    );
  });

  it("does not mutate the room's project", () => {
    const input = structuredClone(base);
    const snapshot = JSON.stringify(input);
    new TeamScenario(input, { partCosts: { 1: 10 }, employees: [{ ...base.employees[0], percepcion: 1 }] }).overview();
    expect(JSON.stringify(input)).toBe(snapshot);
  });
});

describe("TeamScenario - Standard Manufacturing (F1) = official template", () => {
  it("both workbooks close every year with the same net cash flow", () => {
    const standard = new TeamScenario(standardCbm("f1_manufacturing"));
    const { project } = parseNovusProject(fs.readFileSync("src/test-fixtures/cbm-golden/case1_base_en.xlsx"));
    const novus = new TeamScenario(project);
    const years = novus.cashBalance().years;
    years.forEach((_, index) => {
      expect(standard.yearNetCashFlow(index).netFlow).toBeCloseTo(novus.yearNetCashFlow(index).netFlow, 2);
    });
  });
});

describe("TeamScenario - Transformative Processes", () => {
  it("plays as a Novus family and closes finite years", () => {
    const scenario = new TeamScenario(standardCbm("transformative"));
    expect(scenario.rules).toMatchObject({ kind: "novus", family: "TRANSFORMATIVE" });
    const flow = scenario.yearNetCashFlow(1);
    expect(Number.isFinite(flow.netFlow)).toBe(true);
  });

  it("supplier costs reach its Standard BOM; production lines are ignored", () => {
    const base = standardCbm("transformative");
    base.bom.parts = base.bom.parts.map((part, index) => ({ ...part, requiredMaterialId: index + 1 }));
    const snapshot = JSON.stringify(base);
    const half = Object.fromEntries(base.bom.parts.map((part) => [part.requiredMaterialId, part.cost * 0.5]));
    const plain = new TeamScenario(base);
    const cheaper = new TeamScenario(base, { partCosts: half });
    const flows = (scenario) => scenario.overview().netFlowByYear;
    expect(sum(flows(cheaper))).toBeGreaterThan(sum(flows(plain)));
    const items = feasibilityModelFor(cheaper.cbm()).standardInputs().model.bom.items;
    items.forEach((item, index) => expect(item.unitCost).toBeCloseTo(base.bom.parts[index].cost * 0.5, 6));
    const withLines = new TeamScenario(base, { lines: [{ id: 1, open: true, hoursShift: 1, shifts: 1, weekWorkingDays: 1 }] });
    expect(flows(withLines)).toEqual(flows(plain));
    expect(JSON.stringify(base)).toBe(snapshot);
  });
});

const STANDARD_CASES = [
  ["human_capital", "HUMAN_CAPITAL"],
  ["real_estate", "REAL_ESTATE"],
  ["real_estate_sale", "REAL_ESTATE"],
  ["real_estate_hospitality", "REAL_ESTATE"],
  ["agribusiness", "AGRIBUSINESS"],
];

describe.each(STANDARD_CASES)("TeamScenario - Standard %s", (fixture, family) => {
  let base;
  beforeAll(() => {
    base = standardCbm(fixture);
  });

  it("without decisions: the family model's own cash flow and evaluation", () => {
    const scenario = new TeamScenario(base);
    expect(scenario.rules).toMatchObject({ kind: "standard", family });
    const statements = feasibilityModelFor(base).statements();
    const years = statements.cashFlow.years;
    years.forEach((year, index) => {
      const expected = statements.cashFlow.at("cf_ending_cash", year) - statements.cashFlow.at("cf_beginning_cash", year);
      expect(scenario.yearNetCashFlow(index)).toEqual({ year, netFlow: expected });
    });
    expect(scenario.yearNetCashFlow(years.length)).toBeNull();
    expect(scenario.startingBalance()).toBe(Math.max(0, statements.cashFlow.at("cf_beginning_cash", years[0])));

    const overview = scenario.overview(0.99); // the room risk premium does not apply to Standard families
    expect(overview.irr).toBe(statements.evaluation.projectIrr);
    expect(overview.npv).toBe(statements.evaluation.projectNpv);
    expect(overview.marr).toBe(statements.evaluation.trema);
  });

  it("a team's higher prices raise its cash; the base project is untouched", () => {
    const prices = yearlyTable(base, /^demand$/i, /price/i);
    const snapshot = JSON.stringify(base.standard.sheets);
    const before = sum(new TeamScenario(base).overview().netFlowByYear);
    const after = sum(new TeamScenario(base, { teamEdits: scaleTable(prices, 1.5) }).overview().netFlowByYear);
    expect(after).toBeGreaterThan(before);
    expect(JSON.stringify(base.standard.sheets)).toBe(snapshot);
  });

  it("the teacher's PREMISES risk premium moves MARR, not the cash flows", () => {
    const risk = (() => {
      for (const [sheet, { tables }] of Object.entries(base.standard.sheets)) {
        if (!/^premises$/i.test(sheet)) continue;
        for (const [tableIndex, table] of tables.entries()) {
          const rowIndex = table.rows.findIndex((row) => row.key === "risk_premium");
          if (rowIndex >= 0) return { sheet, tableIndex, rowIndex, years: table.years };
        }
      }
      return null;
    })();
    expect(risk).not.toBeNull();
    const roomEdits = Object.fromEntries(risk.years.map((year) => [editKey(risk.sheet, risk.tableIndex, risk.rowIndex, year), 0.2]));
    const before = new TeamScenario(base).overview();
    const after = new TeamScenario(base, { roomEdits }).overview();
    expect(after.marr).toBeGreaterThan(before.marr);
    expect(after.netFlowByYear).toEqual(before.netFlowByYear);
  });
});
