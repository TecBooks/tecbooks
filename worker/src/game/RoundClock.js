import {
  gameEndReached,
  nextAlarmAt,
  pauseRound,
  resumeRound,
  roundStateMessage,
  scheduleGameEnd,
  setTeamReady,
} from "../services/round-control.service.js";

/** Status of a game room (`gameState.status`; no state yet = lobby). */
export const GameStatus = Object.freeze({
  LOBBY: "lobby",
  RUNNING: "running",
  PAUSED: "paused",
  GAME_OVER: "game_over",
});

/**
 * The room's rounds and timers (`gameState`): current / total rounds, the
 * round end, a scheduled game end, pause, and the teams ready this round.
 * Immutable: every change returns a new clock. The rules are the pure
 * functions of services/round-control.service.js.
 */
export class RoundClock {
  #state;

  constructor(state) {
    this.#state = state ?? null;
  }

  /** Round 1 of a new game. */
  static start({ timeRoundSeconds, totalRounds }, now) {
    return new RoundClock({
      status: GameStatus.RUNNING,
      currentRound: 1,
      totalRounds,
      timeRoundSeconds,
      endsAt: now + timeRoundSeconds * 1000,
      gameEndsAt: null,
      readyTeams: [],
    });
  }

  get state() {
    return this.#state;
  }

  get status() {
    return this.#state?.status ?? GameStatus.LOBBY;
  }

  get currentRound() {
    return this.#state?.currentRound;
  }

  get totalRounds() {
    return this.#state?.totalRounds;
  }

  isLobby() {
    return this.status === GameStatus.LOBBY;
  }

  isRunning() {
    return this.status === GameStatus.RUNNING;
  }

  isPlaying() {
    return this.status === GameStatus.RUNNING || this.status === GameStatus.PAUSED;
  }

  isOver() {
    return this.status === GameStatus.GAME_OVER;
  }

  isLastRound() {
    return this.currentRound >= this.totalRounds;
  }

  /** The round's time is up. */
  expired(now) {
    return this.#state.endsAt <= now;
  }

  gameEndReached(now) {
    return gameEndReached(this.#state, now);
  }

  /** The one alarm: round end or scheduled game end, whichever is first (null = none). */
  nextAlarmAt() {
    return nextAlarmAt(this.#state);
  }

  /** Team decisions are frozen while paused and after the game. */
  assertDecisionsOpen() {
    if (this.status === GameStatus.PAUSED) throw new Error("The round is paused");
    if (this.status === GameStatus.GAME_OVER) throw new Error("The game is over");
  }

  pause(now) {
    return new RoundClock(pauseRound(this.#state, now));
  }

  resume(now) {
    return new RoundClock(resumeRound(this.#state, now));
  }

  scheduleGameEnd(now, minutes) {
    return new RoundClock(scheduleGameEnd(this.#state, now, minutes));
  }

  setTeamReady(teamId, ready) {
    return new RoundClock(setTeamReady(this.#state, teamId, ready));
  }

  /** The next round starts now. */
  advance(now) {
    return new RoundClock({
      ...this.#state,
      currentRound: this.#state.currentRound + 1,
      endsAt: now + this.#state.timeRoundSeconds * 1000,
      readyTeams: [],
    });
  }

  finish() {
    return new RoundClock({ ...this.#state, status: GameStatus.GAME_OVER });
  }

  toMessage(now, type = "round_state") {
    return roundStateMessage(this.#state, now, type);
  }
}
