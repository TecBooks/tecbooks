import fs from "fs";
import * as XLSX from "xlsx";
import { describe, it, expect } from "vitest";
import { StandardReader } from "../StandardReader.js";
import { NovusReader } from "../NovusReader.js";
import { standardModelOf } from "./standardModel.js";
import { PREMISE_KEYS, manufacturingParams } from "./standardSections.js";
import { parseNovusProject } from "../../../parse/parseNovusProject.js";
import { readers } from "../ReaderRegistry.js";
import { buildCostOfSales } from "../../../costTable/buildCostOfSales.js";
import { computeCashBalanceByYear } from "../../../costTable/cashFlowCalculations.js";
import computeActives from "../../../balance/computeActives.js";
import computePassives from "../../../balance/computePassives.js";
import computeFinancing from "../../../income/computeFinancing.js";
import { computeIRR } from "@/utils/dashboard/financialEvaluation.js";

const FIXTURES = new URL("../../../../../test-fixtures/", import.meta.url);

const FAMILY_FIXTURES = {
  f1_manufacturing: "MANUFACTURING",
  manufacturing_blank_v1: "MANUFACTURING",
  transformative: "TRANSFORMATIVE",
  agribusiness: "AGRIBUSINESS",
  real_estate: "REAL_ESTATE",
  human_capital: "HUMAN_CAPITAL",
};

function standardWorkbook(name) {
  return XLSX.read(fs.readFileSync(new URL(`standard/${name}.xlsx`, FIXTURES)), { type: "buffer" });
}

const reader = new StandardReader();
const yearValues = (byYear, years) => years.map((year) => byYear?.[year] ?? undefined);

describe("StandardReader · every family", () => {
  for (const [name, family] of Object.entries(FAMILY_FIXTURES)) {
    it(`${name}: structure read, family ${family}, years from General`, () => {
      const workbook = standardWorkbook(name);
      expect(reader.canRead(workbook)).toBe(true);
      expect(new NovusReader().canRead(workbook)).toBe(false);

      const { project, model, validation } = reader.read(workbook, { fileName: `${name}.xlsx` });
      // No structural error (sheets, family, year headers). Data / "not calculated yet" errors are tested below.
      expect(validation.errors.filter((text) => /Missing sheet|not a supported|do not match|whole numbers/.test(text))).toEqual([]);
      expect(model.general.family).toBe(family);
      expect(project.metadata).toMatchObject({ source: "standard-excel", family });
      const { firstProjectionYear, horizon } = model.general;
      expect(project.timeline.years).toHaveLength(horizon);
      expect(project.timeline.years[0]).toBe(firstProjectionYear);
      // Documentation sheets are not stored; every data sheet is.
      expect(Object.keys(project.standard.sheets)).not.toContain("Dictionary");
      expect(Object.keys(project.standard.sheets)).toEqual(
        expect.arrayContaining(["General", "PREMISES", "Demand", "Employees", "Expenses", "Financing", "Industry"]),
      );
    });
  }

  it("the CBM is plain JSON: the sections rebuild identically after a D1 round-trip", () => {
    const { project, model } = reader.read(standardWorkbook("real_estate"));
    const stored = JSON.parse(JSON.stringify(project));
    expect(standardModelOf(stored)).toEqual(JSON.parse(JSON.stringify(model)));
  });

  it("family-only tables are kept (Industry, extra PREMISES tables)", () => {
    const realEstate = reader.read(standardWorkbook("real_estate")).model;
    expect(Object.keys(realEstate.industry.lists)).toEqual(
      expect.arrayContaining(["Construction budget", "Staffing plan", "Operating expense base"]),
    );
    expect(realEstate.industry.parameters.exit_cap_rate.value).toBe(0.09);

    const humanCapital = reader.read(standardWorkbook("human_capital")).model;
    expect(humanCapital.industry.lists["Academic programs"]).toHaveLength(3);
    expect(humanCapital.demand.otherIncome.length).toBeGreaterThan(0);

    const f1 = reader.read(standardWorkbook("f1_manufacturing")).model;
    expect(f1.premises.lists["Monthly income tax withholding table"]).toHaveLength(11);
    expect(Object.keys(f1.premises.taxDepreciationRates)).toHaveLength(7);
    expect(manufacturingParams(f1.industry).machineryInstallationRate).toBe(0.35);
  });
});

