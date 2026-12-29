import { describe, it, expect, vi, beforeEach, beforeAll } from "vitest";
import { STORAGE_KEYS } from "../utils/constants/game-room.js";
import { ProjectSource } from "./ProjectSource.js";
import { RoomStore } from "./RoomStore.js";
import { GameSession } from "./GameSession.js";
import { stubWorkerGlobals } from "./testing/testRoom.js";

// D1: count how many times the room's project is built.
const d1 = vi.hoisted(() => ({ builds: 0, reads: 0 }));
vi.mock("../models/feasibility-read.model.js", () => ({
  getGameById: async (_db, id) => {
    d1.reads += 1;
    return id === 7 ? { id: 7 } : null;
  },
}));
vi.mock("../services/feasibility-model.service.js", () => ({
  buildFeasibilityModel: async () => {
    d1.builds += 1;
    return { metadata: { family: "HUMAN_CAPITAL" }, premises: {}, build: d1.builds };
  },
}));

function memoryStorage({ failPut = false } = {}) {
  const values = new Map();
  const storage = {
    values,
    get: async (key) => (values.has(key) ? structuredClone(values.get(key)) : undefined),
    put: async (key, value) => {
      if (failPut && key === STORAGE_KEYS.roomProject) throw new Error("value too large");
      values.set(key, structuredClone(value));
    },
    transaction: async (fn) => fn(storage),
  };
  return storage;
}

beforeAll(() => stubWorkerGlobals());
beforeEach(() => {
  d1.builds = 0;
  d1.reads = 0;
});

describe("ProjectSource - the room project is built from D1 once", () => {
  it("memory, then the Durable Object storage (after hibernation), never D1 again", async () => {
    const storage = memoryStorage();
    const first = new ProjectSource({}, 7, new RoomStore(storage));
    const cbm = await first.cbm();
    await first.cbm();
    await first.rules();
    expect(d1.builds).toBe(1);
    expect(storage.values.get(STORAGE_KEYS.roomProject)).toEqual({ projectGameId: 7, cbm });

    // A new instance (the object woke up from hibernation): storage, not D1.
    const woken = new ProjectSource({}, 7, new RoomStore(storage));
    expect(await woken.cbm()).toEqual(cbm);
    expect(JSON.parse(await woken.json())).toEqual(cbm);
    expect(d1.builds).toBe(1);
    expect(d1.reads).toBe(1);
  });

  it("a cache of another project is not used", async () => {
    const storage = memoryStorage();
    storage.values.set(STORAGE_KEYS.roomProject, { projectGameId: 99, cbm: { stale: true } });
    const cbm = await new ProjectSource({}, 7, new RoomStore(storage)).cbm();
    expect(cbm.stale).toBeUndefined();
    expect(d1.builds).toBe(1);
  });

  it("a project too big for one storage value still plays (memory only)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const source = new ProjectSource({}, 7, new RoomStore(memoryStorage({ failPut: true })));
    await source.cbm();
    await source.cbm();
    warn.mockRestore();
    expect(d1.builds).toBe(1);
  });
});

describe("GameSession.projectModel - players read the room cache", () => {
  function room() {
    return { env: { DB: {} }, projectSource: null, ctx: { storage: memoryStorage(), getWebSockets: () => [] } };
  }
  const request = (projectGameId) => ({ headers: new Headers({ "X-Project-Game-Id": String(projectGameId) }) });

  it("N players = one model build", async () => {
    const instance = room();
    const bodies = [];
    for (let i = 0; i < 60; i += 1) {
      const response = await new GameSession(instance).projectModel(request(7));
      expect(response.status).toBe(200);
      bodies.push(response.body);
    }
    expect(d1.builds).toBe(1);
    expect(new Set(bodies).size).toBe(1);
    expect(JSON.parse(bodies[0])).toMatchObject({ metadata: { family: "HUMAN_CAPITAL" } });
  });

  it("404 without a project", async () => {
    expect((await new GameSession(room()).projectModel(request(0))).status).toBe(404);
    expect((await new GameSession(room()).projectModel(request(8))).status).toBe(404);
  });
});
