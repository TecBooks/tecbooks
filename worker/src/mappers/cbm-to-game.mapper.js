const DEFAULT_START_YEAR = 2025;
const DEFAULT_END_YEAR = 2035;
const DEFAULT_PERIODS = 60;

const ENGINEERING_EXACT_NAMES = ['GERENTE DE OPERACIONES', 'OPERATIONS MANAGER'];


function asNumber(value, fallback = null) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function firstFinite(series) {
  if (!Array.isArray(series)) return null;
  for (const value of series) {
    const number = asNumber(value);
    if (number !== null) return number;
  }
  return null;
}

/**
 * Same formula as applyDerivedBase.js's capacityForIndex (Capacidad sheet's
 * own "Anual Capacity" row) - duplicated here since the worker doesn't
 * share a module boundary with src/sims. Quality Yield is not a factor (a
 * separate metric, see readCapacidad/projectQualityYield on the client).
 * production_line_capacity_yearly.annual_capacity is NOT NULL, so this
 * always needs a number - falls back to 0 when an input is missing.
 */
function computeAnnualCapacity({ secondsPerUnit, hoursShift, shifts, productionLines, weekWorkingDays, monthsWorkingWeeks, yearWorkingMonths }) {
  const unitsPerHour = secondsPerUnit && secondsPerUnit > 0 ? 3600 / secondsPerUnit : null;
  const factors = [unitsPerHour, hoursShift, shifts, productionLines, weekWorkingDays, monthsWorkingWeeks, yearWorkingMonths];
  return factors.every((n) => typeof n === 'number' && Number.isFinite(n))
    ? factors.reduce((acc, n) => acc * n, 1)
    : 0;
}

// Standard 1.0 "Classification" labels (same table as applyDerivedBase.js).
const STANDARD_CLASSIFICATION = {
  'direct labor': 'direct',
  'indirect labor': 'indirect',
  engineering: 'engineering',
  administration: 'administrative',
  administrative: 'administrative',
};

function classifyEmployeeCategory(name, type) {
  const upperName = String(name ?? '').toUpperCase();
  // Same rules and order as applyDerivedBase.js (keep in sync): name prefixes,
  // then the Standard Classification label, then name guesses, then InputNovus types.
  if (upperName.startsWith('MOD ') || upperName.startsWith('DL ')) return 'direct';
  if (upperName.startsWith('MOID ') || upperName.startsWith('IL ')) return 'indirect';
  if (upperName.startsWith('IM ') || upperName.startsWith('ME ')) return 'engineering';

  const normalizedType = String(type ?? '').trim().toLowerCase();
  const byStandardLabel = STANDARD_CLASSIFICATION[normalizedType];
  if (byStandardLabel) return byStandardLabel;

  if (upperName.includes('INGENIERO') || upperName.includes('ENGINEER')) return 'engineering';
  if (ENGINEERING_EXACT_NAMES.includes(upperName)) return 'engineering';

  if (normalizedType === 'administracion' || normalizedType === 'administration') return 'administrative';
  if (normalizedType === 'operacion' || normalizedType === 'operations') return 'indirect';
  return null;
}

function timelineYears(cbm) {
  const listed = Array.isArray(cbm?.timeline?.years)
    ? cbm.timeline.years.filter((year) => Number.isInteger(year))
    : [];
  if (listed.length) return listed;

  const start = asNumber(cbm?.timeline?.startYear, DEFAULT_START_YEAR);
  const end = asNumber(cbm?.timeline?.endYear, DEFAULT_END_YEAR);
  const years = [];
  for (let year = start; year <= end; year += 1) years.push(year);
  return years;
}

