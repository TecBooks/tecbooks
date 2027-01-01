import fs from "fs";
import { describe, it, expect } from "vitest";
import { parseNovusProject } from "../parse/parseNovusProject.js";
import {
  cbmToCostTableInputs,
  cbmToOperatingExpenseInputs,
} from "../costTable/cbmToCostTableInputs.js";
import { buildCostOfSales } from "../costTable/buildCostOfSales.js";
import {
  computeCapexByYear,
  buildOutflowRows,
  outflowBaseValue,
} from "../costTable/outflowCalculations.js";
import {
  ENTRADA_ROWS,
  baseEntradaValue,
  computeCashBalanceByYear,
} from "../costTable/cashFlowCalculations.js";
import { computeBreakEven, buildBreakEvenSeries } from "../costTable/computeBreakEven.js";
import computeFinancing from "../income/computeFinancing.js";
import computeInvestment from "../income/computeInvestment.js";
import computeAmortizationInterest from "../income/computeAmortizationInterest.js";
import computeProductionCost from "../income/computeProductionCosts.js";
import computeSales from "../income/computeSales.js";
import { sumAnnualSalariesByTitle } from "../income/sumAnnualSalariesByTitle.js";
import { getAnnualCashOutflowsTotal } from "../flow/yearOutflows.js";
import {
  computeFixedAssetsByCategory,
  computeFixedAssetsTotal,
} from "../balance/computeFixedAssets.js";
import computeActives from "../balance/computeActives.js";
import computePassives from "../balance/computePassives.js";
import { computeEquity } from "../balance/computeEquity.js";
import { buildKpiAlerts } from "../validation/kpiAlerts.js";
import useIncome from "@/hooks/sims/project/useIncome.js";
import useOutflows from "@/hooks/sims/project/useOutflows.js";
import useFlow from "@/hooks/sims/project/useFlow.js";
import {
  computeTrema,
  computeNPV,
  computeIRR,
  decideProject,
} from "@/utils/dashboard/financialEvaluation.js";

/*
 * CBM pipeline parity - the refactor's "same math" check.
 *
 * cbmGolden.test.js says what is RIGHT (independent Python oracle) for the inputs.
 * This file freezes what TODAY's code returns from EVERY public calculation the
 * Project Feasibility module exposes, for the same 3 workbooks, one JSON file per
 * case and section under __snapshots__/pipeline/. The refactor (classes,
 * YearSeries, Project.fromCbm...) must leave every file byte-identical.
 *
 * If a file changes:
 *   - by accident -> the refactor broke the math; the JSON diff says which number.
 *   - on purpose (a real bug fix) -> `npx vitest run <this file> -u`, and explain
 *     the change in the commit.
 *
 * Numbers: |v| >= 1 rounded to cents, |v| < 1 to 10 decimals (rates, yields), so
 * reordered float sums don't flag noise. NaN / Infinity / undefined / -0 are
 * written as strings so a field that turns into one of them is caught.
 */

const CASES = ["case1_base_en", "case2_projection_en", "case3_es_edge"];
const RISK_PREMIUMS = [0, 0.1];
const DESIRED_PROFITS = [0, 1_000_000];

function load(name) {
  const file = new URL(`../../../test-fixtures/cbm-golden/${name}.xlsx`, import.meta.url);
  return parseNovusProject(fs.readFileSync(file), { fileName: `${name}.xlsx` });
}

function stable(value) {
  if (value === undefined) return "__undefined__";
  if (typeof value === "number") {
    if (Number.isNaN(value)) return "__NaN__";
    if (!Number.isFinite(value)) return value > 0 ? "__Infinity__" : "__-Infinity__";
    const rounded = Math.abs(value) >= 1
      ? Math.round(value * 100) / 100
      : Math.round(value * 1e10) / 1e10;
    return Object.is(rounded, -0) ? 0 : rounded;
  }
  if (typeof value === "function") return "__function__";
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, stable(v)]));
  }
  return value;
}

function expectFrozen(name, section, value) {
  return expect(`${JSON.stringify(stable(value), null, 1)}\n`).toMatchFileSnapshot(
    `./__snapshots__/pipeline/${name}.${section}.json`,
  );
}

/** Same Assets / Liabilities / Net income per year Equity.jsx feeds computeEquity, base values only (no Redux overrides). */
function baseBalanceTotals(cbm, years, incomeRows) {
  const actives = computeActives(cbm);
  const { totalPassives } = computePassives(cbm);
  const netIncomeByYear = Object.fromEntries(incomeRows.map((row) => [row.year, row.netIncome]));
  const fixedNet = Object.fromEntries(actives.fixedAssets.map((row) => [row.year, row.netValue]));
  return Object.fromEntries(
    years.map((year) => [
      year,
      {
        totalActives:
          (actives.currentActives.total[year] ?? 0) +
          (fixedNet[year] ?? 0) +
          (actives.deferedActives.total[year] ?? 0),
        totalPassives: totalPassives[year] ?? 0,
        netIncome: netIncomeByYear[year] ?? 0,
      },
    ]),
  );
}

