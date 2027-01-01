import { describe, expect, it } from "vitest";
import { balanceHistory, computeStandings } from "./standings";

const teams = [
  { id: "t1", name: "Team 1" },
  { id: "t2", name: "Team 2" },
  { id: "t3", name: "Team 3" },
];
const roundResults = [
  {
    round: 2,
    results: {
      t1: { year: 2026, netFlow: 300, balance: 400 },
      t2: { year: 2026, netFlow: 900, balance: 400 },
      t3: { year: 2026, netFlow: 100, balance: 50 },
    },
  },
  {
    round: 1,
    results: {
      t1: { year: 2025, netFlow: -100, balance: 100 },
      t2: { year: 2025, netFlow: -700, balance: -500 },
      t3: { year: 2025, netFlow: -150, balance: -50 },
    },
  },
];

describe("game standings", () => {
  it("ranks by final balance and breaks ties with the higher IRR", () => {
    const standings = computeStandings(roundResults, teams);
    expect(standings.map((entry) => entry.name)).toEqual(["Team 1", "Team 2", "Team 3"]);
    // Team 1 and Team 2 tie on balance (400); Team 1 has IRR 200% vs ~28.6%.
    expect(standings[0].irr).toBeGreaterThan(standings[1].irr);
    expect(standings[0].netFlows).toEqual([-100, 300]);
    expect(standings.map((entry) => entry.rank)).toEqual([1, 2, 3]);
  });

  it("a team without IRR loses the tie", () => {
    const single = [{ round: 1, results: { t1: { year: 2025, netFlow: 10, balance: 10 }, t2: { year: 2025, netFlow: -5, balance: 10 } } }];
    const standings = computeStandings(single, teams);
    expect(standings[0].irr).toBeNull();
    expect(standings.every((entry) => entry.irr === null)).toBe(true);
    expect(standings).toHaveLength(2);
  });

  it("builds one chart row per closed year", () => {
    expect(balanceHistory(roundResults, teams)).toEqual([
      { round: 1, year: 2025, "Team 1": 100, "Team 2": -500, "Team 3": -50 },
      { round: 2, year: 2026, "Team 1": 400, "Team 2": 400, "Team 3": 50 },
    ]);
  });
});
