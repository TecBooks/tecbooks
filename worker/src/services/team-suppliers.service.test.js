import { test } from "node:test";
import assert from "node:assert/strict";
import {
  changeTeamSupplier,
  partCostsFor,
  seedTeamSuppliers,
  teamSupplierView,
} from "./team-suppliers.service.js";

const setup = {
  parts: [
    { requiredMaterialId: 11, code: "A", description: "Frame", quantity: 2, excelCost: 100 },
    { requiredMaterialId: 12, code: "B", description: "Wheel", quantity: 4, excelCost: 10 },
  ],
  suppliers: [
    { id: 1, name: "Cheap", city: "Pune", country: "India", latitude: 1, longitude: 2, priceLevel: 0.5 },
    { id: 2, name: "Dear", city: "Stuttgart", country: "Germany", latitude: 3, longitude: 4, priceLevel: 2 },
  ],
};
const teams = [{ id: "team-1" }, { id: "team-2" }];

test("seeds one supplier per part for every team", () => {
  const seeded = seedTeamSuppliers(teams, setup, () => 0);
  assert.deepEqual(Object.keys(seeded), ["team-1", "team-2"]);
  assert.deepEqual(seeded["team-1"][11], { supplierId: 1, unitCost: 50 });
  assert.deepEqual(seeded["team-1"][12], { supplierId: 1, unitCost: 5 });
});

test("changing a supplier reprices only that part", () => {
  const start = seedTeamSuppliers(teams, setup, () => 0)["team-1"];
  const next = changeTeamSupplier(start, setup, 11, 2);
  assert.deepEqual(next[11], { supplierId: 2, unitCost: 200 });
  assert.deepEqual(next[12], start[12]);
  assert.deepEqual(partCostsFor(next), { 11: 200, 12: 5 });
});

test("rejects parts and suppliers that are not in the room", () => {
  assert.throws(() => changeTeamSupplier({}, setup, 99, 1), /not in the project's BOM/);
  assert.throws(() => changeTeamSupplier({}, setup, 11, 99), /from the list/);
});

test("view shows each part's supplier and the material cost per unit", () => {
  const view = teamSupplierView(setup, { 11: { supplierId: 2, unitCost: 200 } });
  assert.equal(view.parts[0].supplierName, "Dear");
  assert.equal(view.parts[1].supplierId, null);
  // 2 x 200 (chosen) + 4 x 10 (no supplier yet: Excel cost)
  assert.equal(view.materialCostPerUnit, 440);
});
