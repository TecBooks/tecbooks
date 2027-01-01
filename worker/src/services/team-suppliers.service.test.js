import { test } from "node:test";
import assert from "node:assert/strict";
import {
  changeTeamSupplier,
  partCostsFor,
  seedTeamSuppliers,
  teamSupplierView,
} from "./team-suppliers.service.js";
import { PROJECT_SUPPLIER_ID } from "../utils/constants/game-room.js";

const setup = {
  parts: [
    { requiredMaterialId: 11, code: "A", description: "Frame", quantity: 2, excelCost: 100 },
    { requiredMaterialId: 12, code: "B", description: "Wheel", quantity: 4, excelCost: 10 },
  ],
  suppliers: [
    { id: 1, name: "Cheap", city: "Pune", country: "India", latitude: 1, longitude: 2, priceLevel: 0.5, qualityYield: 0.8 },
    { id: 2, name: "Dear", city: "Stuttgart", country: "Germany", latitude: 3, longitude: 4, priceLevel: 2, qualityYield: 1 },
  ],
};
const teams = [{ id: "team-1" }, { id: "team-2" }];

test("every team starts on the project supplier: Excel cost, 100% quality", () => {
  const seeded = seedTeamSuppliers(teams, setup);
  assert.deepEqual(Object.keys(seeded), ["team-1", "team-2"]);
  assert.deepEqual(seeded["team-1"][11], { supplierId: PROJECT_SUPPLIER_ID, unitCost: 100, qualityYield: 1 });
  assert.deepEqual(seeded["team-2"][12], { supplierId: PROJECT_SUPPLIER_ID, unitCost: 10, qualityYield: 1 });
  // So the game starts on the project's own numbers (no change vs the calculator).
  assert.deepEqual(partCostsFor(seeded["team-1"]), { 11: 100, 12: 10 });
  const view = teamSupplierView(setup, seeded["team-1"]);
  assert.equal(view.parts[0].supplierName, "Project supplier");
  assert.equal(view.suppliers[0].id, PROJECT_SUPPLIER_ID);
  assert.equal(view.materialCostPerUnit, 2 * 100 + 4 * 10);
});

test("changing a supplier reprices only that part, and the project supplier can be chosen back", () => {
  const start = seedTeamSuppliers(teams, setup)["team-1"];
  let next = changeTeamSupplier(start, setup, 12, 1);
  next = changeTeamSupplier(next, setup, 11, 2);
  assert.deepEqual(next[11], { supplierId: 2, unitCost: 200, qualityYield: 1 });
  assert.deepEqual(next[12], { supplierId: 1, unitCost: 5, qualityYield: 0.8 });
  // The model pays per good unit: 5 / 0.8 = 6.25 (scrap included).
  assert.deepEqual(partCostsFor(next), { 11: 200, 12: 6.25 });
  assert.deepEqual(changeTeamSupplier(next, setup, 11, PROJECT_SUPPLIER_ID)[11], start[11]);
  assert.throws(() => changeTeamSupplier(next, setup, 11, null), /from the list/);
  // Rooms seeded before quality yields existed count as 100%.
  assert.deepEqual(partCostsFor({ 11: { supplierId: 1, unitCost: 50 } }), { 11: 50 });
});

test("rejects parts and suppliers that are not in the room", () => {
  assert.throws(() => changeTeamSupplier({}, setup, 99, 1), /not in the project's BOM/);
  assert.throws(() => changeTeamSupplier({}, setup, 11, 99), /from the list/);
});

test("view shows each part's supplier and the material cost per unit", () => {
  const view = teamSupplierView(setup, { 11: { supplierId: 2, unitCost: 200, qualityYield: 1 } });
  assert.equal(view.parts[0].supplierName, "Dear");
  assert.equal(view.parts[0].goodUnitCost, 200);
  assert.equal(view.parts[1].supplierId, null);
  // 2 x 200 (chosen) + 4 x 10 (no supplier yet: Excel cost)
  assert.equal(view.materialCostPerUnit, 440);
});

test("cost per good unit pays for the scrap", () => {
  const view = teamSupplierView(setup, { 11: { supplierId: 1, unitCost: 50, qualityYield: 0.8 } });
  assert.equal(view.parts[0].unitCost, 50);
  assert.equal(view.parts[0].goodUnitCost, 62.5);
  // 2 x 62.5 + 4 x 10
  assert.equal(view.materialCostPerUnit, 165);
});
