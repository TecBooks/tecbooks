import fs from "fs";
import * as XLSX from "xlsx";
import { describe, it, expect } from "vitest";
import { StandardReader } from "../readers/StandardReader.js";
import { Project } from "../Project.js";
import { FeasibilityModel } from "./FeasibilityModel.js";
import { EducationModel } from "./EducationModel.js";
import { RealEstateModel } from "./RealEstateModel.js";
import { AgribusinessModel } from "./AgribusinessModel.js";
import { StandardPayroll } from "../components/standard/StandardPayroll.js";

/**
 * Oracle tests: every Standard template carries its own results in the
 * Operaciones sheet (Excel formulas, cached values). Each row the model
 * produces must equal the Operaciones row with the same Key, every year.
 */

const FIXTURES = new URL("../../../../test-fixtures/standard/", import.meta.url);

function readFixture(name) {
  const workbook = XLSX.read(fs.readFileSync(new URL(`${name}.xlsx`, FIXTURES)), { type: "buffer" });
  return new StandardReader().read(workbook, { fileName: `${name}.xlsx` });
}

/** { key: byYear } of every yearly row of the Operaciones sheet. */
function operaciones(cbm) {
  const sheet = Object.entries(cbm.standard.sheets).find(([name]) => name.toLowerCase() === "operaciones")?.[1];
  const rows = {};
  for (const table of sheet?.tables ?? []) {
    for (const row of table.rows) if (row.key && table.years.length) rows[row.key] = row.byYear;
  }
  return rows;
}

/** { key: value } of every Key | Variable | Value row of the Operaciones sheet. */
function operacionesValues(cbm) {
  const sheet = Object.entries(cbm.standard.sheets).find(([name]) => name.toLowerCase() === "operaciones")?.[1];
  const values = {};
  for (const table of sheet?.tables ?? []) {
    for (const row of table.rows) if (row.key && "value" in row.cells) values[row.key] = row.cells.value;
  }
  return values;
}

/** Relative tolerance: the workbook rounds nothing, so 1e-9 of the value (or 1e-6 absolute). */
function expectSameRows(statement, oracle) {
  const checked = [];
  for (const { key, series } of statement.rows) {
    const expected = oracle[key];
    if (!expected) continue;
    for (const year of statement.years) {
      const want = expected[year];
      if (typeof want !== "number") continue;
      const got = series.at(year);
      const tolerance = Math.max(Math.abs(want) * 1e-9, 1e-6);
      if (Math.abs(got - want) > tolerance) {
        throw new Error(`${statement.title} › ${key} ${year}: got ${got}, workbook ${want}`);
      }
    }
    checked.push(key);
  }
  return checked;
}

/**
 * A statement with no workbook result is checked against the others: the
 * balance sheet balances, its cash is the cash flow's ending cash, and the
 * equity grows exactly by the year's result (+ contributions).
 */
function expectConsistent(result, { netIncomeKey, contributionsKey }) {
  const balance = result.balanceSheet;
  const tolerance = (value) => Math.max(1e-6, Math.abs(value) * 1e-9);
  balance.years.forEach((year, index) => {
    const assets = balance.at("bs_total_assets", year);
    expect(Math.abs(balance.at("bs_check", year)), `bs_check ${year}`).toBeLessThan(tolerance(assets));
    expect(balance.at("bs_cash", year)).toBeCloseTo(result.cashFlow.at("cf_ending_cash", year), 4);
    if (index === 0) return;
    const previous = balance.years[index - 1];
    const contributions = contributionsKey ? result.cashFlow.at(contributionsKey, year) : 0;
    expect(balance.at("bs_total_equity", year) - balance.at("bs_total_equity", previous), `equity ${year}`).toBeCloseTo(
      result.incomeStatement.at(netIncomeKey, year) + contributions,
      4,
    );
  });
}

