import { normalizeLabel, toNumberOrUndefined } from '../../../parse/cells.js'
import { BusinessFamily } from '../../Project.js'
import { cellOf, findSheet, numberOf, tablesMatching, textOf } from './standardTables.js'

/**
 * Meaning layer of the Standard 1.0 reader: generic tables (standardTables.js)
 * → the Project sections of documentation/cbm-refactor/datos_poo.mmd, as plain
 * JSON (it is stored in the CBM).
 *
 * Rules (users add rows AND tables to every sheet):
 * - A section reads EVERY table whose title matches, not just the first.
 * - Rows are classified by their own Category/Item text, never by a fixed key
 *   list. Known keys only give a name to a value (PREMISE_KEYS); unknown keys
 *   stay in the generic maps.
 * - Every table, matched or not, is still in `cbm.standard` (lossless).
 */

/** Business family label (General › business_family) → enum value. */
const FAMILY_BY_LABEL = [
  ['transformative', BusinessFamily.TRANSFORMATIVE],
  ['manufactur', BusinessFamily.MANUFACTURING],
  ['agri', BusinessFamily.AGRIBUSINESS],
  ['real estate', BusinessFamily.REAL_ESTATE],
  ['human capital', BusinessFamily.HUMAN_CAPITAL],
  ['education', BusinessFamily.HUMAN_CAPITAL],
  ['energ', BusinessFamily.ENERGY],
]

export function familyOf(label) {
  const text = normalizeLabel(label)
  return FAMILY_BY_LABEL.find(([fragment]) => text.includes(fragment))?.[1] ?? null
}

/** Premises the model needs by name → Standard key. Every other row stays in `premises.series`. */
export const PREMISE_KEYS = {
  exchangeRate: 'exchange_rate',
  policyRate: 'central_bank_policy_rate',
  interbankRate: 'interbank_rate_28_days',
  costOfFunds: 'average_cost_of_funds',
  cetes: 'treasury_bill_rate_28_days',
  usdReferenceRate: 'us_dollar_reference_rate',
  inflationMx: 'inflation_mexico',
  inflationAbroad: 'inflation_abroad',
  isr: 'income_tax_rate',
  ptu: 'employee_profit_sharing_rate',
  assetTax: 'asset_tax_rate',
  payrollTax: 'payroll_tax_rate',
  minimumMarketRate: 'minimum_market_rate',
  riskPremium: 'risk_premium',
  inventoryPct: 'inventory',
  payablesPct: 'accounts_payable',
  receivablesPct: 'accounts_receivable',
  shortTermLiabilitiesPct: 'short_term_liabilities',
  directCostPct: 'direct_cost',
  indirectCostPct: 'indirect_cost',
  sellingExpensesPct: 'selling_expenses',
  administrativeExpensesPct: 'administrative_expenses',
  salaryIncrease: 'annual_salary_increase',
  priceIncrease: 'annual_price_increase',
  demandGrowth: 'annual_volume_growth',
  materialCostIncrease: 'annual_material_cost_increase',
}

const LABEL_COLUMNS = ['item', 'variable', 'description', 'position', 'product', 'month', 'process', 'question']

const rowId = (row) => row.key ?? `row_${row.row}`

function labelOf(row) {
  const label = textOf(row, ...LABEL_COLUMNS)
  if (label !== undefined) return label
  return Object.values(row.cells).find((value) => typeof value === 'string')
}

const isYearly = (table) => table.years.length > 0
const isValueTable = (table) => !isYearly(table) && table.columns.some((column) => column.id === 'value')

const source = (table, row) => ({ table: table.title, row: row.row })

/** Every yearly row of `tables`: { [key]: { label, category, unit, byYear, table, row } }. */
function seriesOf(tables) {
  const series = {}
  for (const table of tables.filter(isYearly)) {
    for (const row of table.rows) {
      series[rowId(row)] = {
        label: labelOf(row),
        category: textOf(row, 'category'),
        unit: textOf(row, 'unit'),
        byYear: row.byYear,
        ...source(table, row),
      }
    }
  }
  return series
}

/** Every Key | Variable | Value row of `tables`: { [key]: { label, value, unit, table, row } }. */
function parametersOf(tables) {
  const parameters = {}
  for (const table of tables.filter(isValueTable)) {
    for (const row of table.rows) {
      parameters[rowId(row)] = {
        label: labelOf(row),
        value: cellOf(row, 'value') ?? null,
        unit: textOf(row, 'unit'),
        ...source(table, row),
      }
    }
  }
  return parameters
}