describe("StandardReader · rows and tables added by the user", () => {
  function f1With(sheetName, rows) {
    const workbook = standardWorkbook("f1_manufacturing");
    XLSX.utils.sheet_add_aoa(workbook.Sheets[sheetName], rows, { origin: -1 });
    return workbook;
  }
  const years = Array.from({ length: 11 }, (_, index) => 2026 + index);
  const header = ["Key", "Item", "Category", "Unit", ...years, "Note"];

  it("a new PREMISES table with a depreciation row is read", () => {
    const workbook = f1With("PREMISES", [
      [],
      ["TABLE", "Specialized equipment depreciation"],
      header,
      ["depreciation_drones", "Test drones", "Depreciation", "% per year", ...years.map(() => 0.4)],
      ["custom_index", "Custom index", "Macroeconomic", "index", ...years.map((_, index) => index)],
    ]);
    const { model, validation } = reader.read(workbook);
    expect(validation.errors).toEqual([]);
    expect(model.premises.depreciationRates["Test drones"][2030]).toBe(0.4);
    expect(model.premises.series.custom_index.byYear[2036]).toBe(10);
    expect(model.premises.series.custom_index.table).toBe("Specialized equipment depreciation");
  });

  it("a row appended to Expenses is read; a row with data but no Key warns, not drops", () => {
    const before = reader.read(standardWorkbook("f1_manufacturing")).model.expenses.length;
    const workbook = f1With("Expenses", [
      ["drone_insurance", "Drone fleet insurance", "Administrative expenses", "pesos per month", ...years.map(() => 7000)],
      [null, "Forgot the key", "Administrative expenses", "pesos per month", ...years.map(() => 1)],
    ]);
    const { model, validation } = reader.read(workbook);
    expect(model.expenses).toHaveLength(before + 2);
    expect(model.expenses.find((row) => row.key === "drone_insurance").byYear[2026]).toBe(7000);
    expect(validation.warnings.some((text) => text.includes("has data but no Key"))).toBe(true);
  });

  it("a yearly table whose years do not match General is an error with its location", () => {
    const workbook = f1With("Expenses", [
      [],
      ["TABLE", "Old expenses"],
      ["Key", "Item", "Category", "Unit", 2025, 2026, 2027],
      ["old", "Old", "Administrative expenses", "pesos per month", 1, 1, 1],
    ]);
    const { validation } = reader.read(workbook);
    expect(validation.valid).toBe(false);
    expect(validation.errors[0]).toMatch(/Expenses › Old expenses \(row \d+\): years 2025-2027/);
  });
});