describe("Human Capital (EducationModel) vs its Operaciones sheet", () => {
  const { project: cbm } = readFixture("human_capital");
  const model = FeasibilityModel.forProject(Project.fromCbm(cbm));
  const oracle = operaciones(cbm);

  it("is the registered model of the family", () => {
    expect(model).toBeInstanceOf(EducationModel);
  });

  it("total monthly cost per position equals the Employees column", () => {
    for (const position of model.payroll().positions) {
      expect(position.totalMonthlyCost).toBeCloseTo(position.benefits["total monthly cost"], 6);
    }
  });

  it("income statement: every row, every year", () => {
    const checked = expectSameRows(model.statements().incomeStatement, oracle);
    expect(checked).toHaveLength(15);
  });

  it("cash flow: every row, every year", () => {
    const checked = expectSameRows(model.statements().cashFlow, oracle);
    expect(checked).toEqual(expect.arrayContaining(["cf_free_cash_flow", "cf_ending_cash", "cf_capex"]));
    expect(checked).toHaveLength(10);
  });

  it("key indicators: every row, every year", () => {
    const checked = expectSameRows(model.statements().indicators, oracle);
    expect(checked).toHaveLength(9);
  });

  it("no input left unused", () => {
    expect(model.statements().warnings).toEqual([]);
  });

  it("balance sheet (no workbook result): balances and ties to the cash flow and the surplus", () => {
    expectConsistent(model.statements(), { netIncomeKey: "is_surplus" });
    // Its net fixed assets are the template's own indicator.
    const { balanceSheet, indicators } = model.statements();
    for (const year of balanceSheet.years) {
      expect(balanceSheet.at("bs_net_fixed_assets", year)).toBe(indicators.at("kpi_net_fixed_assets", year));
    }
  });

  it("evaluation (no workbook result): the other families' IRR / NPV methodology on its free cash flow", () => {
    const { evaluation, cashFlow, evaluationFlows } = model.statements();
    for (const year of cashFlow.years) {
      expect(evaluationFlows.at("ev_free_cash_flow", year)).toBe(cashFlow.at("cf_free_cash_flow", year));
    }
    expect(evaluation.trema).toBeGreaterThan(0);
    expect(Number.isFinite(evaluation.projectNpv)).toBe(true);
    if (evaluation.projectIrr !== null) {
      // NPV at the IRR is 0 (same convention as npvProject: year 1 not discounted).
      const flows = cashFlow.years.map((year) => cashFlow.at("cf_free_cash_flow", year));
      const npvAtIrr = flows.reduce((sum, flow, t) => sum + flow / (1 + evaluation.projectIrr) ** t, 0);
      expect(Math.abs(npvAtIrr)).toBeLessThan(1e-3 * Math.max(...flows.map(Math.abs)));
    }
  });
});

describe("Real Estate (RealEstateModel, Rent) vs its Operaciones sheet", () => {
  const { project: cbm } = readFixture("real_estate");
  const model = FeasibilityModel.forProject(Project.fromCbm(cbm));
  const oracle = operaciones(cbm);
  const values = operacionesValues(cbm);
  const result = model.statements();

  it("is the registered model of the family, Rent selected", () => {
    expect(model).toBeInstanceOf(RealEstateModel);
    expect(model.businessModel).toBe("rent");
  });

  const STATEMENTS = {
    operations: 14,
    incomeStatement: 31,
    debt: 5,
    balanceSheet: 18,
    cashFlow: 20,
    evaluationFlows: 11,
    indicators: 21,
  };
  for (const [name, rows] of Object.entries(STATEMENTS)) {
    it(`${name}: every row, every year`, () => {
      expect(expectSameRows(result[name], oracle)).toHaveLength(rows);
    });
  }

  it("evaluation, payback and break-even equal the workbook", () => {
    const { evaluation } = result;
    expect(evaluation.trema).toBeCloseTo(values.trema, 12);
    expect(evaluation.projectIrr).toBeCloseTo(values.project_irr, 6);
    expect(evaluation.projectNpv).toBeCloseTo(values.project_npv, 2);
    expect(evaluation.paybackYears).toBe(values.payback_years);
    expect(evaluation.accepted).toBe(values.decision === "Accept the project");
    expect(evaluation.equityIrr).toBeCloseTo(values.equity_irr, 6);
    expect(evaluation.equityNpv).toBeCloseTo(values.equity_npv, 2);
    const breakEven = evaluation.breakEven;
    expect(breakEven.price).toBeCloseTo(values.be_price, 6);
    expect(breakEven.fixedCosts).toBeCloseTo(values.be_fixed_costs, 4);
    expect(breakEven.variableUnitCost).toBeCloseTo(values.be_variable_unit_cost, 6);
    expect(breakEven.units).toBeCloseTo(values.be_units, 6);
    expect(breakEven.revenue).toBeCloseTo(values.be_revenue, 4);
    expect(breakEven.targetUnits).toBeCloseTo(values.be_units_target, 6);
    expect(breakEven.targetRevenue).toBeCloseTo(values.be_revenue_target, 4);
  });

  it("the monthly loan schedule equals the workbook's, month by month", () => {
    const sheet = Object.entries(cbm.standard.sheets).find(([name]) => name.toLowerCase() === "operaciones")[1];
    const schedule = sheet.tables.find((table) => /loan schedule/i.test(table.title)).rows;
    const { loan } = result;
    expect(schedule.length).toBe(132);
    for (const row of schedule) {
      const month = loan.months[row.cells.month - 1];
      expect(month.interest).toBeCloseTo(row.cells.interest, 4);
      expect(month.closing).toBeCloseTo(row.cells["closing balance"], 4);
    }
  });

  it("no input left unused", () => {
    expect(result.warnings).toEqual([]);
  });
});

