import { GameSession } from "../GameSession.js";
import { TEACHER_COMMANDS } from "./teacherCommands.js";
import { TEAM_COMMANDS } from "./teamCommands.js";

/**
 * Routes a socket message (`{ type, payload }`) to its GameCommand. Same
 * protocol and error replies as before the refactor:
 * `{ type: "error", code, message }` to the sender only.
 */
export class CommandRouter {
  #commands = new Map();

  constructor(commands = []) {
    for (const command of commands) this.register(command);
  }

  register(command) {
    if (!command.type) throw new Error(`${command.name} has no type`);
    if (this.#commands.has(command.type)) throw new Error(`Duplicate command ${command.type}`);
    this.#commands.set(command.type, command);
  }

  get types() {
    return [...this.#commands.keys()];
  }

  async dispatch(room, ws, rawMessage) {
    const send = (data) => ws.send(JSON.stringify(data));
    const error = (message, code = "BAD_REQUEST") => send({ type: "error", code, message });

    let parsed;
    try {
      const text = typeof rawMessage === "string" ? rawMessage : new TextDecoder().decode(rawMessage);
      parsed = JSON.parse(text);
    } catch {
      return send({ type: "error", message: "Invalid JSON" });
    }

    const type = parsed?.type;
    const command = type ? this.#commands.get(type) : null;
    if (!command) return send({ type: "error", message: `Unknown event: ${type}` });

    const user = ws.deserializeAttachment() ?? null;
    const denied = command.authorize(user);
    if (denied) return error(denied.message, denied.code);

    try {
      await command.execute({
        session: new GameSession(room),
        user,
        payload: parsed.payload ?? parsed,
        reply: send,
      });
    } catch (err) {
      console.error(`[WS Error on ${type}]:`, err);
      error(err?.message || "Internal server error", "SERVER_ERROR");
    }
  }
}

/** The game room's router: every teacher and team command. */
export const gameRoomRouter = new CommandRouter([...TEACHER_COMMANDS, ...TEAM_COMMANDS]);
