import { normalizeLabel, toNumberOrUndefined, toStringOrUndefined } from '../cells.js'
import { tableStorageKey } from './keyMap.js'

const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
]

const GENERAL_NUMBERS = new Set([
  'first_projection_year',
  'projection_horizon',
  'first_operating_year',
  'operations_start_month',
  'initial_cash_balance',
])

const PREMISE_GROUPS = {
  macroeconomic_assumptions: [
    'exchange_rate',
    'central_bank_policy_rate',
    'interbank_rate_28_days',
    'average_cost_of_funds',
    'treasury_bill_rate_28_days',
    'us_dollar_reference_rate',
    'inflation_mexico',
    'inflation_abroad',
  ],
  taxes: ['income_tax_rate', 'employee_profit_sharing_rate', 'asset_tax_rate'],
  project_evaluation: ['minimum_market_rate', 'risk_premium'],
  operating_policies: [
    'inventory',
    'accounts_payable',
    'accounts_receivable',
    'short_term_liabilities',
    'direct_cost',
    'indirect_cost',
    'selling_expenses',
    'admin_expenses',
    'annual_salary_increase',
    'real_salary_increase',
    'real_tuition_increase',
    'collection_days',
    'payment_days',
  ],
}

const OPERATING_KEY = {
  administrative_expenses: 'admin_expenses',
}

const DEPRECIATION_KEY = {
  depreciation_land: 'land',
  depreciation_buildings: 'buildings',
  depreciation_machinery: 'machinery',
  depreciation_vehicles: 'vehicles',
  depreciation_computer_equipment: 'computer_equipment',
  depreciation_furniture: 'furniture',
  depreciation_software: 'software',
  depreciation_laboratory_equipment: 'lab_equipment',
}

function emptyPremises() {
  const premises = {
    macroeconomic_assumptions: {},
    taxes: {},
    project_evaluation: {},
    operating_policies: {},
    depreciation_rates: {},
  }
  for (const [group, keys] of Object.entries(PREMISE_GROUPS)) {
    for (const key of keys) premises[group][key] = []
  }
  for (const key of Object.values(DEPRECIATION_KEY)) premises.depreciation_rates[key] = []
  return premises
}

function cell(row, header) {
  if (!row?.cells) return undefined
  const target = normalizeLabel(header)
  for (const [name, value] of Object.entries(row.cells)) {
    if (normalizeLabel(name) === target) return value
  }
  return undefined
}

function text(row, ...headers) {
  for (const header of headers) {
    const value = toStringOrUndefined(cell(row, header))
    if (value !== undefined) return value
  }
  return null
}

function number(row, header) {
  const value = toNumberOrUndefined(cell(row, header))
  return value === undefined ? null : value
}

function formulaFor(row, header) {
  if (!row?.formulas) return ''
  const target = normalizeLabel(header)
  for (const [name, value] of Object.entries(row.formulas)) {
    if (normalizeLabel(name) === target) return String(value ?? '')
  }
  return ''
}

function findTable(tables, sheet, title) {
  return tables[tableStorageKey(sheet, title)] ?? null
}

function isYearHeader(label) {
  const year = Number(label)
  return Number.isInteger(year) && year >= 1900 && year <= 2200
}

function yearSeries(table, row) {
  if (!table || !row) return []
  return table.columns.filter(isYearHeader).map((year) => {
    const value = toNumberOrUndefined(row.cells?.[year] ?? row.cells?.[String(year)])
    return value === undefined ? null : value
  })
}

function readGeneral(table) {
  const general = {
    company_name: '',
    business_family: '',
    country: '',
    currency: '',
    first_projection_year: null,
    projection_horizon: null,
    first_operating_year: null,
    operations_start_month: null,
    initial_cash_balance: null,
  }
  let standardVersion = ''
  for (const row of table?.rows ?? []) {
    if (row.key === 'standard_version') {
      standardVersion = text(row, 'Value') ?? ''
      continue
    }
    if (!(row.key in general)) continue
    general[row.key] = GENERAL_NUMBERS.has(row.key) ? number(row, 'Value') : (text(row, 'Value') ?? '')
  }
  return { general, standardVersion }
}

function assignPremises(tables) {
  const premises = emptyPremises()
  for (const table of Object.values(tables)) {
    if (table.sheet !== 'PREMISES') continue
    for (const row of table.rows) {
      const series = yearSeries(table, row)
      const depreciation = DEPRECIATION_KEY[row.key]
      if (depreciation) {
        premises.depreciation_rates[depreciation] = series
        continue
      }
      const key = OPERATING_KEY[row.key] ?? row.key
      for (const [group, fields] of Object.entries(PREMISE_GROUPS)) {
        if (!fields.includes(key)) continue
        premises[group][key] = series
        break
      }
    }
  }
  return premises
}

