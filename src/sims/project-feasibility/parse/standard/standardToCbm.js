import {
  DEFAULT_PROJECTION_YEARS,
  DEFAULT_YEAR_ZERO,
  MAX_PROJECTION_YEARS,
  MIN_PROJECTION_YEARS,
  horizonYears,
} from '../../constants.js'
import { createProjectClass } from '../../model/createProjectClass.js'
import { detectYearHeader, toNumberOrUndefined, toStringOrUndefined } from '../cells.js'
import { createYearReport } from '../yearReport.js'
import { tableStorageKey } from './keyMap.js'
import { groupByCategory, hasValues, locate } from './categories.js'

// TECBooks Standard 1.0 → the CBM the InputNovus readers fill. Only the shape
// is shared. Every conversion sits next to the field it affects, with the F1
// value it reproduces. Anything the CBM cannot hold is reported (warning:
// upload allowed, error: upload blocked), never dropped silently.

// PREMISES key → CBM premises field (rates as fractions, like InputNovus).
const PREMISE_FIELDS = {
  exchange_rate: 'fxClose',
  central_bank_policy_rate: 'nationalLeadingRate',
  average_cost_of_funds: 'cpp',
  treasury_bill_rate_28_days: 'cetes',
  interbank_rate_28_days: 'libor',
  inflation_mexico: 'nationalInflation',
  income_tax_rate: 'isr',
  asset_tax_rate: 'impac',
  employee_profit_sharing_rate: 'ptu',
  inflation_abroad: 'foreignInflation',
  inventory: 'inventoryPct',
  accounts_payable: 'suppliersPct',
  short_term_liabilities: 'shortTermLiabilityPct',
  direct_cost: 'directProductCostPct',
  indirect_cost: 'indirectProductCostPct',
  selling_expenses: 'salesExpensePct',
  admin_expenses: 'adminPct',
  depreciation_buildings: 'depreciationBuildings',
  depreciation_machinery: 'depreciationMachinery',
  depreciation_vehicles: 'depreciationTransport',
  depreciation_computer_equipment: 'depreciationCompute',
}

const DEPRECIATION_PREFIX = 'depreciation_'

// Installed capacity key → CBM capacity.line field.
const LINE_FIELDS = {
  production_lines: 'productionLines',
  hours_per_shift: 'hoursShift',
  shifts_per_day: 'shifts',
  operating_days_per_week: 'weekWorkingDays',
  operating_weeks_per_month: 'monthsWorkingWeeks',
  operating_months_per_year: 'yearWorkingMonths',
  quality_yield: 'qualityYield',
}

// The CBM computes civil works as this share of machinery (computeInvestment.js).
const CIVIL_WORKS_SHARE_OF_MACHINERY = 0.35

// Capex category words → legacy asset bucket (transport / buildings / compute).
const BUCKET_BY_WORD = [
  ['building', 'buildings'],
  ['vehicle', 'transport'],
  ['transport', 'transport'],
  ['computer', 'compute'],
]

// Capex category words → the PREMISES depreciation key for that kind of asset.
const DEPRECIATION_KEY_BY_WORD = [
  ['building', 'depreciation_buildings'],
  ['machinery', 'depreciation_machinery'],
  ['vehicle', 'depreciation_vehicles'],
  ['computer', 'depreciation_computer_equipment'],
  ['furniture', 'depreciation_furniture'],
  ['software', 'depreciation_software'],
]

// Expenses "Unit" text → factor to a monthly amount. Other units are not monthly
// and are reported instead of read.
const MONTHLY_FACTOR_BY_UNIT = {
  'pesos per month': 1,
  'pesos per year': 1 / 12,
}

// Days in the vacation-premium convention. F1: 12 days x 0.249 / 360 = 0.0083.
const VACATION_DAY_BASE = 360
// Days in a year for the Christmas bonus. F1: 3.461532 / 12 = 0.288461.
const CHRISTMAS_BONUS_MONTHS = 12

const MONTH_KEYS = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
]

