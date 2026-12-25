import { normalizeLabel } from '../../../parse/cells.js'
import { PREMISE_KEYS } from './standardSections.js'
import { PLANT_CALENDAR, bottleneckSeconds, calendarRow, processRouting } from '../../components/standard/processRouting.js'

/**
 * Standard sections → the CBM fields the feasibility models and the worker
 * (cbm-to-game.mapper.js) read today, i.e. the Novus field names. Same inputs
 * give the same results as the Novus workbook (standardReader.test.js checks
 * F1 Standard against case1 Novus, statement by statement).
 *
 * Where the Standard says MORE than Novus can hold (yield on the BOM cost,
 * monthly proration, per-unit / % of revenue expenses, headcount by year,
 * several products...) the Novus meaning is kept and a warning says what is
 * not used yet - documented in .agents/technical-debt.md.
 */

const yearValues = (byYear, years) => years.map((year) => byYear?.[year] ?? undefined)

/** Premises CBM field (Novus) → Standard semantic name (PREMISE_KEYS). */
const PREMISE_FIELDS = {
  fxClose: 'exchangeRate',
  nationalLeadingRate: 'policyRate',
  cpp: 'costOfFunds',
  cetes: 'cetes',
  libor: 'usdReferenceRate',
  nationalInflation: 'inflationMx',
  foreignInflation: 'inflationAbroad',
  isr: 'isr',
  impac: 'assetTax',
  ptu: 'ptu',
  inventoryPct: 'inventoryPct',
  suppliersPct: 'payablesPct',
  shortTermLiabilityPct: 'shortTermLiabilitiesPct',
  directProductCostPct: 'directCostPct',
  indirectProductCostPct: 'indirectCostPct',
  salesExpensePct: 'sellingExpensesPct',
  adminPct: 'administrativeExpensesPct',
}

/** The four depreciation fields every Novus model reads, by Standard asset class label. */
const DEPRECIATION_FIELDS = [
  ['depreciationBuildings', /building/],
  ['depreciationMachinery', /machinery/],
  ['depreciationTransport', /vehicle|transport/],
  ['depreciationCompute', /computer/],
]

function premisesOf(model, years) {
  const { series, depreciationRates } = model.premises
  const premises = {}
  for (const [field, name] of Object.entries(PREMISE_FIELDS)) {
    premises[field] = yearValues(series[PREMISE_KEYS[name]]?.byYear, years)
  }
  const depreciationByCategory = {}
  for (const [label, byYear] of Object.entries(depreciationRates)) {
    depreciationByCategory[label] = yearValues(byYear, years)
  }
  for (const [field, pattern] of DEPRECIATION_FIELDS) {
    const label = Object.keys(depreciationRates).find((candidate) => pattern.test(normalizeLabel(candidate)))
    premises[field] = label ? depreciationByCategory[label] : years.map(() => undefined)
  }
  premises.depreciationByCategory = depreciationByCategory
  premises.startingMoney = model.general.initialCash
  premises.demandGrowth = series[PREMISE_KEYS.demandGrowth]?.byYear?.[years[0]] ?? undefined
  return premises
}

function demandOf(model, years, warnings) {
  const { products, seasonality, history } = model.demand
  if (products.length > 1) {
    warnings.push(`Demand: ${products.length} products - only "${products[0].name}" is calculated for now`)
  }
  const product = products[0]
  const monthly = seasonality.slice(0, 12)
  const yearlyTotals = years
    .map((year) => ({ year, total: product?.volume?.[year] }))
    .filter(({ total }) => typeof total === 'number')
  return {
    monthShares: Array.from({ length: 12 }, (_, index) => monthly[index]?.share),
    yearZeroOrders: Array.from({ length: 12 }, (_, index) => monthly[index]?.firstYearVolume ?? 0),
    history: history
      .filter(({ year, volume }) => typeof year === 'number' && typeof volume === 'number')
      .map(({ year, volume }) => ({ year, total: volume })),
    yearlyTotals,
    yearZeroYear: years[0],
    yearZeroTotal: yearlyTotals.find(({ year }) => year === years[0])?.total,
  }
}