function monthSeries(table, header) {
  const values = Array(MONTHS.length).fill(null)
  let found = false
  for (const row of table?.rows ?? []) {
    const index = MONTHS.indexOf(normalizeLabel(row.key))
    if (index < 0) continue
    found = true
    values[index] = number(row, header)
  }
  return found ? values : []
}

function seriesRowFor(table, productKey, productName) {
  if (!table || !productKey) return null
  const name = normalizeLabel(productName)
  return (
    table.rows.find((row) => row.key.endsWith(`_${productKey}`))
    ?? table.rows.find((row) => normalizeLabel(cell(row, 'Item')) === name)
    ?? null
  )
}

function labeledSeries(table, row) {
  if (!row) return { key: '', category: '', unit: '', values: [] }
  return {
    key: row.key,
    category: text(row, 'Category') ?? '',
    unit: text(row, 'Unit') ?? '',
    values: yearSeries(table, row),
  }
}

function keepsDirectCost(row) {
  const formula = formulaFor(row, 'Value').toUpperCase()
  if (formula && !formula.includes('INDUSTRY') && !formula.includes('OPERACIONES')) return false
  return number(row, 'Value') !== null
}

/**
 * Build the standard CBM from the base sheets.
 * Industry and Operaciones are not read. Cycle time, total monthly cost,
 * cost per unit of product, and fixed-asset total amount are not stored:
 * each is a formula over columns this object already keeps.
 * A direct-cost value is stored when it is typed in, or when its formula
 * reads Industry or Operaciones. A sum of the bill of materials is left out.
 */
