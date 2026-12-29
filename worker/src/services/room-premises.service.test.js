import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyRoomPremiseChange,
  isRatePremise,
  loadRoomPremises,
  updateRoomPremise,
} from "./room-premises.service.js";
import { STORAGE_KEYS } from "../utils/constants/game-room.js";

const data = () => ({
  years: [2026, 2027, 2028],
  premises: {
    startingMoney: 1500000,
    demandGrowth: 0.06,
    fxClose: [18.4, 18.8, 19.1],
    nationalInflation: [0.038, 0.036, 0.035],
    isr: [0.3, 0.3, 0.3],
    depreciationByCategory: { tooling: [0.1, 0.1, 0.1] },
  },
});

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  const storage = {
    get: async (key) => values.get(key),
    put: async (key, value) => { values.set(key, value); },
    transaction: async (callback) => callback(storage),
  };
  return storage;
}

test("a premise change only touches that year and keeps the source untouched", () => {
  const source = data();
  const next = applyRoomPremiseChange(source, { path: ["nationalInflation"], index: 1, value: 0.12 });
  assert.deepEqual(next.premises.nationalInflation, [0.038, 0.12, 0.035]);
  assert.deepEqual(source.premises.nationalInflation, [0.038, 0.036, 0.035]);

  const nested = applyRoomPremiseChange(source, { path: ["depreciationByCategory", "tooling"], index: 2, value: 0.2 });
  assert.deepEqual(nested.premises.depreciationByCategory.tooling, [0.1, 0.1, 0.2]);
  assert.equal(applyRoomPremiseChange(source, { path: ["startingMoney"], index: 0, value: 2e6 }).premises.startingMoney, 2e6);
});

test("rates are fractions from 0 to 1: typing 12 for 12% is rejected", () => {
  assert.equal(isRatePremise(["isr"]), true);
  assert.equal(isRatePremise(["fxClose"]), false);
  assert.throws(() => applyRoomPremiseChange(data(), { path: ["isr"], index: 0, value: 12 }), /between 0% and 100%/);
  assert.throws(() => applyRoomPremiseChange(data(), { path: ["nationalInflation"], index: 0, value: -0.01 }), /between 0% and 100%/);
  assert.equal(applyRoomPremiseChange(data(), { path: ["fxClose"], index: 0, value: 21.5 }).premises.fxClose[0], 21.5);
  assert.throws(() => applyRoomPremiseChange(data(), { path: ["fxClose"], index: 0, value: 0 }), /greater than 0/);
  assert.throws(() => applyRoomPremiseChange(data(), { path: ["startingMoney"], index: 0, value: -1 }), /negative/);
});

test("unknown premises, bad years and non-numbers are rejected", () => {
  assert.throws(() => applyRoomPremiseChange(data(), { path: ["nope"], index: 0, value: 0.1 }), /Unknown premise/);
  assert.throws(() => applyRoomPremiseChange(data(), { path: ["isr"], index: 3, value: 0.1 }), /Invalid premise year/);
  assert.throws(() => applyRoomPremiseChange(data(), { path: ["startingMoney"], index: 1, value: 1 }), /single value/);
  assert.throws(() => applyRoomPremiseChange(data(), { path: ["isr"], index: 0, value: "0.1" }), /must be numbers/);
  assert.throws(() => applyRoomPremiseChange(data(), { path: ["__proto__"], index: 0, value: 0.1 }), /Unknown premise/);
});

test("edits are saved in the room, not in the project", async () => {
  const storage = memoryStorage({ [STORAGE_KEYS.roomPremises]: { projectGameId: 5, data: data() } });
  const database = { prepare: () => { throw new Error("D1 must not be touched"); } };

  await updateRoomPremise(storage, { path: ["isr"], index: 2, value: 0.35 });
  const loaded = await loadRoomPremises(storage, database, 5);
  assert.deepEqual(loaded.premises.isr, [0.3, 0.3, 0.35]);
});