function mapEmployees(cbm) {
  return (cbm?.employees ?? []).map((employee) => {
    const percepcion = asNumber(employee.percepcion, 0);
    const benefits =
      percepcion *
      ((asNumber(employee.imss, 0) ?? 0) +
        (asNumber(employee.infonavit, 0) ?? 0) +
        (asNumber(employee.valesDespensa, 0) ?? 0) +
        (asNumber(employee.primaVacacional, 0) ?? 0) +
        (asNumber(employee.aguinaldo, 0) ?? 0) +
        (asNumber(employee.fondoAhorro, 0) ?? 0) +
        (asNumber(employee.comedor, 0) ?? 0));
    return {
      name: employee.name ?? 'Employee',
      category: classifyEmployeeCategory(employee.name, employee.type),
      type: employee.type ?? null,
      quantity: Math.max(1, Math.round(asNumber(employee.cantidad, 1))),
      baseSalary: percepcion,
      integratedSalary: percepcion + benefits,
      compensation: [
        ['IMSS', employee.imss, null],
        ['Infonavit', employee.infonavit, null],
        ['Vales de despensa', employee.valesDespensa, null],
        ['Prima Vacacional', employee.primaVacacional, null],
        ['Aguinaldo', employee.aguinaldo, null],
        ['Fondo de Ahorro', employee.fondoAhorro, null],
        ['Comedor', employee.comedor, null],
        ['ISR', employee.isr, null],
      ]
        .filter(([, percentage]) => typeof percentage === 'number' && Number.isFinite(percentage))
        .map(([itemName, percentage]) => ({
          itemName,
          percentage,
          amount: percepcion * percentage,
        })),
    };
  });
}

// Maps a legacy fixed depreciation field to the category label the games
// schema stores it under (premises_deprecations.category, free text) - a
// category readInversion invents (see readPremisas' regex capture into
// premises.depreciationByCategory) is appended alongside these, not
// restricted to only these 4.
const FIXED_DEPRECIATION_FIELDS = [
  { category: 'building', field: 'depreciationBuildings' },
  { category: 'transport', field: 'depreciationTransport' },
  { category: 'compute', field: 'depreciationCompute' },
  { category: 'machinery', field: 'depreciationMachinery' },
];

function mapDepreciationCategories(cbm, years) {
  const premises = cbm?.premises ?? {};
  const categories = [];

  for (const { category, field } of FIXED_DEPRECIATION_FIELDS) {
    const series = premises[field];
    if (!Array.isArray(series)) continue;
    categories.push({
      category,
      rate: firstFinite(series),
      yearly: years.map((year, index) => ({ year, rate: asNumber(series[index]) })),
    });
  }

  for (const [category, series] of Object.entries(premises.depreciationByCategory ?? {})) {
    categories.push({
      category,
      rate: firstFinite(series),
      yearly: years.map((year, index) => ({ year, rate: asNumber(series?.[index]) })),
    });
  }

  return categories;
}

/**
 * acquisitionByYear[i] is the asset's value in years[i] (the project's own
 * horizon, year zero .. +10). Each cost is saved with that real year.
 *
 * unitPrice = the asset's first non-zero value, NOT the sum of the series:
 * Inversion repeats the same book value in every year column, so summing
 * gave value × 10 (29.2M → 292M), and game-to-cbm used that sum as the
 * year-zero fallback.
 */
function mapAssetSeries(acquisitionByYear, years) {
  const series = Array.isArray(acquisitionByYear) ? acquisitionByYear : [];
  return {
    unitPrice: series.map((value) => asNumber(value, 0)).find((value) => value !== 0) ?? 0,
    acquisitionByYear: series,
    yearly: years.map((year, index) => ({ year, cost: asNumber(series[index]) })),
  };
}

