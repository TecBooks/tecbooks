import { describe, expect, it } from "vitest";
import {
  diffPremises,
  gameEndNotification,
  premisesNotification,
  riskPremiumNotification,
  roundClosedNotification,
} from "./gameNotifications";

const years = [2026, 2027, 2028, 2029];
const metrics = (flows, npv, irr = 0.2, marr = 0.2) => ({
  netFlowByYear: flows.map((netFlow, index) => ({ year: years[index], netFlow })),
  npv,
  irr,
  marr,
});

describe("diffPremises", () => {
  it("lists only the cells that changed", () => {
    const before = { isr: [0.3, 0.3], startingMoney: 1e6, depreciationByCategory: { tooling: [0.1, 0.1] } };
    const after = { isr: [0.3, 0.35], startingMoney: 1e6, depreciationByCategory: { tooling: [0.1, 0.2] } };
    expect(diffPremises(before, after)).toEqual([
      { path: ["isr"], index: 1, from: 0.3, to: 0.35 },
      { path: ["depreciationByCategory", "tooling"], index: 1, from: 0.1, to: 0.2 },
    ]);
    expect(diffPremises(before, before)).toEqual([]);
    expect(diffPremises(null, after)).toEqual([]);
  });
});

describe("premisesNotification: only news that moves the team's numbers", () => {
  const before = metrics([-1e6, 2e6, 3e6, 4e6], 5e6, 0.25);

  it("tells what changed and what it did to the team", () => {
    const after = metrics([-1e6, 1.8e6, 2.7e6, 3.6e6], 4.4e6, 0.22);
    const notice = premisesNotification({
      changes: [{ path: ["isr"], index: 1, from: 0.3, to: 0.35 }],
      years,
      yearIndex: 1,
      before,
      after,
    });
    expect(notice.severity).toBe("warning");
    expect(notice.title).toBe("The teacher changed a premise");
    expect(notice.lines).toEqual(["Income tax (ISR) 2027: 30% → 35%"]);
    expect(notice.effects).toEqual(["Net cash flow 2027: −MX$200,000", "NPV: −MX$600,000", "IRR: 25.0% → 22.0%"]);
  });

  it("drops changes to years that already closed", () => {
    const after = metrics([-0.5e6, 2e6, 3e6, 4e6], 5.4e6);
    expect(premisesNotification({ changes: [{ path: ["isr"], index: 0, from: 0.3, to: 0 }], years, yearIndex: 1, before, after })).toBeNull();
  });

  it("drops changes that don't move the team's numbers", () => {
    expect(premisesNotification({ changes: [{ path: ["impac"], index: 2, from: 0, to: 0.01 }], years, yearIndex: 1, before, after: before })).toBeNull();
  });

  it("merges several edits and caps the list", () => {
    const after = metrics([-1e6, 2.5e6, 3e6, 4e6], 5.5e6);
    const changes = [2, 3].flatMap((index) => ["isr", "ptu", "nationalInflation"].map((key) => ({ path: [key], index, from: 0.1, to: 0.05 })));
    const notice = premisesNotification({ changes, years, yearIndex: 1, before, after });
    expect(notice.title).toBe("The teacher changed 6 premises");
    expect(notice.severity).toBe("success");
    expect(notice.lines).toHaveLength(5);
    expect(notice.lines.at(-1)).toBe("…and 2 more");
  });
});

describe("other notices", () => {
  it("risk premium: MARR and NPV", () => {
    const notice = riskPremiumNotification({ from: 0.1, to: 0.12, before: metrics([0], 5e6, 0.3, 0.208), after: metrics([0], 4e6, 0.3, 0.228) });
    expect(notice.lines[0]).toBe("Risk premium: 10.0% → 12.0%");
    expect(notice.effects).toEqual(["MARR: 20.8% → 22.8%", "NPV: −MX$1,000,000"]);
    expect(riskPremiumNotification({ from: 0.1, to: 0.1 })).toBeNull();
  });

  it("closed year and game end", () => {
    const closed = roundClosedNotification({ result: { year: 2026, netFlow: -12197345.6, balance: -11197345.6 }, nextYear: 2027 });
    expect(closed.title).toBe("Year 2026 closed: you lost money");
    expect(closed.severity).toBe("error");
    expect(closed.lines).toEqual([
      { label: "Your net cash flow", value: "−MX$12,197,346", amount: -12197345.6 },
      { label: "Team balance", value: "-MX$11,197,346", amount: -11197345.6 },
      "Now playing 2027.",
    ]);
    const won = roundClosedNotification({ result: { year: 2027, netFlow: 5e6, balance: -6e6 } });
    expect(won.title).toBe("Year 2027 closed: you made money");
    expect(won.severity).toBe("success");
    expect(gameEndNotification({ secondsLeft: 299 }).lines[0]).toBe("The teacher will end the game in about 5 minutes.");
    expect(gameEndNotification({ cancelled: true }).title).toBe("Game end cancelled");
  });
});