function capacityOf(model, years) {
  const { installed, processes } = model.capacity
  const line = { qualityYield: yearValues(installed.quality_yield?.byYear, years) }
  for (const [field, , pattern] of PLANT_CALENDAR) {
    line[field] = yearValues(calendarRow(installed, pattern)?.byYear, years)
  }
  // Novus stores seconds per unit; the Standard, units per hour. Without a
  // units-per-hour row (Transformative), the bottleneck process sets it (op_05).
  const bottleneck = bottleneckSeconds(processRouting(model.capacity, years), years)
  line.secondsPerUnit = yearValues(installed.units_per_hour?.byYear, years).map((units, index) =>
    typeof units === 'number' && units > 0 ? 3600 / units : installed.units_per_hour ? undefined : bottleneck[index],
  )
  return {
    line,
    machines: processes.map((process) => ({
      code: process.key ?? process.description,
      description: process.description,
      processSeconds: process.processSeconds,
      operators: process.operators,
      cycleTime: process.cycleSeconds,
      // Machinery cost comes from Investment (capex / fixed assets), not here.
      acquisitionByYear: years.map(() => undefined),
    })),
    excelAnnualCapacity: installed.installed_capacity ? yearValues(installed.installed_capacity.byYear, years) : undefined,
  }
}

function bomOf(model, years) {
  const product = model.demand.products[0]
  return {
    productName: product?.name ?? '',
    salePrice: product?.price?.[years[0]] ?? undefined,
    // Novus BOM cost = quantity x unit cost (no yield) - kept, see header.
    parts: model.bom.items.map((item) => ({
      id: item.key ?? '',
      description: item.component ?? '',
      quantity: item.quantityPerUnit,
      cost: item.unitCost,
    })),
  }
}

/** Installation / civil works are calculated by the model (civilWorksRate), never read as an asset. */
const INSTALLATION_PATTERN = /installation|civil works|instalacion|obra civil/

/** Purchases by year → the Novus convention: gross value in service, repeated every year after purchase. */
function inService(purchases) {
  let total = 0
  return purchases.map((value) => {
    total += typeof value === 'number' ? value : 0
    return total
  })
}

function assetsOf(model, years, warnings) {
  const byCategory = {}
  const add = (category, name, purchases) => {
    if (!purchases.some((value) => typeof value === 'number' && value !== 0)) return
    ;(byCategory[category] ??= []).push({ name, acquisitionByYear: inService(purchases) })
  }
  // Fixed-asset list first; the capex plan only for classes the list does not have.
  const listed = new Set()
  for (const asset of model.fixedAssets) {
    if (!asset.assetClass || INSTALLATION_PATTERN.test(normalizeLabel(asset.description))) continue
    const amount = asset.totalAmount ?? (asset.quantity ?? 1) * (asset.unitCost ?? 0)
    const purchaseYear = asset.purchaseYear ?? years[0]
    add(asset.assetClass, asset.description ?? asset.key, years.map((year) => (year === purchaseYear ? amount : 0)))
    listed.add(asset.assetClass)
  }
  for (const row of model.capex) {
    if (!row.assetClass || listed.has(row.assetClass)) continue
    if (INSTALLATION_PATTERN.test(normalizeLabel(row.item))) continue
    add(row.assetClass, row.item ?? row.key, yearValues(row.byYear, years))
  }
  const installation = model.capex.find((row) => INSTALLATION_PATTERN.test(normalizeLabel(row.item)))
  if (installation && Object.values(installation.byYear).some((value) => value)) {
    warnings.push(
      'Investment › Machinery installation and civil works is calculated as a % of machinery (Industry › machinery_installation_rate), not read',
    )
  }
  const ofClass = (pattern) =>
    Object.entries(byCategory)
      .filter(([label]) => pattern.test(normalizeLabel(label)))
      .flatMap(([, assets]) => assets)
  return {
    transport: ofClass(/vehicle|transport/),
    buildings: ofClass(/building/),
    compute: ofClass(/computer/),
    byCategory,
  }
}

