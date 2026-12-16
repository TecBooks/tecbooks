import assert from "node:assert/strict";
import test from "node:test";
import {
  buyProductionLine,
  updateProductionLine,
  updateTeamEmployee,
} from "./ws.game.controller.js";
import { createProductionTeamState } from "../config/production-lines.config.js";
import { lineCrew } from "../../../src/sims/project-feasibility/game/productionLines.js";

// Project: 2 lines, 4 operators + 2 supervisors (2 + 1 per line).
const operator = { name: "DL Operator", cantidad: 4, percepcion: 1000 };
const supervisor = { name: "DL Supervisor", cantidad: 2, percepcion: 2000 };
const manager = { name: "Plant Manager", type: "Administration", cantidad: 1, percepcion: 5000 };
const crew = lineCrew([operator, supervisor, manager], 2);
// One month of the new line's crew: 2 x 1000 + 1 x 2000, plus 400,000.
const LINE_COST = 404_000;

function createRoom(startingBalance = 500_000) {
  const setup = { lineCount: 2, secondsPerUnit: 900 };
  const payroll = () => [
    { id: "op", fromProject: true, ...operator },
    { id: "sup", fromProject: true, ...supervisor },
    { id: "mgr", fromProject: true, ...manager },
  ];
  const values = new Map([
    ["gameState", { status: "running" }],
    [
      "productionState",
      {
        version: 2,
        crew,
        teams: {
          "team-1": createProductionTeamState(startingBalance, setup),
          "team-2": createProductionTeamState(startingBalance, setup),
        },
      },
    ],
    ["teamEmployees", { "team-1": payroll(), "team-2": payroll() }],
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
  const storage = {
    get: async (key) => values.get(key),
    transaction: (callback) =>
      callback({
        get: async (key) => values.get(key),
        put: async (key, value) => values.set(key, value),
      }),
  };
  const room = { ctx: { storage, getWebSockets: () => sockets } };
  return { room, sockets, values };
}

const student = { role: "student", teamId: "team-1" };

test("teams start with the project's lines open", () => {
  const { values } = createRoom();
  const lines = values.get("productionState").teams["team-1"].lines;
  assert.deepEqual(lines.map((line) => line.open), [true, true, false]);
  assert.equal(lines[0].secondsPerUnit, 900);
});

test("opening a line pays one month of its crew + 400,000 and hires the crew", async () => {
  const { room, sockets, values } = createRoom();

  await buyProductionLine({ room, user: student, payload: { lineId: 3 } });

  const state = values.get("productionState");
  assert.equal(state.teams["team-1"].balance, 500_000 - LINE_COST);
  assert.equal(state.teams["team-2"].balance, 500_000);
  assert.equal(state.teams["team-1"].lines[2].open, true);
  const payroll = values.get("teamEmployees")["team-1"];
  assert.equal(payroll.find((employee) => employee.id === "op").cantidad, 6);
  assert.equal(payroll.find((employee) => employee.id === "sup").cantidad, 3);
  assert.equal(payroll.find((employee) => employee.id === "mgr").cantidad, 1);
  assert.equal(values.get("teamEmployees")["team-2"][0].cantidad, 4);
  const types = sockets[0].messages.map((message) => message.type);
  assert.deepEqual(types, ["production_updated", "team_employees"]);
  assert.equal(sockets[2].messages.length, 0);
});

test("lines open in order and only with enough money", async () => {
  const { room, values } = createRoom(LINE_COST - 1);
  await assert.rejects(
    buyProductionLine({ room, user: student, payload: { lineId: 3 } }),
    /not have enough money/,
  );
  await assert.rejects(
    buyProductionLine({ room, user: student, payload: { lineId: 2 } }),
    /opened in order/,
  );
  assert.equal(values.get("productionState").teams["team-1"].balance, LINE_COST - 1);
  assert.equal(values.get("teamEmployees")["team-1"][0].cantidad, 4);
});

test("direct staff can't drop below half of what the open lines need", async () => {
  const { room, values } = createRoom();
  // 2 lines need 6 direct people; the minimum is 3.
  await updateTeamEmployee({ room, user: student, payload: { id: "op", employee: { cantidad: 1 } } });
  assert.equal(values.get("teamEmployees")["team-1"][0].cantidad, 1);
  await assert.rejects(
    updateTeamEmployee({ room, user: student, payload: { id: "sup", employee: { cantidad: 1 } } }),
    /at least 3 direct-labor people/,
  );
  // Other positions are not limited by the lines.
  await updateTeamEmployee({ room, user: student, payload: { id: "mgr", employee: { cantidad: 1 } } });
});

test("schedule edits are shared with teammates", async () => {
  const { room, sockets, values } = createRoom();

  await updateProductionLine({
    room,
    user: student,
    payload: { lineId: 1, field: "hoursShift", value: 8 },
  });

  const state = values.get("productionState");
  assert.equal(state.teams["team-1"].lines[0].hoursShift, 8);
  assert.equal(state.teams["team-2"].lines[0].hoursShift, 7.5);
  assert.equal(sockets[0].messages.at(-1).team.lines[0].hoursShift, 8);
  assert.equal(sockets[1].messages.length, 1);
  assert.equal(sockets[2].messages.length, 0);
  await assert.rejects(
    updateProductionLine({ room, user: student, payload: { lineId: 1, field: "secondsPerUnit", value: 1 } }),
    /cannot be changed/,
  );
});

test("teachers cannot buy or edit a team's production", async () => {
  const { room, values } = createRoom();
  const user = { role: "teacher", teamId: "team-1" };

  await assert.rejects(
    buyProductionLine({ room, user, payload: { teamId: "team-1", lineId: 3 } }),
    /Only students can change/,
  );
  await assert.rejects(
    updateProductionLine({
      room,
      user,
      payload: { teamId: "team-1", lineId: 1, field: "hoursShift", value: 8 },
    }),
    /Only students can change/,
  );
  assert.equal(values.get("productionState").teams["team-1"].balance, 500_000);
});