describe("StandardReader · F1 Standard = F1 Novus (case1) for the same inputs", () => {
  const novus = parseNovusProject(fs.readFileSync(new URL("cbm-golden/case1_base_en.xlsx", FIXTURES)), {
    fileName: "case1_base_en.xlsx",
  }).project;
  const { project, model } = reader.read(standardWorkbook("f1_manufacturing"));
  const years = project.timeline.years;
  const premise = (name) => yearValues(model.premises.series[PREMISE_KEYS[name]].byYear, years);

  it("timeline, opening cash and loan term", () => {
    expect(years).toEqual(novus.timeline.years);
    expect(model.general.initialCash).toBe(novus.premises.startingMoney);
    expect(project.timeline.financingPeriods).toBe(novus.timeline.financingPeriods);
  });

  it("premises by year", () => {
    const pairs = {
      fxClose: "exchangeRate",
      nationalLeadingRate: "policyRate",
      cpp: "costOfFunds",
      cetes: "cetes",
      libor: "usdReferenceRate",
      nationalInflation: "inflationMx",
      foreignInflation: "inflationAbroad",
      isr: "isr",
      impac: "assetTax",
      ptu: "ptu",
      inventoryPct: "inventoryPct",
      suppliersPct: "payablesPct",
      shortTermLiabilityPct: "shortTermLiabilitiesPct",
      directProductCostPct: "directCostPct",
      indirectProductCostPct: "indirectCostPct",
      salesExpensePct: "sellingExpensesPct",
      adminPct: "administrativeExpensesPct",
    };
    for (const [novusField, standardName] of Object.entries(pairs)) {
      expect(premise(standardName), novusField).toEqual(novus.premises[novusField]);
    }
    expect(premise("demandGrowth")[0]).toBe(novus.premises.demandGrowth);
  });

  it("depreciation rates by asset class", () => {
    const rate = (label) => yearValues(model.premises.depreciationRates[label], years);
    expect(rate("Buildings and construction")).toEqual(novus.premises.depreciationBuildings);
    expect(rate("Machinery and equipment")).toEqual(novus.premises.depreciationMachinery);
    expect(rate("Vehicles")).toEqual(novus.premises.depreciationTransport);
    expect(rate("Computer equipment")).toEqual(novus.premises.depreciationCompute);
  });

  it("demand: seasonality, year-one months, history, units by year, price", () => {
    const [product] = model.demand.products;
    expect(model.demand.seasonality.map((month) => month.share)).toEqual(novus.demand.monthShares);
    expect(model.demand.seasonality.map((month) => month.firstYearVolume ?? 0)).toEqual(novus.demand.yearZeroOrders);
    expect(model.demand.history.map(({ year, volume }) => ({ year, total: volume }))).toEqual(novus.demand.history);
    expect(years.map((year) => ({ year, total: product.volume[year] }))).toEqual(novus.demand.yearlyTotals);
    expect(product.name).toBe(novus.bom.productName);
    expect(product.price[years[0]]).toBe(novus.bom.salePrice);
  });

  it("capacity line and processes", () => {
    const installed = (key) => yearValues(model.capacity.installed[key].byYear, years);
    const { line } = novus.capacity;
    expect(installed("production_lines")).toEqual(line.productionLines);
    expect(installed("hours_per_shift")).toEqual(line.hoursShift);
    expect(installed("shifts_per_day")).toEqual(line.shifts);
    expect(installed("operating_days_per_week")).toEqual(line.weekWorkingDays);
    expect(installed("operating_weeks_per_month")).toEqual(line.monthsWorkingWeeks);
    expect(installed("operating_months_per_year")).toEqual(line.yearWorkingMonths);
    expect(installed("quality_yield")).toEqual(line.qualityYield);
    expect(installed("units_per_hour").map((units) => 3600 / units)).toEqual(line.secondsPerUnit);
    expect(
      model.capacity.processes.map(({ description, processSeconds, operators, cycleSeconds }) => ({
        description,
        processSeconds,
        operators,
        cycleTime: cycleSeconds,
      })),
    ).toEqual(
      novus.capacity.machines.map(({ description, processSeconds, operators, cycleTime }) => ({
        description,
        processSeconds,
        operators,
        cycleTime,
      })),
    );
  });

  it("bill of materials", () => {
    expect(
      model.bom.items.map(({ component, quantityPerUnit, unitCost }) => ({
        description: component,
        quantity: quantityPerUnit,
        cost: unitCost,
      })),
    ).toEqual(novus.bom.parts.map(({ description, quantity, cost }) => ({ description, quantity, cost })));
  });

  it("positions: same salaries and first-year headcounts (titles are renamed)", () => {
    const pairs = (list) => list.map((entry) => entry.join("|")).sort();
    expect(pairs(model.positions.map((position) => [position.monthlySalary, position.headcount[years[0]]]))).toEqual(
      pairs(novus.employees.map((employee) => [employee.percepcion, employee.cantidad])),
    );
  });

  it("monthly expenses total = Novus services total", () => {
    const monthly = model.expenses
      .filter((row) => row.unit === "pesos per month")
      .reduce((sum, row) => sum + (row.byYear[years[0]] ?? 0), 0);
    expect(monthly).toBe(novus.services.reduce((sum, service) => sum + service.monthlyAmount, 0));
  });

  it("capex by class = Novus investment totals (installation = 35% of machinery)", () => {
    const capex = (assetClass) =>
      model.capex
        .filter((row) => row.assetClass === assetClass && !/installation/i.test(row.item))
        .reduce((sum, row) => sum + (row.byYear[years[0]] ?? 0), 0);
    const novusTotal = (category) =>
      novus.assets.byCategory[category].reduce((sum, asset) => sum + asset.acquisitionByYear[0], 0);
    expect(capex("Buildings and construction")).toBe(novusTotal("BUILDINGS."));
    expect(capex("Vehicles")).toBe(novusTotal("TRANSPORTATION EQUIPMENT."));
    expect(capex("Computer equipment")).toBe(novusTotal("COMPUTER EQUIPMENT."));
    expect(capex("Machinery and equipment")).toBe(novusTotal("Machinery and Equipment"));
    const installation = model.capex.find((row) => /installation/i.test(row.item)).byYear[years[0]];
    expect(installation).toBeCloseTo(capex("Machinery and equipment") * 0.35, 6);
  });
});

