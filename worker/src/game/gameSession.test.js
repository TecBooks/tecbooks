import fs from "fs";
import * as XLSX from "xlsx";
import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import { parseNovusProject } from "../../../src/sims/project-feasibility/parse/parseNovusProject.js";
import { StandardReader } from "../../../src/sims/project-feasibility/domain/readers/StandardReader.js";
import { TeamScenario } from "../../../src/sims/project-feasibility/domain/game/TeamScenario.js";
import { editKey } from "../../../src/sims/project-feasibility/standard/standardEdits.js";
import { lineCrew } from "../../../src/sims/project-feasibility/game/productionLines.js";
import { createProductionTeamState } from "../config/production-lines.config.js";
import { STORAGE_KEYS } from "../utils/constants/game-room.js";
import { createTestRoom, novusSeed, PROJECT_GAME_ID, stubWorkerGlobals } from "./testing/testRoom.js";

// D1 calls of the session, replaced by the fixture project.
const d1 = vi.hoisted(() => ({ employees: [], closedRooms: [] }));
vi.mock("../services/game-room.service.js", () => ({
  getCurrentGameForTeacher: async () => ({ timeRoundSeconds: 600, totalRounds: 4 }),
  closeGameRoom: async (_env, gameId) => {
    d1.closedRooms.push(gameId);
  },
}));
vi.mock("../services/team-employees.service.js", async (importOriginal) => ({
  ...(await importOriginal()),
  listProjectEmployees: async () => d1.employees,
}));

const FIXTURES = "src/test-fixtures/standard/";

function withMaterialIds(cbm) {
  cbm.bom.parts = (cbm.bom?.parts ?? []).map((part, index) => ({ ...part, requiredMaterialId: index + 1 }));
  return cbm;
}

function novusCbm() {
  return withMaterialIds(parseNovusProject(fs.readFileSync("public/official-input-template.xlsx")).project);
}

function standardCbm(name) {
  const workbook = XLSX.read(fs.readFileSync(`${FIXTURES}${name}.xlsx`), { type: "buffer" });
  return new StandardReader().read(workbook, { fileName: `${name}.xlsx` }).project;
}

/** Edits multiplying every number of the sheet's yearly table whose title matches. */
function scaledTable(cbm, sheetPattern, titlePattern, factor) {
  for (const [sheet, { tables }] of Object.entries(cbm.standard.sheets)) {
    if (!sheetPattern.test(sheet)) continue;
    for (const [tableIndex, table] of tables.entries()) {
      if (!titlePattern.test(table.title) || !table.years.length) continue;
      const edits = {};
      table.rows.forEach((row, rowIndex) => {
        for (const year of table.years) {
          if (typeof row.byYear?.[year] === "number") edits[editKey(sheet, tableIndex, rowIndex, year)] = row.byYear[year] * factor;
        }
      });
      return edits;
    }
  }
  throw new Error("table not found");
}

function riskPremiumEdit(cbm, value) {
  for (const [sheet, { tables }] of Object.entries(cbm.standard.sheets)) {
    if (!/^premises$/i.test(sheet)) continue;
    for (const [tableIndex, table] of tables.entries()) {
      const rowIndex = table.rows.findIndex((row) => row.key === "risk_premium");
      if (rowIndex >= 0) return [editKey(sheet, tableIndex, rowIndex, table.years[0]), value];
    }
  }
  throw new Error("no risk_premium row");
}

beforeAll(() => stubWorkerGlobals());
beforeEach(() => {
  d1.closedRooms = [];
});

// --- Novus production rules (ported from ws.game.controller.test.js) -------

