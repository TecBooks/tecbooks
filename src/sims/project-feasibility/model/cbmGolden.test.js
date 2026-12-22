import fs from "fs";
import { describe, it, expect } from "vitest";
import { parseNovusProject } from "../parse/parseNovusProject.js";
import { cbmToCostTableInputs } from "../costTable/cbmToCostTableInputs.js";
import { buildCostOfSales } from "../costTable/buildCostOfSales.js";
import { computeCapexByYear } from "../costTable/outflowCalculations.js";
import { computeCashBalanceByYear } from "../costTable/cashFlowCalculations.js";
import {
  computeNetSales,
  computeRawMaterialCost,
  sumSalariesByCategoryPerYear,
} from "@/utils/dashboard/costCalculations.js";
import { computeTrema, computeNPV, computeIRR } from "@/utils/dashboard/financialEvaluation.js";
import ORACLE from "@/test-fixtures/cbm-golden/oracle.json";

/*
 * CBM golden tests - the safety net for the CBM refactor.
 *
 * Three workbooks built from official-input-template_EN_4 (see
 * src/test-fixtures/cbm-golden/README.md):
 *   case1_base_en        F1 as delivered.
 *   case2_projection_en  Year-zero CO only (projected), capacity changes, no machinery in Investment.
 *   case3_es_edge        Spanish sheets/labels, year zero 2025, MOD/MOID/IM, one unknown category.
 *
 * Two kinds of checks:
 *   1. ORACLE  - values computed independently (oracle.py, from the template's own
 *      formulas and the documented TecBooks rules). These say what is RIGHT.
 *      Known disagreements are marked `it.fails` with the reason: they pass while
 *      the bug exists and start failing (on purpose) the day someone fixes it.
 *   2. SNAPSHOT - the full income statement, cash balance, TIR and VPN exactly as the
 *      current code computes them (rounded to cents). They say what the code does
 *      TODAY, right or wrong: the refactor must not move them unless on purpose.
 *      First run writes __snapshots__/cbmGolden.test.js.snap - commit it.
 */

const CASES = ["case1_base_en", "case2_projection_en", "case3_es_edge"];
const CATEGORY_KEY = {
  direct: "MOD",
  indirect: "MOIndirecta",
  engineering: "Ingenieria",
  administrative: "Administrative",
};

function load(name) {
  const file = new URL(`../../../test-fixtures/cbm-golden/${name}.xlsx`, import.meta.url);
  return parseNovusProject(fs.readFileSync(file), { fileName: `${name}.xlsx` });
}

/** |actual - expected| <= 1e-9 relative (1e-6 absolute near zero). */
function expectClose(actual, expected, label) {
  const tolerance = Math.max(1e-6, Math.abs(expected) * 1e-9);
  expect(Math.abs(actual - expected), `${label}: got ${actual}, expected ${expected}`).toBeLessThanOrEqual(tolerance);
}

function expectSeries(actualByYear, expectedList, years, label) {
  years.forEach((year, i) => expectClose(actualByYear[year], expectedList[i], `${label} ${year}`));
}

function round2(value) {
  if (typeof value === "number") return Number.isFinite(value) ? Math.round(value * 100) / 100 : value;
  if (Array.isArray(value)) return value.map(round2);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, round2(v)]));
  }
  return value;
}

