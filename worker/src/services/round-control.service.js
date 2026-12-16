import { MAX_GAME_END_MINUTES } from "../../../src/utils/constants/game.js";
// Teacher round controls and team readiness for a running game. Pure functions
// over the DO `gameState`; the controller persists the result, sets the alarm
// (nextAlarmAt) and broadcasts roundStateMessage.
//
// gameState fields used here:
//   status            "running" | "paused" | "game_over"
//   endsAt            ms, end of the current round (running only)
//   pausedRemainingMs ms left in the round when it was paused (paused only)
//   gameEndsAt        ms, when the teacher scheduled the whole game to end
//   gameEndPausedRemainingMs  ms left to that end while paused
//   readyTeams        team ids that marked themselves ready this round


export function pauseRound(state, now) {
  if (state?.status !== "running") throw new Error("Only a running round can be paused");
  const { endsAt, gameEndsAt, ...rest } = state;
  return {
    ...rest,
    status: "paused",
    pausedRemainingMs: Math.max(0, endsAt - now),
    gameEndPausedRemainingMs: gameEndsAt ? Math.max(0, gameEndsAt - now) : null,
  };
}

export function resumeRound(state, now) {
  if (state?.status !== "paused") throw new Error("The round is not paused");
  const { pausedRemainingMs, gameEndPausedRemainingMs, ...rest } = state;
  return {
    ...rest,
    status: "running",
    endsAt: now + (pausedRemainingMs ?? 0),
    gameEndsAt: gameEndPausedRemainingMs == null ? null : now + gameEndPausedRemainingMs,
  };
}

// minutes = null cancels a scheduled end. 0 is handled by the caller (end now).
export function scheduleGameEnd(state, now, minutes) {
  if (state?.status !== "running" && state?.status !== "paused") {
    throw new Error("The game is not running");
  }
  if (minutes === null) {
    return { ...state, gameEndsAt: null, gameEndPausedRemainingMs: null };
  }
  if (!Number.isFinite(minutes) || minutes <= 0 || minutes > MAX_GAME_END_MINUTES) {
    throw new Error(`Choose between 1 and ${MAX_GAME_END_MINUTES} minutes`);
  }
  const ms = Math.round(minutes * 60_000);
  return state.status === "paused"
    ? { ...state, gameEndsAt: null, gameEndPausedRemainingMs: ms }
    : { ...state, gameEndsAt: now + ms, gameEndPausedRemainingMs: null };
}

export function setTeamReady(state, teamId, ready) {
  if (state?.status !== "running" && state?.status !== "paused") {
    throw new Error("The game is not running");
  }
  if (typeof ready !== "boolean") throw new Error("Ready must be true or false");
  const current = new Set(state.readyTeams ?? []);
  if (ready) current.add(teamId);
  else current.delete(teamId);
  return { ...state, readyTeams: [...current] };
}

// The DO has one alarm: the round end or the scheduled game end, whichever is first.
export function nextAlarmAt(state) {
  if (state?.status !== "running") return null;
  return state.gameEndsAt ? Math.min(state.endsAt, state.gameEndsAt) : state.endsAt;
}

export function gameEndReached(state, now) {
  return state?.status === "running" && Boolean(state.gameEndsAt) && state.gameEndsAt <= now;
}

// One message for every round change (start, pause, resume, ready, scheduled end).
export function roundStateMessage(state, now, type = "round_state") {
  return {
    type,
    status: state.status,
    currentRound: state.currentRound,
    totalRounds: state.totalRounds,
    timeRoundSeconds: state.timeRoundSeconds,
    endsAt: state.endsAt ?? null,
    pausedRemainingMs: state.pausedRemainingMs ?? null,
    gameEndsAt: state.gameEndsAt ?? null,
    gameEndPausedRemainingMs: state.gameEndPausedRemainingMs ?? null,
    readyTeams: state.readyTeams ?? [],
    serverNow: now,
  };
}
