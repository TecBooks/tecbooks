import { describe, it, expect } from "vitest";
import {
  assignRandomSuppliers,
  supplierUnitCost,
} from "../../../worker/src/services/supplier-assignment.logic.js";

const suppliers = [
  { id: 1, priceLevel: 0.88 },
  { id: 2, priceLevel: 1.02 },
  { id: 3, priceLevel: 1.25 },
];

describe("supplierUnitCost", () => {
  it("is the Excel cost times the supplier's price level, in cents", () => {
    expect(supplierUnitCost(150, 1.25)).toBe(187.5);
    expect(supplierUnitCost(15, 0.88)).toBe(13.2);
  });

  it("never goes below one cent", () => {
    expect(supplierUnitCost(0.001, 0.5)).toBe(0.01);
  });
});

describe("assignRandomSuppliers", () => {
  const parts = [
    { requiredMaterialId: 10, price: 100 },
    { requiredMaterialId: 11, price: 40 },
    { requiredMaterialId: 12, price: 7 },
  ];

  it("gives every part exactly one supplier, in the same order as the BOM", () => {
    const rows = assignRandomSuppliers(parts, suppliers, () => 0);
    expect(rows.map((r) => r.requiredMaterialId)).toEqual([10, 11, 12]);
    rows.forEach((r) => expect(suppliers.map((s) => s.id)).toContain(r.supplierId));
  });

  it("prices each part with the chosen supplier's level", () => {
    // randomInt always picks index 2 → supplier 3 (price level 1.25).
    const rows = assignRandomSuppliers(parts, suppliers, () => 2);
    expect(rows).toEqual([
      { requiredMaterialId: 10, supplierId: 3, unitCost: 125 },
      { requiredMaterialId: 11, supplierId: 3, unitCost: 50 },
      { requiredMaterialId: 12, supplierId: 3, unitCost: 8.75 },
    ]);
  });

  it("spreads parts across suppliers when the draw varies", () => {
    const draws = [0, 1, 2];
    let call = 0;
    const rows = assignRandomSuppliers(parts, suppliers, () => draws[call++]);
    expect(rows.map((r) => r.supplierId)).toEqual([1, 2, 3]);
  });

  it("returns nothing when the catalog is empty", () => {
    expect(assignRandomSuppliers(parts, [], () => 0)).toEqual([]);
  });
});