describe("Novus production lines and payroll", () => {
  const operator = { name: "DL Operator", cantidad: 4, percepcion: 1000 };
  const supervisor = { name: "DL Supervisor", cantidad: 2, percepcion: 2000 };
  const manager = { name: "Plant Manager", type: "Administration", cantidad: 1, percepcion: 5000 };
  const crew = lineCrew([operator, supervisor, manager], 2);
  // One month of the new line's crew: 2 x 1000 + 1 x 2000, plus 400,000.
  const LINE_COST = 404_000;
  const student = { role: "student", userId: "s1", teamId: "team-1" };

  function productionRoom(startingBalance = 500_000) {
    const setup = { lineCount: 2, secondsPerUnit: 900 };
    const payroll = () => [
      { id: "op", fromProject: true, ...operator },
      { id: "sup", fromProject: true, ...supervisor },
      { id: "mgr", fromProject: true, ...manager },
    ];
    const test = createTestRoom({
      storage: {
        [STORAGE_KEYS.projectGameId]: PROJECT_GAME_ID,
        [STORAGE_KEYS.gameRules]: { projectGameId: PROJECT_GAME_ID, rules: { kind: "novus", payroll: true, suppliers: true, productionLines: true } },
        [STORAGE_KEYS.gameState]: { status: "running" },
        [STORAGE_KEYS.productionState]: {
          version: 2,
          crew,
          teams: {
            "team-1": createProductionTeamState(startingBalance, setup),
            "team-2": createProductionTeamState(startingBalance, setup),
          },
        },
        [STORAGE_KEYS.teamEmployees]: { "team-1": payroll(), "team-2": payroll() },
      },
    });
    const sockets = ["team-1", "team-1", "team-2"].map((teamId, index) => {
      const socket = { messages: [], open: true, send(data) { this.messages.push(JSON.parse(data)); }, deserializeAttachment: () => ({ role: "student", userId: `u${index}`, teamId }) };
      test.sockets.push(socket);
      return socket;
    });
    return { ...test, values: test.storage.values, teamSockets: sockets };
  }

  it("teams start with the project's lines open", () => {
    const { values } = productionRoom();
    const lines = values.get(STORAGE_KEYS.productionState).teams["team-1"].lines;
    expect(lines.map((line) => line.open)).toEqual([true, true, false]);
    expect(lines[0].secondsPerUnit).toBe(900);
  });

  it("opening a line pays one month of its crew + 400,000 and hires the crew", async () => {
    const { session, values, teamSockets } = productionRoom();
    await session().buyProductionLine(student, 3);
    const state = values.get(STORAGE_KEYS.productionState);
    expect(state.teams["team-1"].balance).toBe(500_000 - LINE_COST);
    expect(state.teams["team-2"].balance).toBe(500_000);
    expect(state.teams["team-1"].lines[2].open).toBe(true);
    const payroll = values.get(STORAGE_KEYS.teamEmployees)["team-1"];
    expect(payroll.find((employee) => employee.id === "op").cantidad).toBe(6);
    expect(payroll.find((employee) => employee.id === "sup").cantidad).toBe(3);
    expect(payroll.find((employee) => employee.id === "mgr").cantidad).toBe(1);
    expect(values.get(STORAGE_KEYS.teamEmployees)["team-2"][0].cantidad).toBe(4);
    expect(teamSockets[0].messages.map((message) => message.type)).toEqual(["production_updated", "team_employees"]);
    expect(teamSockets[2].messages).toHaveLength(0);
  });

  it("lines open in order and only with enough money", async () => {
    const { session, values } = productionRoom(LINE_COST - 1);
    await expect(session().buyProductionLine(student, 3)).rejects.toThrow(/not have enough money/);
    await expect(session().buyProductionLine(student, 2)).rejects.toThrow(/opened in order/);
    expect(values.get(STORAGE_KEYS.productionState).teams["team-1"].balance).toBe(LINE_COST - 1);
    expect(values.get(STORAGE_KEYS.teamEmployees)["team-1"][0].cantidad).toBe(4);
  });

  it("direct staff can't drop below half of what the open lines need", async () => {
    const { session, values } = productionRoom();
    // 2 lines need 6 direct people; the minimum is 3.
    await session().updateEmployee(student, "op", { cantidad: 1 });
    expect(values.get(STORAGE_KEYS.teamEmployees)["team-1"][0].cantidad).toBe(1);
    await expect(session().updateEmployee(student, "sup", { cantidad: 1 })).rejects.toThrow(/at least 3 direct-labor people/);
    await session().updateEmployee(student, "mgr", { cantidad: 1 });
  });

  it("schedule edits are shared with teammates only", async () => {
    const { session, values, teamSockets } = productionRoom();
    await session().updateProductionLine(student, { lineId: 1, field: "hoursShift", value: 8 });
    const state = values.get(STORAGE_KEYS.productionState);
    expect(state.teams["team-1"].lines[0].hoursShift).toBe(8);
    expect(state.teams["team-2"].lines[0].hoursShift).toBe(7.5);
    expect(teamSockets[0].messages.at(-1).team.lines[0].hoursShift).toBe(8);
    expect(teamSockets[1].messages).toHaveLength(1);
    expect(teamSockets[2].messages).toHaveLength(0);
    await expect(
      session().updateProductionLine(student, { lineId: 1, field: "secondsPerUnit", value: 1 }),
    ).rejects.toThrow(/cannot be changed/);
  });

  it("teachers cannot buy or edit a team's production", async () => {
    const { session, values } = productionRoom();
    const teacher = { role: "teacher", teamId: "team-1" };
    await expect(session().buyProductionLine(teacher, 3)).rejects.toThrow(/Only students can change/);
    await expect(
      session().updateProductionLine(teacher, { lineId: 1, field: "hoursShift", value: 8 }),
    ).rejects.toThrow(/Only students can change/);
    expect(values.get(STORAGE_KEYS.productionState).teams["team-1"].balance).toBe(500_000);
  });
});

