import { computeIRR } from "@/utils/dashboard/financialEvaluation";

// Final ranking of a game from its closed rounds
// (roundResults: [{ round, results: { [teamId]: { year, netFlow, balance } } }]).
// Winner = highest final balance; a tie goes to the higher IRR. IRR is the
// shared computeIRR over the team's net cash flow of every closed year
// (null when it has no sign change, e.g. a single closed year).
export function computeStandings(roundResults, teams) {
  const rounds = [...(roundResults ?? [])].sort((a, b) => a.round - b.round);
  const nameOf = (teamId) => teams?.find((team) => team.id === teamId)?.name ?? teamId;
  const byTeam = new Map();

  for (const { results } of rounds) {
    for (const [teamId, result] of Object.entries(results ?? {})) {
      const entry = byTeam.get(teamId) ?? { teamId, name: nameOf(teamId), netFlows: [], balance: 0 };
      entry.netFlows.push(result.netFlow);
      entry.balance = result.balance;
      byTeam.set(teamId, entry);
    }
  }

  return [...byTeam.values()]
    .map((entry) => ({ ...entry, irr: computeIRR(entry.netFlows) }))
    .sort((a, b) => b.balance - a.balance || (b.irr ?? -Infinity) - (a.irr ?? -Infinity))
    .map((entry, index) => ({ ...entry, rank: index + 1 }));
}

// Line chart rows: one per closed year, one balance key per team name.
export function balanceHistory(roundResults, teams) {
  const nameOf = (teamId) => teams?.find((team) => team.id === teamId)?.name ?? teamId;
  return [...(roundResults ?? [])]
    .sort((a, b) => a.round - b.round)
    .map(({ round, results }) => {
      const row = { round, year: Object.values(results ?? {})[0]?.year ?? round };
      for (const [teamId, result] of Object.entries(results ?? {})) row[nameOf(teamId)] = result.balance;
      return row;
    });
}