describe.each(CASES)("CBM pipeline parity · %s", (name) => {
  const parsed = load(name);
  const cbm = parsed.project;
  const years = cbm.timeline.years;
  const income = buildCostOfSales(cbm);
  const rowByYear = Object.fromEntries(income.costOfSalesByYear.map((row) => [row.year, row]));

  it("parse: full CBM, validation and year zero", async () => {
    await expectFrozen(name, "01-parse", parsed);
  });

  it("inputs: cbmToCostTableInputs and cbmToOperatingExpenseInputs", async () => {
    await expectFrozen(name, "02-inputs", {
      costTableInputs: cbmToCostTableInputs(cbm),
      operatingExpenseInputs: cbmToOperatingExpenseInputs(cbm, years),
    });
  });

  it("income statement: buildCostOfSales, every row and field", async () => {
    expect(income.error).toBeUndefined();
    await expectFrozen(name, "03-income-statement", income);
  });

  it("financing and investment", async () => {
    const investment = computeInvestment(cbm);
    await expectFrozen(name, "04-financing", {
      financing: computeFinancing(cbm, years),
      investment,
      amortizationInterest: computeAmortizationInterest(investment.total, cbm),
    });
  });

  it("production costs, salaries by title and inflows (useIncome)", async () => {
    const { employees } = cbmToCostTableInputs(cbm);
    await expectFrozen(name, "05-production", {
      productionCost: computeProductionCost(cbm),
      annualSalariesByTitle: sumAnnualSalariesByTitle(employees),
      sales: computeSales(cbm),
      useIncome: useIncome({ cbm }),
    });
  });

  it("cash outflows: capex, every row x year, totals and useOutflows", async () => {
    const capexByYear = computeCapexByYear(cbm, years);
    const rows = buildOutflowRows(cbm);
    const matrix = (list, valueOf) =>
      Object.fromEntries(
        list.map((row) => [row.key, Object.fromEntries(years.map((year) => [year, valueOf(row.key, year)]))]),
      );
    await expectFrozen(name, "06-outflows", {
      capexByYear,
      rows,
      outflowValues: matrix(rows, (key, year) => outflowBaseValue(key, year, rowByYear, capexByYear)),
      inflowValues: matrix(
        ENTRADA_ROWS.filter((row) => row.key !== "saldoInicial"),
        (key, year) => baseEntradaValue(key, year, rowByYear),
      ),
      annualCashOutflowsTotal: getAnnualCashOutflowsTotal(income, cbmToOperatingExpenseInputs(cbm, years)),
      useOutflows: useOutflows(cbm),
    });
  });

  it("cash balance (computeCashBalanceByYear and useFlow)", async () => {
    await expectFrozen(name, "07-cash", {
      cashBalance: computeCashBalanceByYear(cbm),
      useFlow: useFlow({ cbm }),
    });
  });

  it("balance sheet: fixed assets, actives, passives and equity", async () => {
    const fixedAssetsByCategory = computeFixedAssetsByCategory(cbm, years);
    const totals = baseBalanceTotals(cbm, years, income.costOfSalesByYear);
    await expectFrozen(name, "08-balance", {
      fixedAssetsByCategory,
      fixedAssetsTotal: computeFixedAssetsTotal(fixedAssetsByCategory, years),
      actives: computeActives(cbm),
      passives: computePassives(cbm),
      baseTotals: totals,
      equity: computeEquity(totals, years),
    });
  });

  it("evaluation: TREMA, NPV, IRR, decision, KPI alerts and break-even", async () => {
    const { endingBalanceByYear } = computeCashBalanceByYear(cbm);
    const flows = Object.values(endingBalanceByYear);
    const irr = computeIRR(flows);
    const opex = cbmToOperatingExpenseInputs(cbm, years);
    const marketRate = opex.nationalLeadingRate[years[0]] || 0;
    const inflation = opex.nationalInflation[years[0]] || 0;
    const { production } = cbmToCostTableInputs(cbm);
    await expectFrozen(name, "09-evaluation", {
      irr,
      byRiskPremium: RISK_PREMIUMS.map((riskPremium) => {
        const trema = computeTrema(marketRate, inflation, riskPremium);
        const npv = computeNPV(flows, trema);
        return { riskPremium, trema, npv, decision: decideProject(npv, irr, trema) };
      }),
      kpiAlerts: buildKpiAlerts(cbm, { irr, flowByYear: endingBalanceByYear, currency: "MXN" }),
      breakEven: DESIRED_PROFITS.map((desiredProfit) => {
        const point = computeBreakEven(income.costOfSalesByYear[0], production, desiredProfit);
        return { desiredProfit, point, series: buildBreakEvenSeries(point) };
      }),
    });
  });
});