const table = (tables, sheet, title) => tables[tableStorageKey(sheet, title)] ?? null
const rowsOf = (tableObject) => tableObject?.rows ?? []
const textOf = (row, header) => toStringOrUndefined(row?.cells?.[header])
const numberOf = (row, header) => toNumberOrUndefined(row?.cells?.[header])
const yearValue = (row, year) => toNumberOrUndefined(row?.cells?.[String(year)])
const seriesOf = (row, years) => years.map((year) => (row ? yearValue(row, year) : undefined))
const totalOf = (row, years) => seriesOf(row, years).reduce((sum, value) => sum + (value ?? 0), 0)

function bucketFor(categoryLabel) {
  const text = categoryLabel.toLowerCase()
  return BUCKET_BY_WORD.find(([word]) => text.includes(word))?.[1] ?? null
}

function depreciationKeyFor(categoryLabel) {
  const text = categoryLabel.toLowerCase()
  return DEPRECIATION_KEY_BY_WORD.find(([word]) => text.includes(word))?.[1] ?? null
}

/** Warns when some (not all) year cells of a row are blank. */
function checkBlanks(report, where, row, years) {
  if (!row) return
  const blank = years.filter((year) => yearValue(row, year) === undefined)
  if (blank.length && blank.length < years.length) {
    report.warning(`${where}: empty cell in ${blank.join(', ')}`)
  }
}

/** The row keyed `<anything>_<productKey>`, else the row whose Item is the product name. */
function rowForProduct(tableObject, productKey, productName) {
  const rows = rowsOf(tableObject)
  const name = productName.trim().toLowerCase()
  return (
    rows.find((row) => row.key.endsWith(`_${productKey}`))
    ?? rows.find((row) => (textOf(row, 'Item') ?? '').trim().toLowerCase() === name)
    ?? null
  )
}

// Yearly tables the reader takes series from, besides PREMISES.
const YEARLY_TABLES = [
  ['Demand', 'Sales volume by year'],
  ['Demand', 'Sales price by year'],
  ['Capacity', 'Installed capacity by year'],
  ['Investment', 'Capital expenditure plan'],
  ['Expenses', 'Operating expenses by year'],
  ['Employees', 'Headcount by year'],
]

/**
 * Same year rule as the InputNovus readers (yearReport.checkHeader): in every
 * yearly table with data, a header that skips a year, or a horizon year with
 * no column, is an error and blocks the upload. Single-value tables (IMSS,
 * tax tables) have no year columns and are not checked.
 */
export function checkYearColumns(tables, report) {
  const yearly = [
    ...Object.values(tables).filter((item) => item.sheet === 'PREMISES' && item.type === 'yearly series'),
    ...YEARLY_TABLES.map(([sheet, title]) => table(tables, sheet, title)).filter(Boolean),
  ]
  for (const tableObject of yearly) {
    if (!rowsOf(tableObject).some(hasValues)) continue
    const where = `${tableObject.sheet} › ${tableObject.title}`
    const header = detectYearHeader(tableObject.columns)
    if (header) report.checkHeader(where, header)
    else report.error(`${where}: no year columns (the horizon is ${report.years[0]}-${report.years.at(-1)})`)
  }
}

function readGeneral(tables) {
  const general = {}
  for (const row of rowsOf(table(tables, 'General', 'General information'))) {
    const number = numberOf(row, 'Value')
    general[row.key] = number === undefined ? (textOf(row, 'Value') ?? '') : number
  }
  return general
}

/**
 * Horizon from the General sheet. Standard's projection_horizon counts year
 * columns (11 = 2026..2036); the CBM counts the years after year zero
 * (InputNovus N = 10 gives 11 years). So the CBM projection is horizon - 1.
 * Problems are returned, not thrown, so the caller reports them with the rest.
 */
export function standardTimeline(general) {
  const problems = []
  const yearZero = general.first_projection_year
  const horizon = general.projection_horizon
  if (!Number.isInteger(yearZero)) problems.push('General: "First projection year" is missing or not a year')
  if (!Number.isInteger(horizon)) problems.push('General: "Projection horizon (years)" is missing')
  const requested = Number.isInteger(horizon) ? horizon - 1 : DEFAULT_PROJECTION_YEARS
  if (requested < MIN_PROJECTION_YEARS || requested > MAX_PROJECTION_YEARS) {
    problems.push(`General: projection horizon ${horizon} is outside the supported ${MIN_PROJECTION_YEARS + 1}-${MAX_PROJECTION_YEARS + 1} years`)
  }
  const safeYearZero = Number.isInteger(yearZero) ? yearZero : DEFAULT_YEAR_ZERO
  const projectionYears = Math.min(MAX_PROJECTION_YEARS, Math.max(MIN_PROJECTION_YEARS, requested))
  return {
    yearZero: safeYearZero,
    projectionYears,
    years: horizonYears(safeYearZero, projectionYears),
    problems,
  }
}

