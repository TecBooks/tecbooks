// Maps a saved category (free text, whatever readInversion found at upload
// time) back to the legacy fixed bucket the Cost Table/Operating Expenses
// pipeline still hardcodes to - matches both the raw Spanish Excel label and
// the English label older rows may have been saved under. A category that
// matches none of these only ever lands in byCategory, not a legacy bucket
// (nothing else needs it).
const LEGACY_ASSET_KEY_BY_MATCH = [
  { match: 'equipo de transporte', key: 'transport' },
  { match: 'transport equipment', key: 'transport' },
  { match: 'edificios', key: 'buildings' },
  { match: 'buildings', key: 'buildings' },
  { match: 'equipo de computo', key: 'compute' },
  { match: 'computer equipment', key: 'compute' },
];

function legacyAssetKey(category) {
  const normalized = String(category ?? '').toLowerCase().trim();
  return LEGACY_ASSET_KEY_BY_MATCH.find((item) => normalized.startsWith(item.match))?.key ?? null;
}

// premises_deprecations is now 1-to-many (one row per game+category, see
// migration 0011) instead of one row per game with 4 fixed columns - group
// its yearly rows (keyed by deprecation_id) back under each category first.
function groupDeprecationsByCategory(premisesDeprecations, premisesDeprecationsYearly) {
  const yearlyByDeprecationId = new Map();
  for (const row of premisesDeprecationsYearly ?? []) {
    const list = yearlyByDeprecationId.get(row.deprecation_id) ?? [];
    list.push(row);
    yearlyByDeprecationId.set(row.deprecation_id, list);
  }
  const byCategory = new Map();
  for (const deprecation of premisesDeprecations ?? []) {
    byCategory.set(deprecation.category, {
      rate: deprecation.rate,
      yearly: yearlyByDeprecationId.get(deprecation.id) ?? [],
    });
  }
  return byCategory;
}

function depreciationSeries(deprecationsByCategory, category, years) {
  const entry = deprecationsByCategory.get(category);
  if (!entry) return years.map(() => undefined);
  return seriesFromYearly(years, entry.yearly, 'rate', entry.rate);
}

const COMPENSATION_FIELDS = {
  imss: 'imss',
  infonavit: 'infonavit',
  'vales de despensa': 'valesDespensa',
  'prima vacacional': 'primaVacacional',
  aguinaldo: 'aguinaldo',
  'fondo de ahorro': 'fondoAhorro',
  comedor: 'comedor',
  isr: 'isr',
};

function asNumber(value, fallback = undefined) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function yearsFromGame(game) {
  const start = Number.parseInt(game.start_date, 10);
  const end = Number.parseInt(game.end_date, 10);
  if (!Number.isInteger(start) || !Number.isInteger(end) || end < start) {
    return [];
  }
  const years = [];
  for (let year = start; year <= end; year += 1) years.push(year);
  return years;
}

function seriesFromYearly(years, rows, field, fallback) {
  const byYear = new Map((rows ?? []).map((row) => [row.year, row[field]]));
  return years.map((year) => asNumber(byYear.get(year), asNumber(fallback)));
}

