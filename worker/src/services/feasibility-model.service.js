import { getPremises } from '../models/premises.model.js';
import { getExpenses } from '../models/services.model.js';
import {
  getBom,
  getCapacityForTeam,
  getGameTeamId,
  getOwnedGame,
  getProductionLine,
  getYearZeroDemand,
  listCapacityLineYearly,
  listPremisesDeprecations,
  getPremisesPercentage,
  listAssetCostsYearly,
  listBomParts,
  listEmployeeCompensation,
  listMonthShares,
  listDemandYearlyTotals,
  listPremisesDeprecationsYearly,
  listPremisesPercentageYearly,
  listPremisesYearly,
  listTeamAssets,
  listTeamEmployees,
} from '../models/feasibility-read.model.js';
import { mapGameRowsToCbm } from '../mappers/game-to-cbm.mapper.js';
import { fromStandardWorkbookRows, withStandardWorkbook } from '../mappers/standard-workbook.mapper.js';
import { getStandardWorkbookRows } from '../models/standard-workbook.model.js';

export async function getFeasibilityModel(database, { gameId, userId }) {
  const game = await getOwnedGame(database, gameId, userId);
  if (!game) {
    const error = new Error('game_not_found');
    error.status = 404;
    throw error;
  }

  const teamId = await getGameTeamId(database, gameId);
  const employees = teamId ? await listTeamEmployees(database, teamId) : [];
  const compensation = await listEmployeeCompensation(
    database,
    employees.map((employee) => employee.id)
  );
  const assets = teamId ? await listTeamAssets(database, teamId) : [];
  const assetCosts = await listAssetCostsYearly(
    database,
    assets.map((asset) => asset.id)
  );
  const capacity = teamId ? await getCapacityForTeam(database, teamId) : null;
  const productionLine = await getProductionLine(database, capacity?.production_lines);
  const capacityLineYearly = await listCapacityLineYearly(database, productionLine?.id);
  const bom = await getBom(database, productionLine?.product_id);
  const bomParts = await listBomParts(database, bom?.id);

  const cbm = mapGameRowsToCbm({
    game,
    premises: await getPremises(database, gameId),
    premisesYearly: await listPremisesYearly(database, gameId),
    premisesPercentage: await getPremisesPercentage(database, gameId),
    premisesPercentageYearly: await listPremisesPercentageYearly(database, gameId),
    premisesDeprecations: await listPremisesDeprecations(database, gameId),
    premisesDeprecationsYearly: await listPremisesDeprecationsYearly(database, gameId),
    employees,
    compensation,
    assets,
    assetCosts,
    capacity,
    productionLine,
    capacityLineYearly,
    bom,
    bomParts,
    services: await getExpenses(database, gameId),
    yearZeroDemand: await getYearZeroDemand(database, gameId, Number(game.start_date)),
    monthShares: await listMonthShares(database, gameId),
    demandYearlyTotals: await listDemandYearlyTotals(database, gameId),
  });

  // Standard 1.0 projects: `standard.sheets` + `metadata.family` (null for Novus).
  const standardRows = await getStandardWorkbookRows(database, gameId);
  return withStandardWorkbook(cbm, fromStandardWorkbookRows(standardRows ?? {}));
}