/** Any other table (brackets, lists...): { [title]: [{ key, ...cells, row }] }. */
function listsOf(tables) {
  const lists = {}
  for (const table of tables.filter((candidate) => !isYearly(candidate) && !isValueTable(candidate))) {
    lists[table.title] = table.rows.map((row) => ({ key: row.key, ...row.cells, row: row.row }))
  }
  return lists
}

/** Every table of a sheet split by shape - what a section does not name is still reachable here. */
function genericSheet(sheet) {
  const tables = sheet?.tables ?? []
  return { series: seriesOf(tables), parameters: parametersOf(tables), lists: listsOf(tables) }
}

function rowsOf(sheet, fragment, keep = () => true) {
  return tablesMatching(sheet, fragment)
    .filter(keep)
    .flatMap((table) => table.rows.map((row) => ({ table, row })))
}

const notYearly = (table) => !isYearly(table)

// ── General ─────────────────────────────────────────────────────────────────

export function readGeneral(sheets) {
  const { parameters } = genericSheet(findSheet(sheets, 'General'))
  const value = (key) => parameters[key]?.value ?? undefined
  const familyLabel = value('business_family')
  return {
    companyName: value('company_name') ?? '',
    familyLabel: familyLabel ?? '',
    family: familyOf(familyLabel),
    country: value('country'),
    currency: value('currency'),
    firstProjectionYear: toNumberOrUndefined(value('first_projection_year')),
    horizon: toNumberOrUndefined(value('projection_horizon')),
    firstOperatingYear: toNumberOrUndefined(value('first_operating_year')),
    operationsStartMonth: toNumberOrUndefined(value('operations_start_month')),
    initialCash: toNumberOrUndefined(value('initial_cash_balance')),
    standardVersion: value('standard_version'),
    // Rows a user added to General keep their value too.
    values: Object.fromEntries(Object.entries(parameters).map(([key, entry]) => [key, entry.value])),
  }
}

// ── Premises ────────────────────────────────────────────────────────────────

/** "Tax depreciation" rows → tax, other "...depreciation..." rows → accounting. By row Category, then table title. */
function depreciationKind(entry) {
  const text = normalizeLabel(entry.category || entry.table)
  if (!text.includes('depreciation') && !text.includes('amortization')) return null
  return text.includes('tax') ? 'tax' : 'accounting'
}

export function readPremises(sheets) {
  const generic = genericSheet(findSheet(sheets, 'PREMISES'))
  const depreciationRates = {}
  const taxDepreciationRates = {}
  for (const entry of Object.values(generic.series)) {
    const kind = depreciationKind(entry)
    if (!kind || !entry.label) continue
    ;(kind === 'tax' ? taxDepreciationRates : depreciationRates)[entry.label] = entry.byYear
  }
  return { ...generic, depreciationRates, taxDepreciationRates }
}

// ── Demand ──────────────────────────────────────────────────────────────────

/**
 * The product's yearly row: the one whose Item is the product name, else the
 * one whose key is the product key or ends with `_<product key>` (a bare
 * suffix would give "graduate" the "enrollment_undergraduate" row).
 */
function rowOfProduct(product, rows) {
  const name = normalizeLabel(product.name)
  const byName = rows.find((row) => name && normalizeLabel(textOf(row, 'item')) === name)
  if (byName || !product.key) return byName
  return rows.find((row) => row.key === product.key || row.key?.endsWith(`_${product.key}`))
}

export function readDemand(sheets) {
  const sheet = findSheet(sheets, 'Demand')
  const products = rowsOf(sheet, 'product', notYearly).map(({ row }) => ({
    key: row.key,
    name: textOf(row, 'product') ?? labelOf(row) ?? '',
    salesUnit: textOf(row, 'sales unit'),
    volume: {},
    price: {},
  }))
  const volumeRows = rowsOf(sheet, 'volume', isYearly).map(({ row }) => row)
  const priceRows = rowsOf(sheet, 'price', isYearly).map(({ row }) => row)
  for (const product of products) {
    product.volume = rowOfProduct(product, volumeRows)?.byYear ?? {}
    product.price = rowOfProduct(product, priceRows)?.byYear ?? {}
  }

  const seasonality = rowsOf(sheet, 'seasonality', notYearly).map(({ row }) => ({
    key: row.key,
    month: textOf(row, 'month') ?? labelOf(row),
    share: numberOf(row, '% of annual volume', '%'),
    firstYearVolume: numberOf(row, 'year 1 volume'),
    // Family variants (e.g. Real Estate: one column per business model).
    values: row.cells,
  }))

  const history = rowsOf(sheet, 'historical', notYearly).map(({ row }) => ({
    year: numberOf(row, 'year'),
    product: textOf(row, 'product'),
    volume: numberOf(row, 'volume'),
  }))

  const matched = new Set([...volumeRows, ...priceRows])
  const otherIncome = rowsOf(sheet, 'other income', isYearly).map(({ row }) => ({
    key: row.key,
    label: labelOf(row),
    byYear: row.byYear,
  }))
  // Yearly rows of any other Demand table (a user-added one included).
  const otherSeries = Object.fromEntries(
    (sheet?.tables ?? [])
      .filter((table) => isYearly(table) && !/other income/.test(normalizeLabel(table.title)))
      .flatMap((table) => table.rows.filter((row) => !matched.has(row)).map((row) => [rowId(row), row.byYear])),
  )

  return { products, seasonality, history, otherIncome, otherSeries }
}

