import { getPremises } from '../models/premises.model.js';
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