function normalizeCompensationName(name) {
  return String(name ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim();
}

// employees.job_title stores the labor class cbm-to-game.mapper.js resolved
// (or the raw type when it resolved none). Returned as `category` so a class
// that is not in the name (Standard 1.0 files) survives the DB round-trip.
const LABOR_CLASSES = new Set(['direct', 'indirect', 'engineering', 'administrative']);

function categoryFromJobTitle(jobTitle) {
  const normalized = String(jobTitle ?? '').trim().toLowerCase();
  return LABOR_CLASSES.has(normalized) ? normalized : undefined;
}

function typeFromJobTitle(jobTitle) {
  const normalized = String(jobTitle ?? '').toLowerCase();
  if (normalized === 'administrative' || normalized === 'administracion') {
    return 'administracion';
  }
  return 'operacion';
}

/**
 * `fallback` (assets.unit_price) only fills year zero for an asset with NO
 * yearly rows at all. It must never fill a gap in an asset that does have
 * yearly costs: projects uploaded before the fix stored unit_price as the
 * SUM of every year (29.2M × 10 = 292M), and an Inversion sheet that starts
 * a year after the old fixed 2025 had no 2025 row - so the sum showed up as
 * the year-zero value (and its depreciation dragged Net Fixed Assets negative).
 */
function acquisitionSeries(years, costsByYear, fallback) {
  const firstYear = years[0];
  const hasYearlyCosts = costsByYear.size > 0;
  return years.map((year) => {
    if (costsByYear.has(year)) return asNumber(costsByYear.get(year), 0);
    if (year === firstYear && !hasYearlyCosts) return asNumber(fallback, 0);
    return 0;
  });
}

/** Employee rows + their compensation rows → CBM employees (Empleados_2 shape). */
export function mapEmployeeRows(employees, compensation) {
  const compensationByEmployee = new Map();
  for (const item of compensation ?? []) {
    const list = compensationByEmployee.get(item.employee_id) ?? [];
    list.push(item);
    compensationByEmployee.set(item.employee_id, list);
  }

  return (employees ?? []).map((employee) => {
    const row = {
      name: employee.name,
      type: typeFromJobTitle(employee.job_title),
      category: categoryFromJobTitle(employee.job_title),
      percepcion: asNumber(employee.base_salary),
      cantidad: Math.max(1, Math.round(asNumber(employee.quantity, 1))),
      imss: undefined,
      infonavit: undefined,
      valesDespensa: undefined,
      primaVacacional: undefined,
      aguinaldo: undefined,
      fondoAhorro: undefined,
      comedor: undefined,
      isr: undefined,
    };
    for (const item of compensationByEmployee.get(employee.id) ?? []) {
      const field = COMPENSATION_FIELDS[normalizeCompensationName(item.item_name)];
      if (field) row[field] = asNumber(item.percentage);
    }
    return row;
  });
}

export function mapGameRowsToCbm({
  game,
  premises,
  premisesYearly,
  premisesPercentage,
  premisesPercentageYearly,
  premisesDeprecations,
  premisesDeprecationsYearly,
  employees,
  compensation,
  assets,
  assetCosts,
  capacity,
  productionLine,
  capacityLineYearly,
  bom,
  bomParts,
  services,
  yearZeroDemand,
  monthShares,
  demandYearlyTotals,
}) {
  const years = yearsFromGame(game);
  const mappedEmployees = mapEmployeeRows(employees, compensation);

  const costsByAsset = new Map();
  for (const cost of assetCosts ?? []) {
    const map = costsByAsset.get(cost.asset_id) ?? new Map();
    map.set(cost.year, cost.cost);
    costsByAsset.set(cost.asset_id, map);
  }

  const deprecationsByCategory = groupDeprecationsByCategory(premisesDeprecations, premisesDeprecationsYearly);

  const groupedAssets = { transport: [], buildings: [], compute: [], byCategory: {} };
  const machines = [];
  for (const asset of assets ?? []) {
    const item = {
      name: asset.name,
      acquisitionByYear: acquisitionSeries(
        years,
        costsByAsset.get(asset.id) ?? new Map(),
        asset.unit_price ?? asset.maintenance_cost
      ),
    };
    if (asset.category === 'machine') {
      machines.push({
        ...item,
        description: asset.name,
        operators: asNumber(asset.needed_operators, 0),
        processSeconds: asNumber(asset.process_seconds),
        cycleTime: asNumber(asset.cycle_time),
        unitPrice: asNumber(asset.unit_price, 0),
      });
      continue;
    }
    // byCategory keeps every category as-saved (whatever readInversion found,
    // not just the 3 InputNovus happens to always have) - Fixed Assets
    // (Balance Sheet) reads this. The legacy transport/buildings/compute
    // buckets still get filled too, by pattern-matching back to them, for
    // the Cost Table/Operating Expenses pipeline that's hardcoded to those 3.
    (groupedAssets.byCategory[asset.category] ??= []).push(item);
    const legacyKey = legacyAssetKey(asset.category);
    if (legacyKey) groupedAssets[legacyKey].push(item);
  }

  const shares = Array.from({ length: 12 }, () => 0);
  const yearZeroOrders = Array.from({ length: 12 }, () => 0);
  for (const row of monthShares ?? []) {
    const index = Number(row.month) - 1;
    if (index < 0 || index >= 12) continue;
    shares[index] = asNumber(row.percentage, 0);
    const actual = asNumber(row.fixed_amount);
    yearZeroOrders[index] = actual !== undefined ? actual : 0;
  }
  const yearZeroTotal = asNumber(yearZeroDemand?.total, 0);
  const yearZeroYear = asNumber(yearZeroDemand?.year);
  const hasMonthlyActuals = (monthShares ?? []).some(
    (row) => asNumber(row.fixed_amount) !== undefined
  );
  if (!hasMonthlyActuals) {
    for (let index = 0; index < 12; index += 1) {
      yearZeroOrders[index] = yearZeroTotal * shares[index];
    }
  }
  // BUG FIX: purchase_order_yearly_total now holds year zero + PAST history
  // years (Histórico columns) AND real FUTURE years (Año Cero | Total block,
  // see insertDemand/readCOs) - all is_projection = 0. Split by position
  // relative to year zero, not just "not year zero": years before it are
  // history (averaged into the projection base), year zero and after are
  // yearlyTotals (real, override the projected value outright - see
  // cbmToCostTableInputs.js).
  const nonProjectionRows = (demandYearlyTotals ?? []).filter((row) => !row.is_projection);
  const history = nonProjectionRows
    .filter((row) => row.year < yearZeroYear)
    .map((row) => ({ year: row.year, total: asNumber(row.total, 0) }));
  const yearlyTotals = [
    ...(yearZeroYear !== undefined ? [{ year: yearZeroYear, total: yearZeroTotal }] : []),
    ...nonProjectionRows
      .filter((row) => row.year > yearZeroYear)
      .map((row) => ({ year: row.year, total: asNumber(row.total, 0) })),
  ].sort((a, b) => a.year - b.year);

  return {
    metadata: {
      name: game.name,
      source: 'novus-tables',
    },
    timeline: {
      years,
      startYear: years[0],
      endYear: years[years.length - 1],
      financingPeriods: asNumber(premises?.periods, 60),
    },
    premises: {
      startingMoney: asNumber(premises?.starting_money, 0),
      fxClose: seriesFromYearly(years, premisesYearly, 'exchange_rate', premises?.exchange_rate),
      nationalLeadingRate: seriesFromYearly(
        years,
        premisesYearly,
        'national_leading_rate',
        premises?.national_leading_rate
      ),
      cpp: seriesFromYearly(years, premisesYearly, 'cpp', premises?.cpp),
      cetes: seriesFromYearly(years, premisesYearly, 'cetes', premises?.cetes),
      libor: seriesFromYearly(years, premisesYearly, 'libor', premises?.libor),
      nationalInflation: seriesFromYearly(
        years,
        premisesYearly,
        'national_inflation',
        premises?.national_inflation
      ),
      foreignInflation: seriesFromYearly(
        years,
        premisesYearly,
        'foreign_inflation',
        premises?.foreign_inflation
      ),
      isr: seriesFromYearly(years, premisesYearly, 'isr', premises?.isr),
      impac: seriesFromYearly(years, premisesYearly, 'impac', premises?.impac),
      ptu: seriesFromYearly(years, premisesYearly, 'ptu', premises?.ptu),
      inventoryPct: seriesFromYearly(
        years,
        premisesPercentageYearly,
        'inventary_percentage',
        premisesPercentage?.inventary_percentage
      ),
      suppliersPct: seriesFromYearly(
        years,
        premisesPercentageYearly,
        'provider_percentage',
        premisesPercentage?.provider_percentage
      ),
      shortTermLiabilityPct: seriesFromYearly(
        years,
        premisesPercentageYearly,
        'short_term_passive_percentage',
        premisesPercentage?.short_term_passive_percentage
      ),
      directProductCostPct: seriesFromYearly(
        years,
        premisesPercentageYearly,
        'product_direct_cost_percentage',
        premisesPercentage?.product_direct_cost_percentage
      ),
      indirectProductCostPct: seriesFromYearly(
        years,
        premisesPercentageYearly,
        'product_indirect_cost',
        premisesPercentage?.product_indirect_cost
      ),
      salesExpensePct: seriesFromYearly(
        years,
        premisesPercentageYearly,
        'sale_expenses',
        premisesPercentage?.sale_expenses
      ),
      adminPct: seriesFromYearly(
        years,
        premisesPercentageYearly,
        'administration_percentage',
        premisesPercentage?.administration_percentage
      ),
      demandGrowth: asNumber(premises?.demand_growth),
      depreciationBuildings: depreciationSeries(deprecationsByCategory, 'building', years),
      depreciationTransport: depreciationSeries(deprecationsByCategory, 'transport', years),
      depreciationCompute: depreciationSeries(deprecationsByCategory, 'compute', years),
      depreciationMachinery: depreciationSeries(deprecationsByCategory, 'machinery', years),
      // Fixed Assets (Balance Sheet) reads this - every category, not just
      // the 4 legacy ones above (a project-invented Inversion category still
      // gets its own real depreciation rate if Premisas has a matching row).
      depreciationByCategory: Object.fromEntries(
        Array.from(deprecationsByCategory.keys())
          .filter((category) => !['building', 'transport', 'compute', 'machinery'].includes(category))
          .map((category) => [category, depreciationSeries(deprecationsByCategory, category, years)])
      ),
    },
    demand: {
      monthShares: shares,
      yearZeroOrders,
      history,
      yearlyTotals,
      yearZeroYear,
      yearZeroTotal,
    },
    capacity: {
      // BUG FIX: these used to be flat scalars (capacity's own columns have
      // no year dimension) - a save/reload round-trip collapsed real
      // per-year Capacidad variation (Quality Yield, Shifts, etc.) to one
      // repeated value. production_line_capacity_yearly (see migration 0013)
      // now holds the real per-year rows - read those, falling back to the
      // old flat scalar/column for a project saved before this existed.
      line: {
        qualityYield: seriesFromYearly(years, capacityLineYearly, 'quality_yield', capacity?.quality_yield),
        secondsPerUnit: seriesFromYearly(
          years, capacityLineYearly, 'seconds_x_unit', capacity?.seconds_x_unit ?? productionLine?.seconds_per_process
        ),
        hoursShift: seriesFromYearly(years, capacityLineYearly, 'hours_shift', capacity?.hours_shift),
        shifts: seriesFromYearly(years, capacityLineYearly, 'shifts', capacity?.shifts),
        productionLines: seriesFromYearly(years, capacityLineYearly, 'production_lines_count', 1),
        weekWorkingDays: seriesFromYearly(years, capacityLineYearly, 'week_working_days', capacity?.week_working_days),
        monthsWorkingWeeks: seriesFromYearly(years, capacityLineYearly, 'months_working_weeks', 4),
        yearWorkingMonths: seriesFromYearly(years, capacityLineYearly, 'year_working_months', capacity?.year_working_months),
      },
      machines,
    },
    bom: {
      productName: bom?.product_name ?? game.name,
      salePrice: asNumber(bom?.sale_price),
      parts: (bomParts ?? []).map((part) => ({
        id: part.material_code,
        // required_materials.id: game supplier prices are keyed by it.
        requiredMaterialId: part.id,
        description: part.material,
        quantity: asNumber(part.amount, 0),
        cost: asNumber(part.price, 0),
      })),
    },
    assets: groupedAssets,
    employees: mappedEmployees,
    services: (services ?? []).map((service) => ({
      category: service.category ?? '',
      subcategory: service.subcategory ?? '',
      description: service.description || service.name || '',
      monthlyAmount: asNumber(service.default_cost, 0),
      notes: service.notes ?? '',
    })),
  };
}
