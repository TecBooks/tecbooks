/**
 * Sends game events to the room's sockets. Audiences: everyone, a team (its
 * members + the teacher), or a message built per viewer.
 * Each socket's attachment is its user: { role, userId, name, gameId, teamId }.
 */
export class Broadcaster {
  #ctx;

  constructor(ctx) {
    this.#ctx = ctx;
  }

  sockets() {
    return this.#ctx.getWebSockets();
  }

  #send(ws, data) {
    try {
      ws.send(data);
    } catch {
      console.log("Error sending to a socket");
    }
  }

  all(event, exclude) {
    const data = JSON.stringify(event);
    for (const ws of this.sockets()) if (ws !== exclude) this.#send(ws, data);
  }

  /** A team's members and the teacher. */
  team(teamId, event) {
    const data = JSON.stringify(event);
    for (const ws of this.sockets()) {
      const who = ws.deserializeAttachment();
      if (who?.role === "teacher" || who?.teamId === teamId) this.#send(ws, data);
    }
  }

  /** build(user) → event, or null to skip that socket. */
  each(build) {
    for (const ws of this.sockets()) {
      const event = build(ws.deserializeAttachment());
      if (event) this.#send(ws, JSON.stringify(event));
    }
  }

  /** Unique connected users, excluding a socket that is closing. */
  online(exclude) {
    const seen = new Map();
    for (const ws of this.sockets()) {
      if (ws === exclude) continue;
      const who = ws.deserializeAttachment();
      if (who) seen.set(`${who.role}:${who.userId}`, who);
    }
    return [...seen.values()];
  }

  /** Students' sockets follow their team (after an assignment). */
  syncTeams(assignments) {
    for (const ws of this.sockets()) {
      const user = ws.deserializeAttachment();
      if (user?.role === "student") {
        user.teamId = assignments[user.userId] ?? null;
        ws.serializeAttachment(user);
      }
    }
  }
}