function fillPremises(tables, project, years, report) {
  const unmapped = []
  for (const tableObject of Object.values(tables).filter((item) => item.sheet === 'PREMISES')) {
    for (const row of rowsOf(tableObject)) {
      // Every depreciation row is also kept by its suffix (vehicles, furniture…),
      // so a capex category finds its rate by name, including the four fixed fields.
      if (row.key.startsWith(DEPRECIATION_PREFIX)) {
        project.premises.depreciationByCategory[row.key.slice(DEPRECIATION_PREFIX.length)] = seriesOf(row, years)
      }
      if (row.key in PREMISE_FIELDS) {
        project.premises[PREMISE_FIELDS[row.key]] = seriesOf(row, years)
        checkBlanks(report, `PREMISES · ${row.key}`, row, years)
      } else if (!row.key.startsWith(DEPRECIATION_PREFIX) && hasValues(row)) {
        unmapped.push(row.key)
      }
    }
  }
  if (unmapped.length) {
    const shown = unmapped.slice(0, 8).join(', ')
    report.warning(`PREMISES: ${unmapped.length} rows with values have no CBM field yet, not read (${shown}${unmapped.length > 8 ? ', …' : ''})`)
  }
}

/** Demand → CBM demand. One product only; more is an error (no silent drop). */
function fillDemand(tables, project, years, report, unsupported) {
  for (const row of rowsOf(table(tables, 'Demand', 'Monthly seasonality'))) {
    const index = MONTH_KEYS.indexOf(row.key)
    if (index < 0) continue
    project.demand.monthShares[index] = numberOf(row, '% of annual volume')
    project.demand.yearZeroOrders[index] = numberOf(row, 'Year 1 volume (optional)') ?? 0
  }

  const products = rowsOf(table(tables, 'Demand', 'Products and services'))
  if (products.length > 1) {
    const message = `Demand: the Standard file has ${products.length} products; the CBM supports one product per project for now`
    report.error(message)
    unsupported.push(message)
  }
  const product = products[0] ?? null
  if (!product) {
    report.error('Demand: "Products and services" has no product')
    return null
  }
  const productName = textOf(product, 'Product') ?? ''

  const volume = rowForProduct(table(tables, 'Demand', 'Sales volume by year'), product.key, productName)
  const volumeSeries = seriesOf(volume, years)
  // CBM yearlyTotals are the orders per year (InputNovus COs); Standard's sales volume is that number.
  project.demand.yearlyTotals = years
    .map((year, index) => ({ year, total: volumeSeries[index] }))
    .filter((row) => row.total !== undefined)
  project.demand.yearZeroYear = years[0]
  project.demand.yearZeroTotal = volumeSeries[0]

  const history = new Map()
  for (const row of rowsOf(table(tables, 'Demand', 'Historical sales'))) {
    const year = numberOf(row, 'Year')
    const total = numberOf(row, 'Volume')
    if (year === undefined || total === undefined) continue
    history.set(year, (history.get(year) ?? 0) + total)
  }
  project.demand.history = [...history.entries()].map(([year, total]) => ({ year, total }))

  return { product, productName }
}

function fillBom(tables, project, { product, productName }, years) {
  project.bom.productName = productName
  const priceRow = rowForProduct(table(tables, 'Demand', 'Sales price by year'), product.key, productName)
  project.bom.salePrice = seriesOf(priceRow, years)[0]
  const target = productName.toLowerCase()
  project.bom.parts = rowsOf(table(tables, 'Bill of Materials', 'Bill of materials'))
    .filter((part) => {
      const label = (textOf(part, 'Product') ?? '').trim().toLowerCase()
      return label === target || label === product.key.toLowerCase()
    })
    .map((part) => ({
      id: part.key,
      description: textOf(part, 'Component') ?? '',
      quantity: numberOf(part, 'Quantity per unit'),
      cost: numberOf(part, 'Unit cost'),
    }))
}

