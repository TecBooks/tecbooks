import { test } from "node:test";
import assert from "node:assert/strict";
import {
  gameEndReached,
  nextAlarmAt,
  pauseRound,
  resumeRound,
  scheduleGameEnd,
  setTeamReady,
} from "./round-control.service.js";

const running = {
  status: "running",
  currentRound: 2,
  totalRounds: 4,
  timeRoundSeconds: 600,
  endsAt: 100_000,
  readyTeams: [],
};

test("pause keeps the time left and resume restarts from it", () => {
  const paused = pauseRound({ ...running, gameEndsAt: 400_000 }, 40_000);
  assert.equal(paused.status, "paused");
  assert.equal(paused.pausedRemainingMs, 60_000);
  assert.equal(paused.gameEndPausedRemainingMs, 360_000);
  assert.equal(nextAlarmAt(paused), null);

  const resumed = resumeRound(paused, 1_000_000);
  assert.equal(resumed.status, "running");
  assert.equal(resumed.endsAt, 1_060_000);
  assert.equal(resumed.gameEndsAt, 1_360_000);
  assert.throws(() => resumeRound(resumed, 0));
  assert.throws(() => pauseRound(paused, 0));
});

test("a scheduled game end comes first when it is before the round end", () => {
  const scheduled = scheduleGameEnd(running, 10_000, 1);
  assert.equal(scheduled.gameEndsAt, 70_000);
  assert.equal(nextAlarmAt(scheduled), 70_000);
  assert.equal(gameEndReached(scheduled, 69_999), false);
  assert.equal(gameEndReached(scheduled, 70_000), true);

  const later = scheduleGameEnd(running, 10_000, 30);
  assert.equal(nextAlarmAt(later), running.endsAt);

  const cancelled = scheduleGameEnd(scheduled, 20_000, null);
  assert.equal(cancelled.gameEndsAt, null);
  assert.throws(() => scheduleGameEnd(running, 0, -5));
  assert.throws(() => scheduleGameEnd({ status: "game_over" }, 0, 5));
});

test("teams mark and unmark themselves ready", () => {
  const ready = setTeamReady(setTeamReady(running, "team-1", true), "team-1", true);
  assert.deepEqual(ready.readyTeams, ["team-1"]);
  assert.deepEqual(setTeamReady(ready, "team-1", false).readyTeams, []);
  assert.throws(() => setTeamReady(running, "team-1", "yes"));
});