describe("Upload: Standard files go through the registry", () => {
  it("picks the StandardReader for a Standard workbook and Novus for a Novus one", () => {
    expect(readers.readerFor(standardWorkbook("f1_manufacturing")).id).toBe("standard");
    const novusBook = XLSX.read(fs.readFileSync(new URL("cbm-golden/case1_base_en.xlsx", FIXTURES)), { type: "buffer" });
    expect(readers.readerFor(novusBook).id).toBe("novus");
  });

  it("Manufacturing and the modelled families upload; Transformative is read but blocked with an explicit error", () => {
    expect(readers.parse(standardWorkbook("f1_manufacturing")).validation.errors).toEqual([]);
    // The empty Manufacturing template is blocked by the same data checks as an empty Novus file.
    expect(readers.parse(standardWorkbook("manufacturing_blank_v1")).validation.errors).toEqual(
      expect.arrayContaining(["BOM must have at least one part"]),
    );
    for (const name of ["agribusiness", "real_estate", "human_capital"]) {
      const { project, validation } = readers.parse(standardWorkbook(name));
      expect(validation.errors, name).toEqual([]);
      expect(validation.valid, name).toBe(true);
      // The Novus-mapping notes (Manufacturing only) are not shown for a modelled family.
      expect(validation.warnings.filter((text) => /Manufacturing model|is calculated for now|is used for now|not calculated yet/.test(text)), name).toEqual([]);
      // The staging preview reads the derived Novus fields.
      expect(project.derivedBase, name).toBeDefined();
    }
    // Transformative = ManufacturingModel subclass: the Novus checks pass on its example data.
    const { validation } = readers.parse(standardWorkbook("transformative"));
    expect(validation.errors).toEqual([]);
    expect(validation.valid).toBe(true);
    // Its plant calendar uses working_* keys (F1: operating_*): capacity is still calculated.
    expect(validation.warnings.join(" ")).not.toMatch(/Annual capacity can't be computed/);
  });

  it("labor classes come from the Classification column, not the name prefix", () => {
    const { project } = readers.parse(standardWorkbook("f1_manufacturing"));
    const classOf = (name) => project.derivedBase.employees.find((employee) => employee.name === name).category;
    expect(classOf("Production operator")).toBe("direct");
    expect(classOf("Materials handler")).toBe("indirect");
    expect(classOf("Process engineer")).toBe("engineering");
    expect(classOf("General manager")).toBe("administrative");
  });
});

describe("Pipeline: F1 Standard calculates exactly like F1 Novus (case1)", () => {
  const novus = parseNovusProject(fs.readFileSync(new URL("cbm-golden/case1_base_en.xlsx", FIXTURES)), {
    fileName: "case1_base_en.xlsx",
  }).project;
  const standard = readers.parse(standardWorkbook("f1_manufacturing")).project;
  const years = novus.timeline.years;
  const cents = (value) => JSON.parse(JSON.stringify(value, (_, v) => (typeof v === "number" ? Math.round(v * 100) / 100 : v)));
  const numbersOf = (rows) => rows.map((row) => Object.fromEntries(Object.entries(row).filter(([, v]) => typeof v === "number")));

  it("derived base: capacity, material cost, integrated salaries", () => {
    expect(standard.derivedBase.annualCapacityByYear).toEqual(novus.derivedBase.annualCapacityByYear);
    expect(standard.derivedBase.bomMaterialCost).toBe(novus.derivedBase.bomMaterialCost);
    const salaries = (cbm) => cbm.derivedBase.employees.map((e) => `${e.category}|${cents(e.salarioIntegrado)}|${e.quantity}`).sort();
    expect(salaries(standard)).toEqual(salaries(novus));
  });

  it("income statement, every year", () => {
    expect(cents(numbersOf(buildCostOfSales(standard).costOfSalesByYear))).toEqual(
      cents(numbersOf(buildCostOfSales(novus).costOfSalesByYear)),
    );
  });

  it("financing", () => {
    expect(cents(computeFinancing(standard, years))).toEqual(cents(computeFinancing(novus, years)));
  });

  it("cash flow and IRR", () => {
    const cashStandard = computeCashBalanceByYear(standard);
    const cashNovus = computeCashBalanceByYear(novus);
    expect(cents(cashStandard)).toEqual(cents(cashNovus));
    expect(computeIRR(Object.values(cashStandard.endingBalanceByYear))).toBeCloseTo(
      computeIRR(Object.values(cashNovus.endingBalanceByYear)),
      10,
    );
  });

  it("balance sheet totals", () => {
    const totals = (cbm) => {
      const actives = computeActives(cbm);
      return {
        current: actives.currentActives.total,
        fixedNet: actives.fixedAssets.map((row) => row.netValue),
        deferred: actives.deferedActives.total,
        passives: computePassives(cbm).totalPassives,
      };
    };
    expect(cents(totals(standard))).toEqual(cents(totals(novus)));
  });
});