// ── Capacity ────────────────────────────────────────────────────────────────

export function readCapacity(sheets) {
  const sheet = findSheet(sheets, 'Capacity')
  const processTables = tablesMatching(sheet, 'process').filter((table) => !isYearly(table))
  const processes = processTables.flatMap((table) =>
    table.rows.map((row) => ({
      key: row.key,
      description: textOf(row, 'description') ?? labelOf(row),
      processSeconds: numberOf(row, 'process time'),
      operators: numberOf(row, 'operators'),
      cycleSeconds: numberOf(row, 'cycle time'),
      capacityUnit: textOf(row, 'capacity unit'),
    })),
  )
  const yearlyTables = (sheet?.tables ?? []).filter(isYearly)
  const byProcess = yearlyTables.filter((table) => normalizeLabel(table.title).includes('process'))
  const installed = yearlyTables.filter((table) => !byProcess.includes(table))
  return {
    installed: seriesOf(installed),
    processes,
    annualByProcess: seriesOf(byProcess),
    lists: listsOf((sheet?.tables ?? []).filter((table) => !isYearly(table) && !processTables.includes(table))),
  }
}

// ── Bill of materials ───────────────────────────────────────────────────────

export function readBom(sheets) {
  const sheet = findSheet(sheets, 'Bill of Materials')
  const bomTables = tablesMatching(sheet, 'bill of materials')
  const items = bomTables.flatMap((table) =>
    table.rows.map((row) => ({
      key: row.key,
      product: textOf(row, 'product'),
      component: textOf(row, 'component') ?? labelOf(row),
      quantityPerUnit: numberOf(row, 'quantity per unit', 'quantity'),
      unit: textOf(row, 'unit'),
      unitCost: numberOf(row, 'unit cost'),
      yield: numberOf(row, 'yield'),
      category: textOf(row, 'category'),
      excelCostPerUnit: numberOf(row, 'cost per unit of product'),
    })),
  )
  const others = (sheet?.tables ?? []).filter((table) => !bomTables.includes(table))
  return { items, ...genericSheet({ tables: others }) }
}

// ── Investment ──────────────────────────────────────────────────────────────

export function readInvestment(sheets) {
  const sheet = findSheet(sheets, 'Investment')
  const assetTables = tablesMatching(sheet, 'fixed assets').filter((table) => !isYearly(table))
  const fixedAssets = assetTables.flatMap((table) =>
    table.rows.map((row) => ({
      key: row.key,
      description: textOf(row, 'description') ?? labelOf(row),
      assetClass: textOf(row, 'asset class'),
      purchaseYear: numberOf(row, 'purchase year'),
      quantity: numberOf(row, 'quantity'),
      unitCost: numberOf(row, 'unit cost'),
      totalAmount: numberOf(row, 'total amount'),
      usefulLife: numberOf(row, 'useful life'),
      residualValue: numberOf(row, 'residual value'),
      depreciationMethod: textOf(row, 'depreciation method'),
      monthPlacedInService: numberOf(row, 'month placed in service'),
    })),
  )
  // Capex: every yearly table that is not a calculated schedule.
  const yearly = (sheet?.tables ?? []).filter(isYearly)
  const calculated = yearly.filter((table) => normalizeLabel(table.title).includes('calculated'))
  const capex = yearly
    .filter((table) => !calculated.includes(table))
    .flatMap((table) =>
      table.rows.map((row) => ({
        key: row.key,
        item: labelOf(row),
        assetClass: textOf(row, 'asset class', 'category'),
        byYear: row.byYear,
        ...source(table, row),
      })),
    )
  return { fixedAssets, capex, calculated: seriesOf(calculated) }
}

// ── Employees ───────────────────────────────────────────────────────────────