export function buildStandardProject(captured) {
  const tables = captured?.tables ?? {}
  const { general, standardVersion } = readGeneral(findTable(tables, 'General', 'General information'))

  const volumeTable = findTable(tables, 'Demand', 'Sales volume by year')
  const priceTable = findTable(tables, 'Demand', 'Sales price by year')
  const bill = findTable(tables, 'Bill of Materials', 'Bill of materials')
  const products = (findTable(tables, 'Demand', 'Products and services')?.rows ?? []).map((row) => {
    const name = text(row, 'Product') ?? ''
    const volume = labeledSeries(volumeTable, seriesRowFor(volumeTable, row.key, name))
    const price = labeledSeries(priceTable, seriesRowFor(priceTable, row.key, name))
    return {
      key: row.key,
      name,
      unit: text(row, 'Sales unit') ?? '',
      sales_volume: {
        key: volume.key,
        category: volume.category,
        unit: volume.unit,
        volume_by_unit: volume.values,
      },
      sales_price: {
        key: price.key,
        category: price.category,
        unit: price.unit,
        price_by_unit: price.values,
      },
      bom: (bill?.rows ?? [])
        .filter((part) => {
          const label = normalizeLabel(cell(part, 'Product'))
          return label === normalizeLabel(name) || label === normalizeLabel(row.key)
        })
        .map((part) => ({
          key: part.key,
          component: text(part, 'Component') ?? '',
          quantity: number(part, 'Quantity per unit'),
          unit: text(part, 'Unit') ?? '',
          cost: number(part, 'Unit cost'),
          yield: number(part, 'Yield'),
          category: text(part, 'Category') ?? '',
        })),
    }
  })

  const annual = findTable(tables, 'Capacity', 'Annual data by process')
  const installed = findTable(tables, 'Capacity', 'Installed capacity by year')
  const processes = findTable(tables, 'Capacity', 'Processes and productive resources')

  const expenses = findTable(tables, 'Expenses', 'Operating expenses by year')
  const capex = findTable(tables, 'Investment', 'Capital expenditure plan')
  const contributions = findTable(tables, 'Financing', 'Capital contributions by year')
  const other = findTable(tables, 'Demand', 'Other income by year')

  const yearlyRow = (table, row, descriptionHeader) => ({
    key: row.key,
    description: text(row, descriptionHeader) ?? '',
    category: text(row, 'Category', 'Asset class') ?? '',
    unit: text(row, 'Unit') ?? '',
    amount: yearSeries(table, row),
  })

  return {
    metadata: {
      standard_version: standardVersion,
      name: general.company_name,
    },
    general,
    premises: assignPremises(tables),
    demand: {
      seasonality: monthSeries(findTable(tables, 'Demand', 'Monthly seasonality'), '% of annual volume'),
      monthly_sales: monthSeries(findTable(tables, 'Demand', 'Monthly seasonality'), 'Year 1 volume (optional)'),
      historical_sales: (findTable(tables, 'Demand', 'Historical sales')?.rows ?? []).map((row) => ({
        key: row.key,
        year: number(row, 'Year'),
        product: text(row, 'Product') ?? '',
        volume: number(row, 'Volume'),
      })),
    },
    other_income: (other?.rows ?? []).map((row) => ({
      key: row.key,
      item: text(row, 'Item') ?? '',
      category: text(row, 'Category') ?? '',
      unit: text(row, 'Unit') ?? '',
      amount: yearSeries(other, row),
    })),
    direct_cost_params: (findTable(tables, 'Bill of Materials', 'Direct cost parameters')?.rows ?? [])
      .filter(keepsDirectCost)
      .map((row) => ({
        key: row.key,
        name: text(row, 'Variable') ?? '',
        value: number(row, 'Value'),
        unit: text(row, 'Unit') ?? '',
      })),
    products_and_services: products,
    investment: {
      fixed_assets: (findTable(tables, 'Investment', 'Fixed assets')?.rows ?? []).map((row) => ({
        key: row.key,
        description: text(row, 'Description') ?? '',
        class: text(row, 'Asset class') ?? '',
        purchase_year: number(row, 'Purchase year'),
        quantity: number(row, 'Quantity'),
        cost: number(row, 'Unit cost'),
      })),
      capex: (capex?.rows ?? []).map((row) => yearlyRow(capex, row, 'Item')),
    },
    capacity: {
      installed: (installed?.rows ?? []).map((row) => ({
        key: row.key,
        description: text(row, 'Item') ?? '',
        category: text(row, 'Category') ?? '',
        unit: text(row, 'Unit') ?? '',
        amount: yearSeries(installed, row),
      })),
      processes: (processes?.rows ?? []).map((row) => {
        const efficiency = annual?.rows?.find((item) => item.key === `efficiency_${row.key}`) ?? null
        return {
          key: row.key,
          description: text(row, 'Description') ?? '',
          process_time: number(row, 'Process time (seconds)'),
          operators: number(row, 'Operators or units'),
          unit: text(row, 'Capacity unit') ?? '',
          efficiency: yearSeries(annual, efficiency),
        }
      }),
    },
    employees: {
      positions: (findTable(tables, 'Employees', 'Positions and benefits')?.rows ?? []).map((row) => ({
        key: row.key,
        description: text(row, 'Position') ?? '',
        area: text(row, 'Area') ?? '',
        classification: text(row, 'Classification') ?? '',
        base_salary: number(row, 'Monthly base salary'),
        social_security: number(row, 'Social security (employer)'),
        housing_fund: number(row, 'Housing fund (employer)'),
        state_payroll_tax: number(row, 'State payroll tax'),
        grocery_vouchers: number(row, 'Grocery vouchers'),
        savings_fund: number(row, 'Savings fund'),
        cafeteria: number(row, 'Cafeteria'),
        other: number(row, 'Other benefits'),
        christmas_bonus: number(row, 'Christmas bonus (days)'),
        vacation_days: number(row, 'Vacation days'),
        vacation_premium: number(row, 'Vacation premium'),
        income_tax_withheld: number(row, 'Income tax withheld'),
      })),
      headcounts: (findTable(tables, 'Employees', 'Headcount by year')?.rows ?? []).map((row) => ({
        key: row.key,
        description: text(row, 'Item') ?? '',
        category: text(row, 'Category') ?? '',
        unit: text(row, 'Unit') ?? '',
        amount: yearSeries(findTable(tables, 'Employees', 'Headcount by year'), row),
      })),
    },
    services: (expenses?.rows ?? []).map((row) => yearlyRow(expenses, row, 'Item')),
    financing: {
      loans: (findTable(tables, 'Financing', 'Loans')?.rows ?? []).map((row) => {
        const base = cell(row, 'Base rate')
        return {
          key: row.key,
          description: text(row, 'Item') ?? '',
          repayment_method: text(row, 'Repayment method') ?? '',
          drawdown_year: number(row, 'Drawdown year'),
          fixed_amount: number(row, 'Fixed amount'),
          percent_invested: number(row, '% of investment financed'),
          base_rate: base === undefined || base === null || base === '' ? '' : String(base).trim(),
          fixed_rate: number(row, 'Fixed rate or spread'),
          term: number(row, 'Term (months)'),
          principal_grace_period: number(row, 'Principal grace period (months)'),
        }
      }),
      capital_contributions: (contributions?.rows ?? []).map((row) => yearlyRow(contributions, row, 'Item')),
    },
  }
}
