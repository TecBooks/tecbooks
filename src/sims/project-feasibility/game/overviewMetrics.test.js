import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { parseNovusProject } from "../parse/parseNovusProject.js";
import { applyTeamDecisions, yearNetCashFlow } from "./teamDecisions.js";
import { netFlowChartRows, overviewMetrics } from "./overviewMetrics.js";
import { computeCashBalanceByYear } from "../costTable/cashFlowCalculations.js";
import { computeIRR } from "@/utils/dashboard/financialEvaluation";

let model;

beforeAll(() => {
  const { project } = parseNovusProject(readFileSync("public/official-input-template.xlsx"));
  model = applyTeamDecisions(project);
});

describe("game overview metrics", () => {
  it("uses the same yearly net flow as the round close and the same IRR as the Cash Flows tab", () => {
    const metrics = overviewMetrics(model);
    expect(metrics.netFlowByYear[1]).toEqual(yearNetCashFlow(model, 1));
    expect(metrics.irr).toBe(computeIRR(Object.values(computeCashBalanceByYear(model).endingBalanceByYear)));
    expect(Number.isFinite(metrics.npv)).toBe(true);
    expect(metrics.marr).toBeGreaterThan(0);
  });

  it("the room's risk premium moves MARR and NPV, not IRR", () => {
    const base = overviewMetrics(model);
    const higher = overviewMetrics(model, 0.25);
    expect(higher.marr).toBeCloseTo(base.marr + 0.15, 10);
    expect(higher.irr).toBe(base.irr);
    expect(higher.npv).not.toBe(base.npv);
  });

  it("chart: closed years are real results, later years are projected from the current balance", () => {
    const metrics = {
      netFlowByYear: [
        { year: 2025, netFlow: -100 },
        { year: 2026, netFlow: 40 },
        { year: 2027, netFlow: 60 },
      ],
    };
    const rows = netFlowChartRows(metrics, [{ year: 2025, netFlow: -90, balance: 910 }], 910);
    expect(rows).toEqual([
      { year: 2025, closedFlow: -90, projectedFlow: null, balance: 910, closed: true },
      { year: 2026, closedFlow: null, projectedFlow: 40, balance: 950, closed: false },
      { year: 2027, closedFlow: null, projectedFlow: 60, balance: 1010, closed: false },
    ]);
  });
});