function mapAssets(cbm, years) {
  const assets = [];
  // `category` is a free-text column (VARCHAR(600), no enum/CHECK constraint)
  // - saves whatever category label readInversion actually found (e.g. "EQUIPO
  // DE TRANSPORTE." or a project-specific one it invented), not just the 3
  // InputNovus happens to always have. byCategory already contains those 3
  // too (readInversion aliases into both), so this alone is the complete set.
  for (const [category, items] of Object.entries(cbm?.assets?.byCategory ?? {})) {
    for (const item of items ?? []) {
      assets.push({
        name: item.name ?? category,
        category,
        ...mapAssetSeries(item.acquisitionByYear, years),
      });
    }
  }
  for (const machine of cbm?.capacity?.machines ?? []) {
    assets.push({
      name: machine.description ?? machine.code ?? 'Machine',
      category: 'machine',
      ...mapAssetSeries(machine.acquisitionByYear, years),
    });
  }
  return assets;
}

// The standard CBM is not a Novus workbook. Its services array would otherwise
// be written as zero-cost expenses, and its employees object is not a list.
function novusModel(cbm) {
  if (!cbm?.general || !Array.isArray(cbm?.products_and_services)) return cbm
  const start = asNumber(cbm.general.first_projection_year, null)
  const horizon = asNumber(cbm.general.projection_horizon, null)
  const end = start !== null && horizon !== null && horizon > 0 ? start + horizon - 1 : null
  return {
    ...cbm,
    metadata: {
      ...(cbm.metadata ?? {}),
      name: cbm.general.company_name || cbm.metadata?.name,
    },
    timeline: {
      startYear: start ?? undefined,
      endYear: end ?? undefined,
    },
    services: [],
    employees: [],
  }
}