/**
 * Capacity: line parameters by year, and one machine per row of "Processes and
 * productive resources". A machine's purchase cost is not on this sheet: Standard
 * keeps it in Investment › Capital expenditure plan, so the machine's own
 * acquisition is zero here (no double count).
 */
function fillCapacity(tables, project, years, report) {
  const byKey = Object.fromEntries(rowsOf(table(tables, 'Capacity', 'Installed capacity by year')).map((row) => [row.key, row]))
  for (const [key, field] of Object.entries(LINE_FIELDS)) {
    if (!byKey[key]) continue
    project.capacity.line[field] = seriesOf(byKey[key], years)
    checkBlanks(report, `Capacity · ${key}`, byKey[key], years)
  }
  // Standard gives units per hour; the CBM keeps seconds per unit.
  if (byKey.units_per_hour) {
    project.capacity.line.secondsPerUnit = seriesOf(byKey.units_per_hour, years).map((uph) => (uph > 0 ? 3600 / uph : undefined))
    checkBlanks(report, 'Capacity · units_per_hour', byKey.units_per_hour, years)
  }

  for (const row of rowsOf(table(tables, 'Capacity', 'Processes and productive resources'))) {
    if (!hasValues(row)) continue
    project.capacity.machines.push({
      code: row.key,
      description: textOf(row, 'Description') ?? row.key,
      processSeconds: numberOf(row, 'Process time (seconds)'),
      operators: numberOf(row, 'Operators or units'),
      cycleTime: numberOf(row, 'Cycle time (seconds)'),
      acquisitionByYear: years.map(() => 0),
    })
  }
}

/**
 * Capital expenditure plan → assets, grouped by the Category text. A row added
 * under a category is read with the rest. The CBM keeps the gross value in
 * service, so each asset is the running total of its spend.
 *
 * "Machinery installation and civil works" is not read as an asset: the CBM
 * already adds civil works at 35% of machinery. If the typed amount is not that
 * 35%, a warning says so.
 */
function fillAssets(tables, project, years, report) {
  const plan = table(tables, 'Investment', 'Capital expenditure plan')
  const { column, groups, unlabeled } = groupByCategory(plan, ['Category', 'Asset class'])
  if (!column) report.error('Investment: "Capital expenditure plan" has no Category column')
  for (const row of unlabeled) {
    if (hasValues(row)) report.warning(`${locate(row)}: no category, not read`)
  }

  const isCivilWorks = (row) => /installation|civil works/i.test(textOf(row, 'Item') ?? '')
  const machineryRows = [...groups.values()]
    .filter(({ label }) => /machinery/i.test(label))
    .flatMap(({ rows }) => rows.filter((row) => !isCivilWorks(row)))
  const civilRows = [...groups.values()].flatMap(({ rows }) => rows.filter(isCivilWorks))
  if (civilRows.length) {
    const typed = civilRows.reduce((sum, row) => sum + totalOf(row, years), 0)
    const machinery = machineryRows.reduce((sum, row) => sum + totalOf(row, years), 0)
    if (Math.abs(typed - CIVIL_WORKS_SHARE_OF_MACHINERY * machinery) > 1) {
      report.warning(
        `Investment: civil works typed at ${Math.round(typed)} but the CBM computes ${CIVIL_WORKS_SHARE_OF_MACHINERY * 100}% of machinery (${Math.round(CIVIL_WORKS_SHARE_OF_MACHINERY * machinery)}); the CBM value is used`,
      )
    }
  }

  for (const { label, rows } of groups.values()) {
    const bucket = bucketFor(label)
    project.assets.byCategory[label] ??= []
    // The category's depreciation rate: the PREMISES row for the same kind of asset.
    const rateKey = depreciationKeyFor(label)
    const rate = rateKey ? project.premises.depreciationByCategory[rateKey.slice(DEPRECIATION_PREFIX.length)] : undefined
    if (rate) project.premises.depreciationByCategory[label] = rate
    for (const row of rows) {
      if (isCivilWorks(row)) continue
      let running = 0
      const acquisitionByYear = seriesOf(row, years).map((spend) => {
        running += spend ?? 0
        return running
      })
      const asset = { name: textOf(row, 'Item') ?? row.key, acquisitionByYear }
      project.assets.byCategory[label].push(asset)
      if (bucket) project.assets[bucket].push(asset)
    }
  }
}

