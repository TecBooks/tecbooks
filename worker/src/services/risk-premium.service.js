// Room setting: the risk premium added to the market rate and inflation to get
// the MARR (TREMA) every team's NPV / IRR comparison uses. It has no source
// field in the workbook, so the teacher sets it for the whole room.
// Stored as a fraction (0.1 = 10%). Default matches the Cash Flows tab.

export const DEFAULT_RISK_PREMIUM = 0.1;
export const RISK_PREMIUM_STORAGE_KEY = "riskPremium";

export function parseRiskPremium(value) {
  const parsed = typeof value === "number" ? value : Number.NaN;
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1) {
    throw new Error("The risk premium must be between 0% and 100%");
  }
  return Math.round(parsed * 10000) / 10000;
}

export async function getRiskPremium(storage) {
  const stored = await storage.get(RISK_PREMIUM_STORAGE_KEY);
  return Number.isFinite(stored) ? stored : DEFAULT_RISK_PREMIUM;
}