export function mapCbmToGamePlan(cbm, fallbackName) {
  cbm = novusModel(cbm)
  const years = timelineYears(cbm);
  const premises = cbm?.premises ?? {};
  const line = cbm?.capacity?.line ?? {};

  return {
    game: {
      name: cbm?.metadata?.name || cbm?.bom?.productName || fallbackName || 'Project',
      startYear: years[0] ?? DEFAULT_START_YEAR,
      endYear: years[years.length - 1] ?? DEFAULT_END_YEAR,
      periods: asNumber(cbm?.timeline?.financingPeriods, DEFAULT_PERIODS),
    },
    years,
    premises: {
      startingMoney: asNumber(premises.startingMoney, 0),
      exchangeRate: firstFinite(premises.fxClose),
      nationalLeadingRate: firstFinite(premises.nationalLeadingRate),
      cpp: firstFinite(premises.cpp),
      cetes: firstFinite(premises.cetes),
      libor: firstFinite(premises.libor),
      nationalInflation: firstFinite(premises.nationalInflation),
      foreignInflation: firstFinite(premises.foreignInflation),
      isr: firstFinite(premises.isr),
      impac: firstFinite(premises.impac),
      ptu: firstFinite(premises.ptu),
      inventoryPct: firstFinite(premises.inventoryPct),
      suppliersPct: firstFinite(premises.suppliersPct),
      shortTermLiabilityPct: firstFinite(premises.shortTermLiabilityPct),
      directProductCostPct: firstFinite(premises.directProductCostPct),
      indirectProductCostPct: firstFinite(premises.indirectProductCostPct),
      salesExpensePct: firstFinite(premises.salesExpensePct),
      adminPct: firstFinite(premises.adminPct),
      demandGrowth: asNumber(cbm?.premises?.demandGrowth),
      depreciationCategories: mapDepreciationCategories(cbm, years),
      yearly: years.map((year, index) => ({
        year,
        exchangeRate: asNumber(premises.fxClose?.[index]),
        nationalLeadingRate: asNumber(premises.nationalLeadingRate?.[index]),
        cpp: asNumber(premises.cpp?.[index]),
        cetes: asNumber(premises.cetes?.[index]),
        libor: asNumber(premises.libor?.[index]),
        nationalInflation: asNumber(premises.nationalInflation?.[index]),
        foreignInflation: asNumber(premises.foreignInflation?.[index]),
        isr: asNumber(premises.isr?.[index]),
        impac: asNumber(premises.impac?.[index]),
        ptu: asNumber(premises.ptu?.[index]),
        inventoryPct: asNumber(premises.inventoryPct?.[index]),
        suppliersPct: asNumber(premises.suppliersPct?.[index]),
        shortTermLiabilityPct: asNumber(premises.shortTermLiabilityPct?.[index]),
        directProductCostPct: asNumber(premises.directProductCostPct?.[index]),
        indirectProductCostPct: asNumber(premises.indirectProductCostPct?.[index]),
        salesExpensePct: asNumber(premises.salesExpensePct?.[index]),
        adminPct: asNumber(premises.adminPct?.[index]),
      })),
    },
    expenses: (cbm?.services ?? []).map((service) => ({
      category: service.category || 'Services',
      subcategory: service.subcategory || service.description || 'Service',
      name: service.description || service.subcategory || 'Service',
      description: service.description || '',
      defaultCost: asNumber(service.monthlyAmount, 0),
      // BUG FIX: "Notes and Considerations" column - existed on the
      // expenses table already, was just never written here.
      notes: service.notes || '',
    })),
    assets: mapAssets(cbm, years),
    employees: mapEmployees(cbm),
    bom: {
      productName: cbm?.bom?.productName || fallbackName || 'Product',
      salePrice: asNumber(cbm?.bom?.salePrice),
      parts: (cbm?.bom?.parts ?? []).map((part) => ({
        code: part.id || 'part',
        material: part.description || part.id || 'Material',
        amount: asNumber(part.quantity, 0),
        price: asNumber(part.cost, 0),
      })),
    },
    demand: {
      yearZeroYear: asNumber(cbm?.demand?.yearZeroYear),
      yearZeroTotal: asNumber(cbm?.demand?.yearZeroTotal),
      monthShares: cbm?.demand?.monthShares ?? [],
      yearZeroOrders: cbm?.demand?.yearZeroOrders ?? [],
      history: cbm?.demand?.history ?? [],
      // COs' "Año Cero | Total" block (see readCOs) - year zero + any real
      // future-year CO totals the Excel gives directly, not just a guess.
      yearlyTotals: cbm?.demand?.yearlyTotals ?? [],
    },
    capacity: {
      // BUG FIX: line.* are now HORIZON_YEARS-indexed arrays (see readCapacidad),
      // so asNumber(array) always fell back to null here, silently dropping
      // every Capacidad value before it ever reached the DB. firstFinite
      // reads the first real value in the series instead - same fallback the
      // scalar `capacity` table's own columns need since they have no year.
      qualityYield: firstFinite(line.qualityYield),
      secondsPerUnit: firstFinite(line.secondsPerUnit),
      hoursShift: firstFinite(line.hoursShift),
      shifts: firstFinite(line.shifts),
      productionLineCount: firstFinite(line.productionLines),
      weekWorkingDays: firstFinite(line.weekWorkingDays),
      yearWorkingMonths: firstFinite(line.yearWorkingMonths),
      // production_line_capacity_yearly (migration 0013): the real per-year
      // Capacidad inputs, so CapacityLineTable-less edits still round-trip
      // through the DB instead of collapsing to the flat scalars above.
      yearly: years.map((year, index) => {
        const yearInputs = {
          secondsPerUnit: asNumber(line.secondsPerUnit?.[index]),
          hoursShift: asNumber(line.hoursShift?.[index]),
          shifts: asNumber(line.shifts?.[index]),
          productionLines: asNumber(line.productionLines?.[index]),
          weekWorkingDays: asNumber(line.weekWorkingDays?.[index]),
          monthsWorkingWeeks: asNumber(line.monthsWorkingWeeks?.[index]),
          yearWorkingMonths: asNumber(line.yearWorkingMonths?.[index]),
        };
        return {
          year,
          qualityYield: asNumber(line.qualityYield?.[index]),
          ...yearInputs,
          annualCapacity: computeAnnualCapacity(yearInputs),
        };
      }),
    },
  };
}