/**
 * Positions → employees. Standard's benefits are rates of the monthly salary
 * (IMSS, housing fund, vouchers, savings, cafeteria), which the CBM uses as
 * they are. Two Standard fields are days and need converting to the CBM's rate:
 *   aguinaldo = Christmas bonus days / 12      (rate of the daily wage, salary / 30)
 *   primaVacacional = vacation days x premium / 360   (rate of the monthly salary)
 * Each reproduces the F1 value: 0.288461 and 0.0083.
 */
function fillEmployees(tables, project, years, report) {
  const headcount = Object.fromEntries(rowsOf(table(tables, 'Employees', 'Headcount by year')).map((row) => [row.key, row]))
  for (const row of rowsOf(table(tables, 'Employees', 'Positions and benefits'))) {
    const count = headcount[`headcount_${row.key}`]
    const christmasDays = numberOf(row, 'Christmas bonus (days)') ?? 0
    const vacationDays = numberOf(row, 'Vacation days') ?? 0
    const vacationPremium = numberOf(row, 'Vacation premium') ?? 0
    project.employees.push({
      name: textOf(row, 'Position') ?? row.key,
      // Classification ("Direct labor", "Indirect labor", "Engineering", "Administration") is the
      // label applyDerivedBase reads; Area alone (Operations, Sales…) does not classify.
      type: textOf(row, 'Classification') ?? textOf(row, 'Area') ?? '',
      percepcion: numberOf(row, 'Monthly base salary'),
      imss: numberOf(row, 'Social security (employer)'),
      infonavit: numberOf(row, 'Housing fund (employer)'),
      valesDespensa: numberOf(row, 'Grocery vouchers'),
      primaVacacional: (vacationDays * vacationPremium) / VACATION_DAY_BASE,
      fondoAhorro: numberOf(row, 'Savings fund'),
      comedor: numberOf(row, 'Cafeteria'),
      aguinaldo: christmasDays / CHRISTMAS_BONUS_MONTHS,
      isr: numberOf(row, 'Income tax withheld'),
      cantidad: count ? (yearValue(count, years[0]) ?? 0) : 1,
    })
    if (count) checkBlanks(report, `Employees · ${row.key}`, count, years)
    else report.warning(`${locate(row)}: no headcount row "headcount_${row.key}"; counted as 1 person`)
  }
}

/**
 * Expenses → services. Each row's Unit says how its amount counts. Monthly
 * units are used as they are; "pesos per year" is divided by 12. Rows with
 * another unit (per unit sold, percent of revenue) are reported, not read.
 * The CBM keeps one monthly amount per service: the year-zero value.
 */
function fillServices(tables, project, years, report) {
  for (const row of rowsOf(table(tables, 'Expenses', 'Operating expenses by year'))) {
    if (!hasValues(row)) continue
    const unit = (textOf(row, 'Unit') ?? '').trim().toLowerCase()
    const factor = MONTHLY_FACTOR_BY_UNIT[unit]
    const yearZero = yearValue(row, years[0])
    if (factor === undefined) {
      report.warning(`${locate(row)}: unit "${unit || 'empty'}" is not a monthly amount; not read as a service`)
      continue
    }
    if (yearZero === undefined) {
      report.warning(`${locate(row)}: no year-zero amount; not read as a service`)
      continue
    }
    project.services.push({
      category: textOf(row, 'Category') ?? '',
      subcategory: textOf(row, 'Category') ?? '',
      description: textOf(row, 'Item') ?? row.key,
      monthlyAmount: yearZero * factor,
      notes: '',
    })
  }
}

/**
 * Financing › Loans → the CBM's financing term. The CBM finances the investment
 * in full at the reference rate; Standard's term (months) is the financing
 * periods. Only one loan is supported; a share other than 100% is reported.
 */
