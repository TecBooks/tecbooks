import fs from "fs";
import * as XLSX from "xlsx";
import { describe, it, expect } from "vitest";
import { StandardReader } from "../readers/StandardReader.js";
import { feasibilityModelFor } from "../model.js";
import { applyDerivedBase } from "../../model/applyDerivedBase.js";
import { TransformativeModel } from "./TransformativeModel.js";
import { ManufacturingModel } from "./ManufacturingModel.js";

/**
 * The Transformative template's Operaciones sheet documents its formulas but
 * has no cached results, so there is no workbook oracle: these tests check
 * the model against the example data the template states (Investment,
 * Expenses, Bill of Materials notes) and against the Operaciones formulas
 * worked by hand.
 */

const FIXTURE = new URL("../../../../test-fixtures/standard/transformative.xlsx", import.meta.url);

function readCbm(edit = () => {}) {
  const workbook = XLSX.read(fs.readFileSync(FIXTURE), { type: "buffer" });
  const { project } = new StandardReader().read(workbook, { fileName: "transformative.xlsx" });
  const cbm = JSON.parse(JSON.stringify(project));
  edit(cbm.standard.sheets);
  applyDerivedBase(cbm);
  return cbm;
}

const tableOf = (sheets, sheet, title) => sheets[sheet].tables.find((table) => table.title === title);
const close = (actual, expected) => expect(actual).toBeCloseTo(expected, 6);

describe("TransformativeModel (ManufacturingModel subclass)", () => {
  const cbm = readCbm();
  const model = feasibilityModelFor(cbm);
  const years = model.years;

  it("is the Transformative family's model and inherits Manufacturing", () => {
    expect(model).toBeInstanceOf(TransformativeModel);
    expect(model).toBeInstanceOf(ManufacturingModel);
  });

  it("production: Demand volume and price, quality yield, BOM cost with yield × inflation (op_07/op_08)", () => {
    const production = model.production();
    expect(production.purchaseOrders[2025]).toBe(16000);
    expect(production.purchaseOrders[2026]).toBe(84881);
    expect(production.qualityYield[2025]).toBe(0.8);
    expect(production.qualityYield[2027]).toBe(0.9);
    close(production.salesPricePerUnit[2026], 7961.8);
    // Bill of Materials note: material cost per unit 6,121.03 (yield 1).
    close(production.materialCostPerUnit[2025], 6121.03);
    const inflation2026 = cbm.premises.nationalInflation[1];
    close(production.materialCostPerUnit[2026], 6121.03 * (1 + inflation2026));
  });

  it("investment: assets 15,770,350, civil works 35% of machinery, a year of expenses 5,316,000 (op_20..op_22)", () => {
    expect(model.civilWorksRate).toBe(0.35);
    const { investment, total } = model.initialInvestment();
    expect(investment.buildings + investment.machines + investment.transport + investment.compute).toBe(15770350);
    expect(investment.civilWork).toBe(8060000 * 0.35);
    expect(Object.values(model.monthlyServicesExpense())[0] * 12).toBe(5316000);
    close(total, 15770350 + 8060000 * 0.35 + investment.employeeExpenses);
  });

  it("routing: bottleneck sets the capacity, utilization and hours (op_02..op_06, op_09, op_10)", () => {
    const routing = model.routing();
    expect(routing.processes).toHaveLength(16);
    // Work orders = sales ÷ quality yield.
    close(routing.workOrders.at(2025), 16000 / 0.8);
    // 2025: efficiency 40/420 → the slowest process takes 420 s (template note).
    close(routing.bottleneckTime.at(2025), 420);
    close(routing.bottleneckTime.at(2026), 40);
    // 7.5 h × 2 shifts × 1 line × 5 days × 4 weeks × 12 months = 3,600 h.
    close(routing.calendarHours.at(2025), 3600);
    close(routing.capacity.at(2025), (3600 / 420) * 3600);
    close(routing.utilization.at(2025), 20000 / ((3600 / 420) * 3600));
    const sum = (field, index) => routing.processes.reduce((total, process) => total + process[field].atIndex(index), 0);
    close(routing.machineHours.at(2026), (routing.workOrders.at(2026) * sum("effective", 1)) / 3600);
    close(routing.directLaborHours.at(2026), (routing.workOrders.at(2026) * sum("labor", 1)) / 3600);
    expect(Object.values(routing.bottleneck).every(Boolean)).toBe(true);
  });

  it("no overhead amounts entered: cost of sales keeps the Novus indirect % of sales", () => {
    expect(model.overhead().entered).toBe(false);
    const row = model.incomeStatement().costOfSalesByYear[0];
    close(row.indirectMaterials, row.netSales * cbm.premises.indirectProductCostPct[0]);
  });

  it("unit production cost = cost of sales ÷ work orders (op_18)", () => {
    const { unitCost } = model.operationsStatements();
    const row = model.incomeStatement().costOfSalesByYear[1];
    close(unitCost.at("tp_unit_cost", 2026), row.totalCostOfSales / model.routing().workOrders.at(2026));
    expect(unitCost.years).toEqual(years);
  });
});