describe.each(CASES)("CBM golden · %s", (name) => {
  const oracle = ORACLE[name];
  const years = oracle.years;
  const { project, validation, yearZero } = load(name);
  const cbm = project;

  describe("1 · parse (oracle)", () => {
    it("is a valid project with the expected year zero and horizon", () => {
      expect(validation.valid, JSON.stringify(validation.errors)).toBe(true);
      expect(yearZero.selected).toBe(years[0]);
      expect(cbm.timeline.years).toEqual(years);
    });

    it("reads the premises series and scalars", () => {
      years.forEach((year, i) => {
        expectClose(cbm.premises.nationalInflation[i], oracle.premises.inflation[i], `inflation ${year}`);
        expectClose(cbm.premises.nationalLeadingRate[i], oracle.premises.leadingRate[i], `leading rate ${year}`);
        expectClose(cbm.premises.isr[i], oracle.premises.isr[i], `ISR ${year}`);
      });
      expect(cbm.timeline.financingPeriods).toBe(oracle.premises.periods);
      expect(cbm.premises.startingMoney).toBe(oracle.premises.openingBalance);
      expect(cbm.premises.demandGrowth).toBe(oracle.premises.demandGrowth);
    });

    it("computes units per hour and annual capacity like the Capacity sheet", () => {
      expectClose(cbm.derivedBase.unitsPerHour, oracle.capacity.unitsPerHour[0], "units per hour");
      years.forEach((year, i) => {
        expectClose(cbm.derivedBase.annualCapacityByYear[i], oracle.capacity.annualCapacity[i], `capacity ${year}`);
        expectClose(cbm.capacity.line.qualityYield[i], oracle.capacity.qualityYield[i], `quality yield ${year}`);
      });
      expect(cbm.capacity.machines).toHaveLength(oracle.capacity.machineCount);
    });

    it("reads the BOM: product, parts, material cost (BOM!I3) and sale price (BOM!I2)", () => {
      expect(cbm.bom.productName).toBe(oracle.bom.productName);
      expect(cbm.bom.parts).toHaveLength(oracle.bom.partCount);
      expectClose(cbm.derivedBase.bomMaterialCost, oracle.bom.materialCostPerUnit, "material cost");
      expectClose(cbm.bom.salePrice, oracle.bom.salePrice, "sale price");
    });

    it("reads the demand: month shares and year-zero total", () => {
      expectClose(cbm.derivedBase.monthShareSum, oracle.demand.monthShareSum, "month shares");
      expect(cbm.demand.yearZeroYear).toBe(years[0]);
      expectClose(cbm.demand.yearZeroTotal, oracle.demand.yearZeroTotal, "year-zero total");
    });

    it("computes each position's integrated salary (Employees_2 col M), quantity and category", () => {
      expect(cbm.derivedBase.employees).toHaveLength(oracle.employees.length);
      oracle.employees.forEach((expected, i) => {
        const actual = cbm.derivedBase.employees[i];
        expect(actual.name).toBe(expected.name);
        expect(actual.category, expected.name).toBe(expected.category);
        expect(actual.quantity, expected.name).toBe(expected.quantity);
        expectClose(actual.salarioIntegrado, expected.integratedSalary, `${expected.name} integrated salary`);
      });
    });
  });

  describe("2 · production and sales (oracle)", () => {
    const inputs = cbmToCostTableInputs(cbm);
    const p = oracle.production;

    it("purchase orders: given totals win, the rest grow from the projection base", () => {
      expectSeries(inputs.production.purchaseOrders, p.purchaseOrders, years, "CO");
    });

    it("sale price and material cost grow with domestic inflation", () => {
      expectSeries(inputs.production.salesPricePerUnit, p.salesPricePerUnit, years, "price");
      expectSeries(inputs.production.materialCostPerUnit, p.materialCostPerUnit, years, "material/unit");
    });

    it("net sales = CO x price; raw material = (CO / quality yield) x material cost", () => {
      expectSeries(computeNetSales(inputs.production), p.netSales, years, "net sales");
      expectSeries(computeRawMaterialCost(inputs.production), p.rawMaterial, years, "raw material");
    });
  });

  describe("3 · investment (oracle)", () => {
    const capex = computeCapexByYear(cbm, years);
    const blocks = oracle.capexByBlock;
    const find = (pattern) => Object.entries(blocks).find(([label]) => pattern.test(label))?.[1];
    const series = (key) => years.map((year) => capex[year][key]);
    const machinery = find(/machinery|maquinaria/);

    it("machinery is counted once: Investment's block if it has one, else Capacity's machines", () => {
      const expected = machinery ?? years.map((_, i) => (i === 0 ? oracle.capacity.machinesTotal : 0));
      expectSeries(Object.fromEntries(years.map((y, i) => [y, series("machinery")[i]])), expected, years, "machinery");
    });

    it("transport, buildings and computers are bought in the first year they show a value", () => {
      [
        ["transport", /transport/],
        ["buildings", /buildings|edificios/],
        ["compute", /computer|computo/],
      ].forEach(([key, pattern]) => {
        const expected = find(pattern);
        expectSeries(Object.fromEntries(years.map((y, i) => [y, series(key)[i]])), expected, years, key);
      });
    });
  });

  describe("4 · payroll (oracle)", () => {
    const { employees } = cbmToCostTableInputs(cbm);
    const byYear = sumSalariesByCategoryPerYear(employees, years, cbm.premises);
    const expected = oracle.payroll.annualByCategory;
    const inflationVaries = new Set(oracle.premises.inflation.slice(1)).size > 1;

    it("year zero: 12 x integrated salary x headcount, per category", () => {
      Object.entries(CATEGORY_KEY).forEach(([category, key]) => {
        expectClose(byYear[years[0]][key], expected[category][0], `${key} ${years[0]}`);
      });
    });

    // Known discrepancy: getInflation() uses (1 + inflation[t])^t, which only equals the
    // compounded index (1+i1)(1+i2)...(1+it) when inflation is flat. Price and material
    // cost already compound year by year; payroll does not. Passes on case2 (flat 4%).
    (inflationVaries ? it.fails : it)(
      "later years grow by the compounded inflation index, like price and material cost",
      () => {
        Object.entries(CATEGORY_KEY).forEach(([category, key]) => {
          years.forEach((year, i) => expectClose(byYear[year][key], expected[category][i], `${key} ${year}`));
        });
      },
    );
  });

  describe("5 · statements and evaluation (snapshot of today's code)", () => {
    it("income statement by year", () => {
      const result = buildCostOfSales(cbm);
      expect(result.error).toBeUndefined();
      expect(round2(result.costOfSalesByYear)).toMatchSnapshot();
    });

    it("cash balance, TIR and VPN", () => {
      const { saldoInicialByYear, endingBalanceByYear } = computeCashBalanceByYear(cbm);
      const flows = Object.values(endingBalanceByYear);
      const trema = computeTrema(oracle.premises.leadingRate[0], oracle.premises.inflation[0], 0);
      const irr = computeIRR(flows);
      expect({
        ...round2({ saldoInicialByYear, endingBalanceByYear, npv: computeNPV(flows, trema) }),
        trema: Math.round(trema * 1e6) / 1e6,
        irr: irr === null ? null : Math.round(irr * 1e6) / 1e6,
      }).toMatchSnapshot();
    });
  });
});