function fillFinancing(tables, project, years, report) {
  const loans = rowsOf(table(tables, 'Financing', 'Loans')).filter(hasValues)
  if (loans.length > 1) {
    report.error(`Financing: ${loans.length} loans; the CBM supports one loan for now`)
  }
  const loan = loans[0]
  if (!loan) return
  const term = numberOf(loan, 'Term (months)')
  if (term === undefined) {
    report.error(`${locate(loan)}: the loan has no term in months`)
  } else {
    project.timeline.financingPeriods = term
  }
  const share = numberOf(loan, '% of investment financed')
  if (share !== undefined && share !== 1) {
    report.warning(`${locate(loan)}: ${Math.round(share * 100)}% of the investment financed; the CBM finances 100%`)
  }
  const drawdown = numberOf(loan, 'Drawdown year')
  if (drawdown !== undefined && drawdown !== years[0]) {
    report.warning(`${locate(loan)}: drawdown in ${drawdown}; the CBM draws the loan in year zero (${years[0]})`)
  }
}

/**
 * Standard 1.0 workbook (readStandardWorkbook output) → { project, problems,
 * yearZero, report }. `project` has the CBM shape from createProjectClass, filled
 * with raw values, before applyDerivedBase and the shared validation run.
 * `problems` are the General-sheet errors; `project` is still returned so the
 * caller can show them with the rest.
 */
export function standardToCbm(captured, { fileName, yearZero, projectionYears } = {}) {
  const tables = captured?.tables ?? {}
  const general = readGeneral(tables)
  const fromFile = standardTimeline(general)
  // The upload page can pick another year zero / projection, as with InputNovus.
  // The file's own General values are the suggestion; a different pick is reported.
  const picked = {
    yearZero: Number.isInteger(yearZero) ? yearZero : fromFile.yearZero,
    projectionYears: Number.isInteger(projectionYears)
      ? Math.min(MAX_PROJECTION_YEARS, Math.max(MIN_PROJECTION_YEARS, projectionYears))
      : fromFile.projectionYears,
  }
  const timeline = {
    ...picked,
    years: horizonYears(picked.yearZero, picked.projectionYears),
    problems: fromFile.problems,
  }
  const report = createYearReport(timeline.years)
  if (picked.yearZero !== fromFile.yearZero || picked.projectionYears !== fromFile.projectionYears) {
    report.warning(
      `General: the file says ${fromFile.yearZero} + ${fromFile.projectionYears} years; reading it as ${picked.yearZero} + ${picked.projectionYears} years as selected`,
    )
  }

  checkYearColumns(tables, report)

  const project = createProjectClass({ fileName, years: timeline.years })
  project.metadata.source = 'standard-excel'
  project.metadata.standardVersion = general.standard_version ?? ''
  project.metadata.name = String(general.company_name ?? '')
  project.premises.startingMoney = general.initial_cash_balance ?? undefined

  fillPremises(tables, project, timeline.years, report)
  // What the CBM cannot represent (not a data mistake the user can fix):
  // the caller can then read the file with another strategy.
  const unsupported = []
  const selected = fillDemand(tables, project, timeline.years, report, unsupported)
  if (selected) fillBom(tables, project, selected, timeline.years)
  fillCapacity(tables, project, timeline.years, report)
  fillAssets(tables, project, timeline.years, report)
  fillEmployees(tables, project, timeline.years, report)
  fillServices(tables, project, timeline.years, report)
  fillFinancing(tables, project, timeline.years, report)

  for (const [sheet, title] of [
    ['Demand', 'Other income by year'],
    ['Financing', 'Capital contributions by year'],
  ]) {
    if (rowsOf(table(tables, sheet, title)).length) {
      report.warning(`${sheet}: "${title}" is not mapped into the CBM yet`)
    }
  }

  return {
    project,
    report,
    problems: timeline.problems,
    unsupported,
    // Same shape as InputNovus (parse/yearZero.js): candidates are { sheet, firstYear }.
    yearZero: {
      selected: timeline.yearZero,
      suggested: fromFile.yearZero,
      candidates: [{ sheet: 'General', firstYear: fromFile.yearZero }],
      projectionYears: timeline.projectionYears,
    },
  }
}
