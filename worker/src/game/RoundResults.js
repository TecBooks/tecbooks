/**
 * Closed rounds (`roundResults`): [{ round, results: { [teamId]: { year,
 * netFlow, balance } } }]. Each team sees only its own results until the game
 * is over; the teacher sees every team.
 */
export class RoundResults {
  #rounds;

  constructor(rounds) {
    this.#rounds = rounds ?? [];
  }

  get rounds() {
    return this.#rounds;
  }

  record(round, results) {
    return new RoundResults([...this.#rounds, { round, results }]);
  }

  /** What one viewer may see of one round's results. */
  static visibleTo(results, { role, teamId }, gameOver = false) {
    if (role === "teacher" || gameOver) return results;
    return teamId && results[teamId] ? { [teamId]: results[teamId] } : {};
  }

  visibleTo(viewer, gameOver = false) {
    return this.#rounds.map(({ round, results }) => ({
      round,
      results: RoundResults.visibleTo(results, viewer, gameOver),
    }));
  }
}
