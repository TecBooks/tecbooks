import assert from "node:assert/strict";
import test from "node:test";
import { buyProductionLine, updateProductionLine } from "./ws.game.controller.js";
import { createProductionTeamState } from "../config/production-lines.config.js";

function createRoom(startingBalance = 150) {
  const values = new Map([
    ["gameState", { status: "running" }],
    [
      "productionState",
      {
        machines: [
          {
            id: 7,
            name: "Machine 7",
            purchaseCost: 100,
            processSeconds: 90,
            cycleTime: 120,
          },
        ],
        productionPayroll: 1200,
        monthlyServices: 300,
        teams: {
          "team-1": createProductionTeamState(startingBalance),
          "team-2": createProductionTeamState(startingBalance),
        },
      },
    ],
  ]);
  const sockets = [
    { teamId: "team-1", messages: [] },
    { teamId: "team-1", messages: [] },
    { teamId: "team-2", messages: [] },
  ].map((attachment) => ({
    ...attachment,
    deserializeAttachment: () => ({ role: "student", teamId: attachment.teamId }),
    send(message) {
      this.messages.push(JSON.parse(message));
    },
  }));
  const room = {
    ctx: {
      storage: {
        transaction: (callback) =>
          callback({
            get: async (key) => values.get(key),
            put: async (key, value) => values.set(key, value),
          }),
      },
      getWebSockets: () => sockets,
    },
  };
  return { room, sockets, values };
}

test("buying a machine debits only its team and broadcasts to all its members", async () => {
  const { room, sockets, values } = createRoom();

  await buyProductionLine({
    room,
    user: { role: "student", teamId: "team-1" },
    payload: { lineId: 2, machineId: 7 },
  });

  const state = values.get("productionState");
  assert.equal(state.teams["team-1"].balance, 50);
  assert.equal(state.teams["team-2"].balance, 150);
  assert.equal(state.teams["team-1"].lines[1].machineName, "Machine 7");
  assert.equal(state.teams["team-1"].lines[1].secondsPerUnit, 120);
  assert.equal(sockets[0].messages[0].team.balance, 50);
  assert.equal(sockets[1].messages.length, 1);
  assert.equal(sockets[2].messages.length, 0);
});

test("field edits are shared with teammates and reject unaffordable purchases", async () => {
  const { room, sockets, values } = createRoom(50);

  await assert.rejects(
    buyProductionLine({
      room,
      user: { role: "student", teamId: "team-1" },
      payload: { lineId: 2, machineId: 7 },
    }),
    /not have enough money/,
  );

  await updateProductionLine({
    room,
    user: { role: "student", teamId: "team-1" },
    payload: { lineId: 1, field: "hoursShift", value: 8 },
  });

  const state = values.get("productionState");
  assert.equal(state.teams["team-1"].lines[0].hoursShift, 8);
  assert.equal(state.teams["team-2"].lines[0].hoursShift, 7.5);
  assert.equal(sockets[0].messages.at(-1).team.lines[0].hoursShift, 8);
  assert.equal(sockets[0].messages.at(-1).team.lines[0].monthlyOperatingCost, 1600);
  assert.equal(sockets[1].messages.length, 1);
  assert.equal(sockets[2].messages.length, 0);
});

test("teachers cannot buy or edit a team's production", async () => {
  const { room, values } = createRoom();
  const user = { role: "teacher", teamId: "team-1" };

  await assert.rejects(
    buyProductionLine({
      room,
      user,
      payload: { teamId: "team-1", lineId: 2, machineId: 7 },
    }),
    /Only students can change/,
  );
  await assert.rejects(
    updateProductionLine({
      room,
      user,
      payload: {
        teamId: "team-1",
        lineId: 1,
        field: "hoursShift",
        value: 8,
      },
    }),
    /Only students can change/,
  );

  assert.equal(values.get("productionState").teams["team-1"].balance, 150);
  assert.equal(
    values.get("productionState").teams["team-1"].lines[0].hoursShift,
    7.5,
  );
});