// --- A whole game, every family ---------------------------------------------

async function playLobby(test) {
  const teacher = await test.join({ role: "teacher", userId: "t1", name: "Teacher" });
  const s1 = await test.join({ role: "student", userId: "s1", name: "Ana" });
  const s2 = await test.join({ role: "student", userId: "s2", name: "Beto" });
  return { teacher, s1, s2 };
}

describe.each([
  ["Manufacturing (official template)", () => withMaterialIds(novusCbm()), true],
  ["Transformative Processes", () => withMaterialIds(standardCbm("transformative")), false],
])("A Novus game - %s", (_label, load, productionLines) => {
  let cbm;
  beforeAll(() => {
    cbm = load();
  });

  it("lobby → rounds with team decisions → game over", async () => {
    d1.employees = cbm.employees;
    const snapshot = JSON.stringify(cbm);
    const test = createTestRoom({ cbm, storage: novusSeed(cbm) });
    const { teacher, s1, s2 } = await playLobby(test);

    const welcome = s1.last("welcome");
    expect(welcome.rules).toMatchObject({ kind: "novus", payroll: true, suppliers: true, productionLines });
    if (!productionLines) expect(welcome.production.teams["team-1"].lines).toEqual([]);
    expect(welcome.you.teamId).toBe("team-1");
    expect(s2.last("welcome").you.teamId).toBe("team-2");
    expect(welcome.premises.premises.startingMoney).toBe(cbm.premises.startingMoney);
    const startingBalance = new TeamScenario(cbm).startingBalance();
    expect(welcome.production.teams["team-1"].balance).toBe(startingBalance);
    expect(Object.keys(welcome.production.teams)).toEqual(["team-1"]); // a student sees only their team
    expect(Object.keys(teacher.last("welcome").production.teams)).toEqual(["team-1", "team-2"]);

    // Students can't start; the teacher can.
    await test.send(s1, "start_game");
    expect(s1.last("error")).toMatchObject({ code: "FORBIDEN" });
    await test.send(teacher, "start_game");
    expect(s2.last("round_started")).toMatchObject({ status: "running", currentRound: 1, totalRounds: 4 });
    expect(test.storage.alarm).toBeGreaterThan(Date.now());

    // Team 1 switches every part to the cheaper supplier; team 2 keeps the project's.
    await test.send(s1, "suppliers_get");
    const parts = s1.last("team_suppliers").parts;
    expect(parts).toHaveLength(cbm.bom.parts.length);
    const errorsBefore = s1.all("error").length;
    for (const part of parts) await test.send(s1, "supplier_change", { requiredMaterialId: part.requiredMaterialId, supplierId: 50 });
    expect(s1.all("error")).toHaveLength(errorsBefore);
    expect(s1.last("team_suppliers").parts.every((part) => part.supplierId === 50)).toBe(true);
    expect(s2.all("team_suppliers")).toHaveLength(0); // team 1's choices stay in team 1

    // Paused: decisions are frozen.
    await test.send(teacher, "pause_round");
    expect(s1.last("round_state").status).toBe("paused");
    await test.send(s1, "supplier_change", { requiredMaterialId: parts[0].requiredMaterialId, supplierId: 0 });
    expect(s1.last("error").message).toMatch(/paused/);
    await test.send(teacher, "resume_round");

    // Round 1 closes year zero.
    await test.send(teacher, "end_round");
    const closed = teacher.last("round_closed");
    expect(closed.round).toBe(1);
    expect(Object.keys(closed.results).sort()).toEqual(["team-1", "team-2"]);
    expect(Object.keys(s1.last("round_closed").results)).toEqual(["team-1"]);
    const calculator = new TeamScenario(cbm).yearNetCashFlow(0).netFlow;
    expect(closed.results["team-2"].netFlow).toBeCloseTo(calculator, 2); // no decisions = the calculator
    expect(closed.results["team-1"].netFlow).toBeGreaterThan(closed.results["team-2"].netFlow); // cheaper parts
    expect(closed.results["team-2"].balance).toBeCloseTo(startingBalance + closed.results["team-2"].netFlow, 4);
    expect(s2.last("round_started").currentRound).toBe(2);

    // The teacher ends the game now: round 2 (year 1) closes too.
    await test.send(teacher, "schedule_game_end", { minutes: 0 });
    const over = s2.last("game_over");
    expect(over.roundResults.map((entry) => entry.round)).toEqual([1, 2]);
    expect(Object.keys(over.roundResults[1].results).sort()).toEqual(["team-1", "team-2"]);
    expect(d1.closedRooms).toEqual([1]);
    expect(test.storage.alarm).toBeNull();
    await test.send(s1, "supplier_change", { requiredMaterialId: parts[0].requiredMaterialId, supplierId: 0 });
    expect(s1.last("error").message).toMatch(/over/);
    // Every team shares the room's cached project: nobody may change it.
    expect(JSON.stringify(cbm)).toBe(snapshot);
  });
});

