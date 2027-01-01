/** Who may send a command. */
export const CommandRole = Object.freeze({
  ANY: "any", // any connected user (teacher or student)
  TEACHER: "teacher",
});

/**
 * One websocket message type (`{ type, payload }`) of a game room.
 * Subclasses set `static type` and implement `execute`.
 * `execute({ session, user, payload, reply })` may call reply(event) to
 * answer only the sender; everything else goes through the session.
 */
export class GameCommand {
  static type = null;
  static role = CommandRole.ANY;

  /** null if allowed, else { message, code } (same texts as before the refactor). */
  static authorize(user) {
    if (this.role === CommandRole.TEACHER && user?.role !== "teacher") {
      return { message: "Only teacher can perform this action", code: "FORBIDEN" };
    }
    if (!user) return { message: "Unauthorized: join the game first", code: "UNAUTHORIZED" };
    return null;
  }

  // eslint-disable-next-line no-unused-vars
  static async execute(context) {
    throw new Error(`${this.name} has no execute()`);
  }
}

/** Commands only the room's teacher sends. */
export class TeacherCommand extends GameCommand {
  static role = CommandRole.TEACHER;
}

/** Commands a team member sends (the teacher may read any team). */
export class TeamCommand extends GameCommand {
  static role = CommandRole.ANY;
}
