import { test } from "node:test";
import assert from "node:assert/strict";
import { getRiskPremium, parseRiskPremium } from "./risk-premium.service.js";
import { DEFAULT_RISK_PREMIUM } from "../../../src/utils/constants/game.js";

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return { get: async (key) => data.get(key) };
}

test("risk premium accepts fractions from 0 to 1", () => {
  assert.equal(parseRiskPremium(0), 0);
  assert.equal(parseRiskPremium(0.125), 0.125);
  assert.equal(parseRiskPremium(1), 1);
  for (const invalid of [-0.01, 1.01, "0.1", null, undefined, Number.NaN, Infinity]) {
    assert.throws(() => parseRiskPremium(invalid), /between 0% and 100%/);
  }
});

test("room without a stored risk premium uses the default", async () => {
  assert.equal(await getRiskPremium(memoryStorage()), DEFAULT_RISK_PREMIUM);
  assert.equal(await getRiskPremium(memoryStorage({ riskPremium: 0.05 })), 0.05);
});
