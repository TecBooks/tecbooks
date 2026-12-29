import { DEFAULT_RISK_PREMIUM } from "../../../src/utils/constants/game.js";
import { STORAGE_KEYS } from "../utils/constants/game-room.js";
// Room setting: the risk premium added to the market rate and inflation to get
// the MARR (TREMA) every team's NPV / IRR comparison uses. It has no source
// field in the workbook, so the teacher sets it for the whole room.
// Stored as a fraction (0.1 = 10%). Default matches the Cash Flows tab.


export function parseRiskPremium(value) {
  const parsed = typeof value === "number" ? value : Number.NaN;
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1) {
    throw new Error("The risk premium must be between 0% and 100%");
  }
  return Math.round(parsed * 10000) / 10000;
}

export async function getRiskPremium(storage) {
  const stored = await storage.get(STORAGE_KEYS.riskPremium);
  return Number.isFinite(stored) ? stored : DEFAULT_RISK_PREMIUM;
}