describe("Agribusiness (AgribusinessModel) vs its Operaciones sheet", () => {
  const { project: cbm } = readFixture("agribusiness");
  const model = FeasibilityModel.forProject(Project.fromCbm(cbm));
  const oracle = operaciones(cbm);
  const values = operacionesValues(cbm);
  const result = model.statements();

  it("is the registered model of the family", () => {
    expect(model).toBeInstanceOf(AgribusinessModel);
  });

  it("biological assets (IAS 16 / IAS 41): every row, every year", () => {
    expect(expectSameRows(result.indicators, oracle)).toHaveLength(13);
  });

  it("AGAPES income tax and farm inputs: every row, every year", () => {
    expect(expectSameRows(result.agribusinessTax, oracle)).toHaveLength(6);
  });

  it("investment summary equals the workbook", () => {
    for (const key of [
      "fixed_assets_year1",
      "annual_payroll_year1",
      "annual_expenses_year1",
      "annual_inputs_year1",
      "working_capital",
      "total_investment",
      "loan_amount",
    ]) {
      expect(result.investmentSummary[key], key).toBeCloseTo(values[key], 4);
    }
  });

  it("year 1 revenue is prorated with the monthly seasonality from October (35%)", () => {
    expect(model.inputs().revenueFactor().at(2025)).toBeCloseTo(0.35, 12);
    expect(model.inputs().operatingFactor().at(2025)).toBeCloseTo(0.25, 12);
  });

  it("statements without a workbook result still balance their own cash", () => {
    const cash = result.cashFlow;
    for (const year of cash.years) {
      expect(cash.at("cf_ending_cash", year)).toBeCloseTo(cash.at("cf_beginning_cash", year) + cash.at("cf_net_cash_flow", year), 4);
    }
    expect(result.warnings).toEqual([]);
  });

  it("balance sheet (no workbook result): balances and ties to the cash flow and the net income", () => {
    expectConsistent(result, { netIncomeKey: "is_net_income", contributionsKey: "cf_contributions" });
    // Its biological and bearer-plant lines are the template's own (checked above).
    for (const year of result.balanceSheet.years) {
      expect(result.balanceSheet.at("bs_fruit_on_trees", year)).toBe(result.indicators.at("fruit_fair_value", year));
      expect(result.balanceSheet.at("bs_bearer_plants_net", year)).toBe(result.indicators.at("bearer_plants_net", year));
    }
  });
});

describe("StandardPayroll.totalMonthlyCost", () => {
  it("adds a benefit column a user adds to Positions", () => {
    const position = {
      monthlySalary: 30000,
      benefits: { "social security (employer)": 0.2, "gym membership": 0.1, "christmas bonus (days)": 15 },
    };
    // 30000 × 1.3 + 30000 / 30 × 15 / 12
    expect(StandardPayroll.totalMonthlyCost(position)).toBeCloseTo(39000 + 1250, 9);
  });
});