const POSITION_NAMED = new Set(['position', 'area', 'classification', 'monthly base salary', 'note'])

export function readEmployees(sheets) {
  const sheet = findSheet(sheets, 'Employees')
  const headcountRows = (sheet?.tables ?? []).filter(isYearly).flatMap((table) => table.rows)
  const positionTables = (sheet?.tables ?? []).filter((table) => !isYearly(table))
  const positions = positionTables.flatMap((table) =>
    table.rows.map((row) => {
      const title = textOf(row, 'position') ?? labelOf(row) ?? ''
      const headcount = headcountRows.find(
        (candidate) =>
          (row.key && candidate.key === `headcount_${row.key}`) ||
          normalizeLabel(textOf(candidate, 'item')) === normalizeLabel(title),
      )
      return {
        key: row.key,
        title,
        area: textOf(row, 'area'),
        classification: textOf(row, 'classification'),
        monthlySalary: numberOf(row, 'monthly base salary', 'monthly salary'),
        // Benefit / contribution columns, whatever the template has.
        benefits: Object.fromEntries(Object.entries(row.cells).filter(([id]) => !POSITION_NAMED.has(id))),
        headcount: headcount?.byYear ?? {},
      }
    }),
  )
  return { positions }
}

// ── Expenses ────────────────────────────────────────────────────────────────

export function readExpenses(sheets) {
  const sheet = findSheet(sheets, 'Expenses')
  return (sheet?.tables ?? []).filter(isYearly).flatMap((table) =>
    table.rows.map((row) => ({
      key: row.key,
      item: labelOf(row),
      category: textOf(row, 'category'),
      unit: textOf(row, 'unit'),
      byYear: row.byYear,
      ...source(table, row),
    })),
  )
}

// ── Financing ───────────────────────────────────────────────────────────────

export function readFinancing(sheets) {
  const sheet = findSheet(sheets, 'Financing')
  const loans = (sheet?.tables ?? [])
    .filter((table) => !isYearly(table))
    .flatMap((table) =>
      table.rows.map((row) => ({
        key: row.key,
        item: labelOf(row),
        repaymentMethod: textOf(row, 'repayment method'),
        drawdownYear: numberOf(row, 'drawdown year'),
        fixedAmount: numberOf(row, 'fixed amount'),
        pctOfInvestment: numberOf(row, '% of investment'),
        baseRate: textOf(row, 'base rate'),
        spread: numberOf(row, 'fixed rate or spread', 'spread'),
        termMonths: numberOf(row, 'term'),
        graceMonths: numberOf(row, 'principal grace', 'grace'),
      })),
    )
  return {
    loans,
    capitalContributions: seriesOf((sheet?.tables ?? []).filter(isYearly)),
  }
}

// ── Industry ────────────────────────────────────────────────────────────────

/**
 * Industry sheet = the only family-specific sheet. Stored generically
 * (series / parameters / lists) for every family; each family's model reads
 * the keys it knows (e.g. manufacturingParams below).
 */
export function readIndustry(sheets, family) {
  return { family, ...genericSheet(findSheet(sheets, 'Industry')) }
}

/** ManufacturingParams (datos_poo.mmd) view over a generic Industry section. */
export function manufacturingParams(industry) {
  const series = (key) => industry.series[key]?.byYear ?? {}
  const value = (key) => industry.parameters[key]?.value ?? undefined
  const factoryShare = {}
  for (const entry of Object.values(industry.parameters)) {
    if (normalizeLabel(entry.table).includes('factory share') && entry.label) {
      factoryShare[entry.label] = toNumberOrUndefined(entry.value)
    }
  }
  return {
    rawMaterialDays: series('raw_materials_inventory_days'),
    wipDays: series('work_in_process_days'),
    finishedGoodsDays: series('finished_goods_days'),
    wipCompletion: toNumberOrUndefined(value('work_in_process_completion_percentage')),
    valuationMethod: value('inventory_valuation_method'),
    normalCapacityUnits: toNumberOrUndefined(value('normal_capacity_units')),
    machineryInstallationRate: toNumberOrUndefined(value('machinery_installation_rate')),
    openingInventory: {
      rawMaterials: toNumberOrUndefined(value('opening_raw_materials_inventory')),
      workInProcess: toNumberOrUndefined(value('opening_work_in_process_inventory')),
      finishedGoods: toNumberOrUndefined(value('opening_finished_goods_inventory')),
      finishedGoodsUnits: toNumberOrUndefined(value('opening_finished_goods_units')),
    },
    factoryShare,
  }
}
