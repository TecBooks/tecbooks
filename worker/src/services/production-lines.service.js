import { getPremises } from "../models/premises.model.js";
import {
  getGameTeamId,
  listAssetCostsYearly,
  listTeamAssets,
  listTeamEmployees,
} from "../models/feasibility-read.model.js";
import { getExpenses } from "../models/services.model.js";
import {
  calculateAnnualCapacity,
  createProductionTeamState,
  getMachinePurchaseCost,
} from "../config/production-lines.config.js";
import {
  calculateMonthlyProductionOperatingCost,
  MONTHLY_MACHINE_MAINTENANCE_RATE,
} from "./production-cost.service.js";

function finiteNumber(value, fallback = 0) {
  if (value === null || value === undefined || value === "") return fallback;
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

export async function loadProductionLineSetup(database, gameId) {
  const teamId = await getGameTeamId(database, gameId);
  if (!teamId) throw new Error("The project has no production team");

  const [premises, employees, assets, expenses] = await Promise.all([
    getPremises(database, gameId),
    listTeamEmployees(database, teamId),
    listTeamAssets(database, teamId),
    getExpenses(database, gameId),
  ]);
  if (!premises) throw new Error("The project has no starting balance");

  const machineAssets = assets.filter((asset) => asset.category === "machine");
  const machineCosts = await listAssetCostsYearly(
    database,
    machineAssets.map((asset) => asset.id),
  );
  const costsByAsset = new Map();
  for (const row of machineCosts) {
    const yearly = costsByAsset.get(row.asset_id) ?? [];
    yearly.push(row.cost);
    costsByAsset.set(row.asset_id, yearly);
  }

  const machines = machineAssets.map((asset) => {
    const machine = {
      id: asset.id,
      name: asset.name,
      unitPrice: asset.unit_price,
      acquisitionByYear: costsByAsset.get(asset.id) ?? [],
      processSeconds: asset.process_seconds,
      cycleTime: asset.cycle_time,
      operators: asset.needed_operators,
    };
    const purchaseCost = getMachinePurchaseCost(machine);
    return {
      id: machine.id,
      name: machine.name,
      purchaseCost,
      monthlyMaintenanceCost: purchaseCost * MONTHLY_MACHINE_MAINTENANCE_RATE,
      processSeconds: finiteNumber(machine.processSeconds, null),
      cycleTime: finiteNumber(machine.cycleTime, null),
      operators: finiteNumber(machine.operators, null),
    };
  });

  const productionPayroll = employees.reduce((total, employee) => {
    const category = String(employee.job_title ?? "").toLowerCase();
    if (category === "administrative" || category === "administracion") {
      return total;
    }
    return (
      total +
      finiteNumber(employee.integrated_salary, finiteNumber(employee.base_salary)) *
        Math.max(0, finiteNumber(employee.quantity, 1))
    );
  }, 0);
  const monthlyServices = expenses.reduce(
    (total, expense) => total + finiteNumber(expense.default_cost),
    0,
  );

  return {
    startingBalance: Math.max(0, finiteNumber(premises.starting_money)),
    machines,
    productionPayroll,
    monthlyServices,
  };
}

export async function ensureProductionState(storage, setup, teams) {
  return storage.transaction(async (transaction) => {
    const existing = await transaction.get("productionState");
    if (existing) return existing;

    const state = {
      machines: setup.machines,
      productionPayroll: setup.productionPayroll,
      monthlyServices: setup.monthlyServices,
      teams: Object.fromEntries(
        teams.map((team) => [
          team.id,
          createProductionTeamState(setup.startingBalance),
        ]),
      ),
    };
    await transaction.put("productionState", state);
    return state;
  });
}

export function getProductionTeam(state, teamId) {
  const team = state.teams[teamId];
  if (!team) return null;
  const activeLineCount = team.lines.filter((line) => line.open).length;
  return {
    ...team,
    monthlySharedCosts: state.productionPayroll + state.monthlyServices,
    activeLineCount,
    lines: team.lines.map((line) => ({
      ...line,
      unitsPerHour: 3600 / line.secondsPerUnit,
      annualCapacity: calculateAnnualCapacity(line),
      monthlyOperatingCost: line.open
        ? calculateMonthlyProductionOperatingCost({
            productionPayroll: state.productionPayroll,
            monthlyServices: state.monthlyServices,
            machinePurchaseCost: line.machinePurchaseCost,
            activeLineCount,
            line,
          })
        : 0,
    })),
  };
}

export function getProductionPayload(state, role, teamId) {
  const teamIds = role === "teacher" ? Object.keys(state.teams) : [teamId];
  const teams = Object.fromEntries(
    teamIds
      .filter((id) => id && state.teams[id])
      .map((id) => [id, getProductionTeam(state, id)]),
  );
  return { machines: state.machines, teams };
}
