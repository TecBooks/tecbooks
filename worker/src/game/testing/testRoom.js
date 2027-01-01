// Test doubles for the game room classes (vitest only): a Durable Object with
// in-memory storage, fake sockets and the room project loaded from a fixture
// instead of D1.
import { ProjectSource } from "../ProjectSource.js";
import { gameRoomRouter } from "../commands/CommandRouter.js";
import { GameSession } from "../GameSession.js";
import { STORAGE_KEYS } from "../../utils/constants/game-room.js";

export const PROJECT_GAME_ID = 7;

/**
 * The room project from a CBM (no D1). Hands out the same object every time,
 * like the real room cache, so a test catches anything that mutates it.
 */
export class FixtureSource extends ProjectSource {
  #base;

  constructor(cbm, projectGameId = PROJECT_GAME_ID) {
    super(null, projectGameId);
    this.#base = cbm;
  }

  async cbm() {
    return this.#base;
  }
}

export class FakeSocket {
  #attachment = null;

  constructor() {
    this.messages = [];
    this.open = true;
  }

  send(data) {
    this.messages.push(JSON.parse(data));
  }

  serializeAttachment(value) {
    this.#attachment = structuredClone(value);
  }

  deserializeAttachment() {
    return this.#attachment ? { ...this.#attachment } : null;
  }

  close() {
    this.open = false;
  }

  last(type) {
    return this.messages.filter((message) => message.type === type).at(-1);
  }

  all(type) {
    return this.messages.filter((message) => message.type === type);
  }
}

/** Storage that hands out copies, like the Durable Object's. */
function createStorage(initial) {
  const values = new Map(Object.entries(initial ?? {}).map(([key, value]) => [key, structuredClone(value)]));
  const storage = {
    alarm: null,
    values,
    get: async (key) => (values.has(key) ? structuredClone(values.get(key)) : undefined),
    put: async (key, value) => {
      values.set(key, structuredClone(value));
    },
    transaction: async (fn) => fn(storage),
    setAlarm: async (at) => {
      storage.alarm = at;
    },
    deleteAlarm: async () => {
      storage.alarm = null;
    },
  };
  return storage;
}

/** Storage a Novus room needs from D1 (premises, supplier catalog, payroll). */
export function novusSeed(cbm) {
  return {
    [STORAGE_KEYS.roomPremises]: {
      projectGameId: PROJECT_GAME_ID,
      data: { years: cbm.timeline.years, premises: cbm.premises },
    },
    [STORAGE_KEYS.supplierSetup]: {
      parts: cbm.bom.parts.map((part) => ({
        requiredMaterialId: part.requiredMaterialId,
        code: part.id,
        description: part.description,
        quantity: part.quantity,
        excelCost: part.cost,
      })),
      suppliers: [{ id: 50, name: "Cheap Co", priceLevel: 0.5, qualityYield: 0.9 }],
    },
  };
}

/**
 * A GameRoom double. `cbm`: the room project; `storage`: initial keys.
 * `join(user)` connects a socket the way GameRoom.fetch does.
 */
export function createTestRoom({ cbm, storage = {}, teams = 2 } = {}) {
  const sockets = [];
  const room = {
    env: { DB: null },
    closingRound: false,
    projectSource: cbm ? new FixtureSource(cbm) : null,
    ctx: {
      storage: createStorage(storage),
      getWebSockets: () => sockets.filter((socket) => socket.open),
      acceptWebSocket: (socket) => sockets.push(socket),
    },
  };

  async function join({ role, userId, name }) {
    const server = new FakeSocket();
    globalThis.WebSocketPair = function WebSocketPair() {
      return { 0: new FakeSocket(), 1: server };
    };
    const headers = new Headers({
      "X-Game-Id": "1",
      "X-Num-Teams": String(teams),
      "X-Role": role,
      "X-User-Id": String(userId),
      "X-Name": name ?? String(userId),
      ...(cbm
        ? {
            "X-Program-Id": "3",
            "X-Program-Name": "Program",
            "X-Project-Id": "4",
            "X-Project-Name": "Project",
            "X-Project-Game-Id": String(PROJECT_GAME_ID),
          }
        : {}),
    });
    const response = await new GameSession(room).connect({ headers });
    if (response.status !== 101) throw new Error(`connect failed: ${response.status}`);
    return server;
  }

  /** Sends a message as this socket's user (the GameRoom.webSocketMessage path). */
  const send = (socket, type, payload) => gameRoomRouter.dispatch(room, socket, JSON.stringify({ type, payload }));

  return { room, sockets, join, send, storage: room.ctx.storage, session: () => new GameSession(room) };
}

/** Node's Response rejects 101 (the runtime's accepts it with a webSocket). */
export function stubWorkerGlobals() {
  globalThis.Response = class TestResponse {
    constructor(body, init = {}) {
      this.body = body;
      this.status = init.status ?? 200;
      this.webSocket = init.webSocket;
    }
  };
}