/** Standard Classification → the labor class the models use (derivedBase.employees[].category). */
const LABOR_CLASS = [
  ['direct', 'direct'],
  ['indirect', 'indirect'],
  ['engineer', 'engineering'],
  ['administ', 'administrative'],
  // Novus has no sales class: sales staff are non-production (administrative) payroll.
  ['sales', 'administrative'],
]

function laborClassOf(classification) {
  const text = normalizeLabel(classification)
  // startsWith only: "indirect labor" contains "direct".
  return LABOR_CLASS.find(([prefix]) => text.startsWith(prefix))?.[1] ?? null
}

function employeesOf(model, years, warnings) {
  return model.positions.map((position) => {
    const benefit = (label) => {
      const value = position.benefits[label]
      return typeof value === 'number' ? value : undefined
    }
    const headcount = yearValues(position.headcount, years)
    const counts = new Set(headcount.filter((value) => typeof value === 'number'))
    if (counts.size > 1) {
      warnings.push(`Employees › ${position.title}: headcount changes by year - the first year (${headcount[0]}) is used for now`)
    }
    const category = laborClassOf(position.classification)
    if (!category) {
      warnings.push(`Employees › ${position.title}: classification "${position.classification ?? ''}" is not used by the Manufacturing model`)
    }
    const vacationDays = benefit('vacation days')
    const vacationPremium = benefit('vacation premium')
    const bonusDays = benefit('christmas bonus (days)')
    return {
      name: position.title,
      type: normalizeLabel(position.area) || undefined,
      category,
      percepcion: position.monthlySalary,
      imss: benefit('social security (employer)'),
      infonavit: benefit('housing fund (employer)'),
      valesDespensa: benefit('grocery vouchers'),
      // Novus rates per month: vacation premium = days x premium / 360, bonus = days per year / 12.
      primaVacacional: vacationDays !== undefined && vacationPremium !== undefined ? (vacationDays * vacationPremium) / 360 : undefined,
      aguinaldo: bonusDays !== undefined ? bonusDays / 12 : undefined,
      fondoAhorro: benefit('savings fund'),
      comedor: benefit('cafeteria'),
      isr: benefit('income tax withheld'),
      cantidad: headcount.find((value) => typeof value === 'number') ?? 1,
    }
  })
}

const MONTHLY_UNIT = /per month/

function servicesOf(model, years, warnings) {
  const services = []
  for (const expense of model.expenses) {
    const values = yearValues(expense.byYear, years)
    const hasValue = values.some((value) => typeof value === 'number' && value !== 0)
    const unit = normalizeLabel(expense.unit)
    if (MONTHLY_UNIT.test(unit) && !/per (unit|employee)/.test(unit)) {
      if (!hasValue) continue
      services.push({
        category: expense.category ?? '',
        subcategory: expense.item ?? '',
        description: expense.item ?? '',
        monthlyAmount: values[0] ?? 0,
        notes: '',
      })
    } else if (hasValue) {
      warnings.push(`Expenses › ${expense.item}: unit "${expense.unit}" is not calculated yet (only pesos per month)`)
    }
  }
  return services
}

/** Every Novus CBM field the models read, from a Standard model. */
export function toNovusFields(model, years, warnings = []) {
  return {
    premises: premisesOf(model, years),
    demand: demandOf(model, years, warnings),
    capacity: capacityOf(model, years),
    bom: bomOf(model, years),
    assets: assetsOf(model, years, warnings),
    employees: employeesOf(model, years, warnings),
    services: servicesOf(model, years, warnings),
  }
}
