import {
  updateDepreciationYear,
  updatePremisePercentage,
  updatePremiseScalar,
  upsertPremiseYear,
  getPremises,
} from '../models/premises.model.js';
import {
  getPremisesPercentage,
  listPremisesDeprecations,
  listPremisesDeprecationsYearly,
  listPremisesPercentageYearly,
  listPremisesYearly,
} from '../models/feasibility-read.model.js';

const SERIES = {
  fxClose: ['premises', 'exchange_rate'], nationalLeadingRate: ['premises', 'national_leading_rate'], cpp: ['premises', 'cpp'], cetes: ['premises', 'cetes'], libor: ['premises', 'libor'],
  nationalInflation: ['premises', 'national_inflation'], foreignInflation: ['premises', 'foreign_inflation'], isr: ['premises', 'isr'], impac: ['premises', 'impac'], ptu: ['premises', 'ptu'],
  inventoryPct: ['percentage', 'inventary_percentage'], suppliersPct: ['percentage', 'provider_percentage'], shortTermLiabilityPct: ['percentage', 'short_term_passive_percentage'],
  directProductCostPct: ['percentage', 'product_direct_cost_percentage'], indirectProductCostPct: ['percentage', 'product_indirect_cost'], salesExpensePct: ['percentage', 'sale_expenses'], adminPct: ['percentage', 'administration_percentage'],
};

function asYears(rows) { return rows.map((row) => row.year); }
function valuesFor(years, rows, column, fallback) {
  const byYear = new Map(rows.map((row) => [row.year, row[column]]));
  return years.map((year) => byYear.get(year) ?? fallback ?? null);
}

export async function getGamePremises(database, gameId) {
  const [premises, yearly, percentage, percentageYearly, depreciation, depreciationYearly] = await Promise.all([
    getPremises(database, gameId), listPremisesYearly(database, gameId), getPremisesPercentage(database, gameId),
    listPremisesPercentageYearly(database, gameId), listPremisesDeprecations(database, gameId), listPremisesDeprecationsYearly(database, gameId),
  ]);
  const years = asYears(yearly);
  const result = { startingMoney: premises?.starting_money ?? null, demandGrowth: premises?.demand_growth ?? null };
  for (const [key, [source, column]] of Object.entries(SERIES)) {
    result[key] = valuesFor(years, source === 'premises' ? yearly : percentageYearly, column, source === 'premises' ? premises?.[column] : percentage?.[column]);
  }
  result.depreciationByCategory = Object.fromEntries(depreciation.map((entry) => [
    entry.category, valuesFor(years, depreciationYearly.filter((row) => row.deprecation_id === entry.id), 'rate', entry.rate),
  ]));
  const legacyDepreciations = {
    building: 'depreciationBuildings', transport: 'depreciationTransport',
    compute: 'depreciationCompute', machinery: 'depreciationMachinery',
  };
  for (const [category, key] of Object.entries(legacyDepreciations)) {
    if (result.depreciationByCategory[category]) {
      result[key] = result.depreciationByCategory[category];
      delete result.depreciationByCategory[category];
    }
  }
  return { years, premises: result };
}

export async function updateGamePremise(database, { gameId, path, index, value }) {
  if (!Array.isArray(path) || !Number.isInteger(index) || !Number.isFinite(value)) throw new Error('Invalid premise change');
  const { years } = await getGamePremises(database, gameId);
  const year = years[index];
  if (!year) throw new Error('Invalid premise year');
  if (path.length === 1 && ['startingMoney', 'demandGrowth'].includes(path[0])) {
    await updatePremiseScalar(database, gameId, path[0] === 'startingMoney' ? 'starting_money' : 'demand_growth', value);
    return;
  }
  if (path.length === 1 && SERIES[path[0]]) {
    const [table, column] = SERIES[path[0]];
    await upsertPremiseYear(database, gameId, year, column, value, table);
    if (index === 0) {
      await (table === 'percentage' ? updatePremisePercentage : updatePremiseScalar)(database, gameId, column, value);
    }
    return;
  }
  if (path.length === 2 && path[0] === 'depreciationByCategory') {
    const categories = await listPremisesDeprecations(database, gameId);
    const category = categories.find((entry) => entry.category === path[1]);
    if (!category) throw new Error('Unknown depreciation category');
    await updateDepreciationYear(database, category.id, year, value);
    return;
  }
  if (path.length === 1 && path[0].startsWith('depreciation')) {
    const legacyCategory = {
      depreciationBuildings: 'building', depreciationTransport: 'transport',
      depreciationCompute: 'compute', depreciationMachinery: 'machinery',
    }[path[0]];
    const categories = await listPremisesDeprecations(database, gameId);
    const category = categories.find((entry) => entry.category === legacyCategory);
    if (!category) throw new Error('Unknown depreciation category');
    await updateDepreciationYear(database, category.id, year, value);
    return;
  }
  throw new Error('This premise cannot be changed per year');
}