describe("TransformativeModel · inputs a user adds", () => {
  it("overhead amounts: rate = amount ÷ base, absorbed replaces the indirect % (op_11/op_12)", () => {
    const cbm = readCbm((sheets) => {
      const table = tableOf(sheets, "Industry", "Manufacturing overhead by year");
      for (const row of table.rows) {
        if (row.key === "moh_plant_electricity") table.years.forEach((year) => (row.byYear[year] = 120000));
        if (row.key === "moh_indirect_materials") table.years.forEach((year) => (row.byYear[year] = 50000));
      }
    });
    const model = feasibilityModelFor(cbm);
    const overhead = model.overhead();
    const routing = model.routing();
    expect(overhead.entered).toBe(true);
    const electricity = overhead.items.find((item) => item.key === "moh_plant_electricity");
    expect(electricity.baseLabel).toBe("Machine hours");
    close(electricity.rate.at(2026), 120000 / routing.machineHours.at(2026));
    const materials = overhead.items.find((item) => item.key === "moh_indirect_materials");
    expect(materials.baseLabel).toBe("Units produced");
    close(materials.rate.at(2026), 50000 / routing.workOrders.at(2026));
    const row = model.incomeStatement().costOfSalesByYear.find((candidate) => candidate.year === 2026);
    close(row.indirectMaterials, 170000);
    expect(model.operationsStatements().overhead.at("tp_overhead_absorbed", 2026)).toBeCloseTo(170000, 6);
  });

  it("a routing by product row is not dropped silently: it is a warning", () => {
    const cbm = readCbm((sheets) => {
      const table = tableOf(sheets, "Industry", "Production routing by product");
      table.rows.push({ row: 99, key: "route_1", cells: { process: "op_001", product: "Military Drone" }, byYear: {} });
    });
    expect(feasibilityModelFor(cbm).warnings.join(" ")).toMatch(/Production routing by product/);
  });

  it("a second product: units add up, price and material cost are volume-weighted", () => {
    const cbm = readCbm((sheets) => {
      const demand = sheets.Demand.tables;
      const products = demand.find((table) => table.title === "Products and services");
      products.rows.push({ row: 98, key: "mini_drone", cells: { product: "Mini Drone", "sales unit": "unit" }, byYear: {} });
      const volume = demand.find((table) => table.title === "Sales volume by year");
      const price = demand.find((table) => table.title === "Sales price by year");
      const every = (value) => Object.fromEntries(volume.years.map((year) => [year, value]));
      volume.rows.push({ row: 97, key: "volume_mini_drone", cells: { item: "Mini Drone" }, byYear: every(4000) });
      price.rows.push({ row: 96, key: "price_mini_drone", cells: { item: "Mini Drone" }, byYear: every(1000) });
      const bom = tableOf(sheets, "Bill of Materials", "Bill of materials");
      bom.rows.push({ row: 95, key: "mini_frame", cells: { product: "Mini Drone", component: "Frame", "quantity per unit": 2, "unit cost": 100, yield: 0.5 }, byYear: {} });
    });
    const production = feasibilityModelFor(cbm).production();
    expect(production.purchaseOrders[2025]).toBe(20000);
    close(production.salesPricePerUnit[2025], (16000 * 7700 + 4000 * 1000) / 20000);
    close(production.materialCostPerUnit[2025], (16000 * 6121.03 + 4000 * ((2 * 100) / 0.5)) / 20000);
  });

  it("another currency: Standard amounts × currencyRate like the Novus fields", () => {
    const cbm = readCbm();
    cbm.currencyRate = 0.05;
    const production = feasibilityModelFor(cbm).production();
    close(production.salesPricePerUnit[2025], 7700 * 0.05);
    close(production.materialCostPerUnit[2025], 6121.03 * 0.05);
  });
});
