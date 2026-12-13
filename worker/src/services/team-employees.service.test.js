import assert from "node:assert/strict";
import test from "node:test";
import {
  createEmployee,
  deleteEmployee,
  sanitizeEmployee,
  seedTeamEmployees,
  updateEmployee,
} from "./team-employees.service.js";

const operator = {
  name: "MOD operación",
  type: "operacion",
  percepcion: 12000,
  cantidad: 23,
  imss: 0.03,
  infonavit: 0.2,
  valesDespensa: 0.13,
  primaVacacional: 0.28846,
  aguinaldo: 0.07,
  fondoAhorro: 0.02,
  comedor: 0.16,
};

test("gives every team its own copy of the project payroll", () => {
  let next = 0;
  const seeded = seedTeamEmployees(
    [{ id: "team-1" }, { id: "team-2" }],
    [operator, { ...operator, name: "", isr: undefined }],
    () => `e${++next}`,
  );
  assert.deepEqual(Object.keys(seeded), ["team-1", "team-2"]);
  assert.equal(seeded["team-1"].length, 2);
  assert.notEqual(seeded["team-1"][0].id, seeded["team-2"][0].id);
  assert.equal(seeded["team-1"][1].name, "Employee");
  assert.equal(seeded["team-1"][0].isr, 0);
  seeded["team-1"][0].percepcion = 1;
  assert.equal(seeded["team-2"][0].percepcion, 12000);
});

test("creates, updates and deletes a position", () => {
  let list = createEmployee([], operator, "a");
  list = createEmployee(list, { name: "IM Ingeniero", percepcion: "21000", cantidad: "1" }, "b");
  assert.equal(list.length, 2);
  assert.equal(list[1].percepcion, 21000);

  list = updateEmployee(list, "a", { cantidad: 25, percepcion: 13000 });
  assert.equal(list[0].cantidad, 25);
  assert.equal(list[0].percepcion, 13000);
  assert.equal(list[0].imss, 0.03, "fields not sent keep their value");

  list = deleteEmployee(list, "b");
  assert.deepEqual(list.map((employee) => employee.id), ["a"]);
});

test("project positions can't be removed: deleting one leaves it at 1 person", () => {
  let next = 0;
  let list = seedTeamEmployees([{ id: "t" }], [operator, { ...operator, name: "Empty row", cantidad: 0 }], () => `e${++next}`).t;
  assert.equal(list[0].fromProject, true);
  list = deleteEmployee(list, "e1");
  assert.equal(list.length, 2);
  assert.equal(list[0].cantidad, 1);
  assert.throws(() => deleteEmployee(list, "e1"), /already at 1 person/);
  assert.throws(() => updateEmployee(list, "e1", { cantidad: 0 }), /at least 1 person/);
  // An uploaded row with 0 people can still be edited without raising it...
  assert.equal(updateEmployee(list, "e2", { percepcion: 15000 })[1].cantidad, 0);
  // ...and the flag survives edits.
  assert.equal(updateEmployee(list, "e1", { cantidad: 3 })[0].fromProject, true);
  // Rooms seeded before the flag: every position counts as a project position.
  assert.equal(deleteEmployee([{ id: "old", ...operator }], "old")[0].cantidad, 1);
});

test("positions the team added can be deleted, but need at least 1 person", () => {
  const list = createEmployee([], { name: "IM Ingeniero", percepcion: 21000, cantidad: 2 }, "x");
  assert.equal(list[0].fromProject, false);
  assert.deepEqual(deleteEmployee(list, "x"), []);
  assert.throws(() => createEmployee([], { name: "Nobody", cantidad: 0 }, "y"), /at least 1 person/);
});

test("rejects invalid positions with a clear message", () => {
  assert.throws(() => sanitizeEmployee({ ...operator, name: "  " }), /Name is required/);
  assert.throws(() => sanitizeEmployee({ ...operator, percepcion: -1 }), /Salary must be a number of 0 or more/);
  assert.throws(() => sanitizeEmployee({ ...operator, cantidad: 1.5 }), /Quantity must be a whole number/);
  assert.throws(() => sanitizeEmployee({ ...operator, imss: "abc" }), /imss must be a number/);
  assert.throws(() => updateEmployee([], "missing", operator), /Employee not found/);
  assert.throws(() => deleteEmployee([], "missing"), /Employee not found/);
});
