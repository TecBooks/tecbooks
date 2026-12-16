import { DurableObject } from "cloudflare:workers";
import {
  broadcastPresence,
  endRound,
} from "../controllers/ws.game.controller.js";
import { connectSocket } from "../controllers/ws.socket.controller.js";
import { router } from "../routes/ws.gameroom.routes";
import { HEARTBEAT_PING, HEARTBEAT_PONG } from "../../../src/utils/constants/realtime.js";

// Heartbeat: the client sends HEARTBEAT_PING every interval (useGameSocket.js).
// The runtime answers HEARTBEAT_PONG itself without waking the object, so
// heartbeats cost no duration and don't break hibernation.

export class GameRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(
      // eslint-disable-next-line no-undef
      new WebSocketRequestResponsePair(HEARTBEAT_PING, HEARTBEAT_PONG),
    );
  }

  async fetch(request) {
    // Internal route used by the HTTP API to push an event to every socket of
    // the game (e.g. a supplier change). Only the worker can reach a Durable
    // Object through its binding, so this is not a public endpoint.
    if (request.method === "POST" && new URL(request.url).pathname === "/broadcast") {
      this.broadcast(await request.json());
      return new Response(null, { status: 204 });
    }
    return connectSocket(this, request);
  }

  async alarm() {
    await endRound({ room: this });
  }

  async webSocketMessage(ws, message) {
    await router.dispatch(this, ws, message);
  }

  async webSocketClose(ws, code) {
    try {
      ws.close(code, "closing");
    } catch {
      console.error("Error closing websocket");
    } // some codes (1005/1006) can't be echoed back
    await broadcastPresence({ room: this, exclude: ws });
  }

  async webSocketError(ws) {
    await broadcastPresence({ room: this, exclude: ws });
  }

  // Unique connected users, excluding a socket that is closing
  online(exclude) {
    const seen = new Map();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude) continue;
      const who = ws.deserializeAttachment();
      if (who) seen.set(`${who.role}:${who.userId}`, who);
    }
    return [...seen.values()];
  }

  broadcast(obj, exclude) {
    const data = JSON.stringify(obj);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude) continue;
      try {
        ws.send(data);
      } catch {
        console.log("Error broadcasting to a socket");
      }
    }
  }
}
