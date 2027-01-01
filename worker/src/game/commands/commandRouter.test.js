import { describe, it, expect, vi } from "vitest";
import { CommandRouter, gameRoomRouter } from "./CommandRouter.js";
import { TeacherCommand, TeamCommand } from "./GameCommand.js";

/** The protocol before the refactor (routes/ws.gameroom.routes.js) + the Standard edits. */
const TEACHER_TYPES = [
  "start_game",
  "assign_student",
  "set_team_changes",
  "action",
  "update_premise",
  "pause_round",
  "resume_round",
  "end_round",
  "schedule_game_end",
  "set_risk_premium",
];
const TEAM_TYPES = [
  "choose_team",
  "team_ready",
  "employees_get",
  "employee_create",
  "employee_update",
  "employee_delete",
  "suppliers_get",
  "supplier_change",
  "buy_production_line",
  "update_production_line",
  "standard_edits_get",
  "standard_edit",
  "standard_edits_reset",
];

function socket(user) {
  const sent = [];
  return {
    sent,
    send: (data) => sent.push(JSON.parse(data)),
    deserializeAttachment: () => user,
  };
}

describe("CommandRouter", () => {
  it("registers every websocket message of the game room once", () => {
    expect([...gameRoomRouter.types].sort()).toEqual([...TEACHER_TYPES, ...TEAM_TYPES].sort());
  });

  it("rejects invalid JSON and unknown events", async () => {
    const ws = socket({ role: "teacher", userId: "t1" });
    await gameRoomRouter.dispatch({}, ws, "{not json");
    await gameRoomRouter.dispatch({}, ws, JSON.stringify({ type: "fly" }));
    await gameRoomRouter.dispatch({}, ws, new TextEncoder().encode("[]"));
    expect(ws.sent).toEqual([
      { type: "error", message: "Invalid JSON" },
      { type: "error", message: "Unknown event: fly" },
      { type: "error", message: "Unknown event: undefined" },
    ]);
  });

  it.each(TEACHER_TYPES)("%s: students get FORBIDEN, as before", async (type) => {
    const ws = socket({ role: "student", userId: "s1" });
    await gameRoomRouter.dispatch({}, ws, JSON.stringify({ type }));
    expect(ws.sent).toEqual([{ type: "error", code: "FORBIDEN", message: "Only teacher can perform this action" }]);
  });

  it.each(TEAM_TYPES)("%s: a socket that has not joined gets UNAUTHORIZED", async (type) => {
    const ws = socket(null);
    await gameRoomRouter.dispatch({}, ws, JSON.stringify({ type }));
    expect(ws.sent).toEqual([{ type: "error", code: "UNAUTHORIZED", message: "Unauthorized: join the game first" }]);
  });

  it("passes the payload (or the whole message) and replies to the sender; errors become SERVER_ERROR", async () => {
    const seen = [];
    class Echo extends TeamCommand {
      static type = "echo";
      static async execute({ payload, reply, user }) {
        seen.push(payload);
        reply({ type: "echoed", by: user.userId });
      }
    }
    class Boom extends TeacherCommand {
      static type = "boom";
      static async execute() {
        throw new Error("kaput");
      }
    }
    const router = new CommandRouter([Echo, Boom]);
    const ws = socket({ role: "teacher", userId: "t1" });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const room = { ctx: { storage: {}, getWebSockets: () => [] } };
    await router.dispatch(room, ws, JSON.stringify({ type: "echo", payload: { a: 1 } }));
    await router.dispatch(room, ws, JSON.stringify({ type: "echo", b: 2 }));
    await router.dispatch(room, ws, JSON.stringify({ type: "boom" }));
    log.mockRestore();
    expect(seen).toEqual([{ a: 1 }, { type: "echo", b: 2 }]);
    expect(ws.sent).toEqual([
      { type: "echoed", by: "t1" },
      { type: "echoed", by: "t1" },
      { type: "error", code: "SERVER_ERROR", message: "kaput" },
    ]);
  });

  it("refuses commands without a type and duplicates", () => {
    class NoType extends TeamCommand {}
    class Twice extends TeamCommand {
      static type = "twice";
    }
    expect(() => new CommandRouter([NoType])).toThrow(/has no type/);
    expect(() => new CommandRouter([Twice, Twice])).toThrow(/Duplicate command twice/);
  });
});
