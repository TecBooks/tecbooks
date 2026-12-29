import { DurableObject } from "cloudflare:workers";
import { GameSession } from "../game/GameSession.js";
import { Broadcaster } from "../game/Broadcaster.js";
import { gameRoomRouter } from "../game/commands/CommandRouter.js";
import { HEARTBEAT_PING, HEARTBEAT_PONG } from "../../../src/utils/constants/realtime.js";

// Heartbeat: the client sends HEARTBEAT_PING every interval (useGameSocket.js).
// The runtime answers HEARTBEAT_PONG itself without waking the object, so
// heartbeats cost no duration and don't break hibernation.

/**
 * One game room. Holds no game logic: each event builds a GameSession over
 * this object's storage and sockets (src/game/). Instance fields shared by
 * the sessions of one instance: `closingRound` (a round close in progress)
 * and `projectSource` (the room project's CBM, read once).
 */
export class GameRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.closingRound = false;
    this.projectSource = null;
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
    // Internal: the room project's CBM for GET /api/games/rooms/:code/model
    // (token already checked by the worker), served from this room's cache.
    if (request.method === "GET" && new URL(request.url).pathname === "/model") {
      return new GameSession(this).projectModel(request);
    }
    return new GameSession(this).connect(request);
  }

  async alarm() {
    await new GameSession(this).endRound();
  }

  async webSocketMessage(ws, message) {
    await gameRoomRouter.dispatch(this, ws, message);
  }

  async webSocketClose(ws, code) {
    try {
      ws.close(code, "closing");
    } catch {
      console.error("Error closing websocket");
    } // some codes (1005/1006) can't be echoed back
    await new GameSession(this).presence(ws);
  }

  async webSocketError(ws) {
    await new GameSession(this).presence(ws);
  }

  broadcast(event, exclude) {
    new Broadcaster(this.ctx).all(event, exclude);
  }
}