describe.each([
  ["Human Capital", "human_capital"],
  ["Real Estate (rent)", "real_estate"],
  ["Real Estate (sale)", "real_estate_sale"],
  ["Real Estate (hospitality)", "real_estate_hospitality"],
  ["Agribusiness", "agribusiness"],
])("A Standard game - %s", (_label, fixture) => {
  let cbm;
  beforeAll(() => {
    cbm = standardCbm(fixture);
  });

  it("lobby → rounds with input decisions → game over", async () => {
    const snapshot = JSON.stringify(cbm);
    const test = createTestRoom({ cbm });
    const { teacher, s1, s2 } = await playLobby(test);

    const welcome = s1.last("welcome");
    expect(welcome.rules).toMatchObject({ kind: "standard", standardInputs: true, payroll: false });
    expect(welcome.premises).toBeNull();
    expect(welcome.standardEdits).toEqual({ room: {}, team: {} });
    const startingBalance = new TeamScenario(cbm).startingBalance();
    expect(welcome.production.teams["team-1"]).toMatchObject({ balance: startingBalance, lines: [] });

    // Novus decisions don't exist here.
    await test.send(s1, "employees_get");
    expect(s1.last("error").message).toMatch(/no payroll decisions/);

    // The teacher sets the room's risk premium (PREMISES) before the start.
    const [riskKey, riskValue] = riskPremiumEdit(cbm, 0.07);
    await test.send(teacher, "standard_edit", { key: riskKey, value: riskValue });
    expect(s2.last("standard_edits")).toEqual({ type: "standard_edits", scope: "room", edits: { [riskKey]: riskValue } });

    // Team decisions only while the game runs.
    const priceEdits = scaledTable(cbm, /^demand$/i, /price/i, 1.5);
    const [firstKey, firstValue] = Object.entries(priceEdits)[0];
    await test.send(s1, "standard_edit", { key: firstKey, value: firstValue });
    expect(s1.last("error").message).toMatch(/while the game runs/);

    await test.send(teacher, "start_game");
    for (const [key, value] of Object.entries(priceEdits)) await test.send(s1, "standard_edit", { key, value });
    expect(s1.last("standard_edits")).toMatchObject({ scope: "team", teamId: "team-1" });
    expect(s2.all("standard_edits").every((event) => event.scope === "room")).toBe(true); // team 1's edits stay in team 1

    // Who edits what.
    await test.send(s1, "standard_edit", { key: riskKey, value: 0.5 });
    expect(s1.last("error").message).toMatch(/not a team decision/);
    await test.send(teacher, "standard_edit", { key: firstKey, value: 1 });
    expect(teacher.last("error").message).toMatch(/PREMISES sheet only/);
    await test.send(s1, "standard_edit", { key: JSON.stringify(["Demand", 99, 0, "2026"]), value: 1 });
    expect(s1.last("error").message).toMatch(/not an input/);

    // Round 1 closes year zero with each team's own scenario.
    await test.send(teacher, "end_round");
    const closed = teacher.last("round_closed").results;
    const roomEdits = { [riskKey]: riskValue };
    expect(closed["team-2"].netFlow).toBe(new TeamScenario(cbm, { roomEdits }).yearNetCashFlow(0).netFlow);
    expect(closed["team-1"].netFlow).toBe(new TeamScenario(cbm, { roomEdits, teamEdits: priceEdits }).yearNetCashFlow(0).netFlow);
    expect(closed["team-1"].balance).toBe(startingBalance + closed["team-1"].netFlow);

    // A reconnecting student gets the room's and their team's edits back.
    const again = await test.join({ role: "student", userId: "s1", name: "Ana" });
    expect(again.last("welcome").standardEdits).toEqual({ room: roomEdits, team: priceEdits });
    expect(again.last("welcome").roundResults[0].results).toEqual({ "team-1": closed["team-1"] });

    // A team can undo its edits; then game over.
    await test.send(s1, "standard_edits_reset");
    expect(s1.last("standard_edits").edits).toEqual({});
    await test.send(teacher, "schedule_game_end", { minutes: 0 });
    const over = s1.last("game_over");
    expect(over.roundResults).toHaveLength(2);
    expect(over.roundResults[1].results["team-1"].netFlow).toBe(
      new TeamScenario(cbm, { roomEdits }).yearNetCashFlow(1).netFlow,
    );
    expect(JSON.stringify(cbm)).toBe(snapshot); // the shared room project is never changed
  });
});
