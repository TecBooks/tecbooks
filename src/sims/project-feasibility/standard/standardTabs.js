import { BusinessFamily } from '../domain/Project.js'

/**
 * Dashboard tabs of the Standard 1.0 families (Human Capital, Real Estate,
 * Agribusiness). Each tab lists the `statements()` entries it shows; the
 * Statement rows themselves come from the family model (domain/models/), so a
 * row a model adds appears here with no UI change.
 *
 * `computed: true` = the family's template has no result for that statement
 * (TECBooks builds it from the same inputs; the tests check it against the
 * other statements, e.g. the balance sheet balances).
 */
const INPUTS_TAB = { id: 'inputs', label: 'Inputs', inputs: true }

const FAMILY_TABS = {
  [BusinessFamily.HUMAN_CAPITAL]: [
    INPUTS_TAB,
    { id: 'income-statement', label: 'Income Statement', sections: [{ key: 'incomeStatement' }] },
    {
      id: 'cash-flows',
      label: 'Cash Flows',
      sections: [{ key: 'cashFlow' }],
      chart: { statement: 'cashFlow', row: 'cf_free_cash_flow', title: 'Free Cash Flow' },
    },
    { id: 'balance', label: 'Balance Sheet', sections: [{ key: 'balanceSheet', computed: true }] },
    { id: 'indicators', label: 'Indicators', sections: [{ key: 'indicators' }] },
    { id: 'evaluation', label: 'Evaluation', evaluation: true, sections: [{ key: 'evaluationFlows', computed: true }] },
  ],
  [BusinessFamily.REAL_ESTATE]: [
    INPUTS_TAB,
    { id: 'operations', label: 'Operations', sections: [{ key: 'operations' }] },
    { id: 'income-statement', label: 'Income Statement', sections: [{ key: 'incomeStatement' }] },
    {
      id: 'cash-flows',
      label: 'Cash Flows',
      sections: [{ key: 'cashFlow' }, { key: 'debt', title: 'Debt summary' }],
      chart: { statement: 'cashFlow', row: 'cf_ending_cash', title: 'Ending Cash' },
    },
    { id: 'balance', label: 'Balance Sheet', sections: [{ key: 'balanceSheet' }] },
    { id: 'ratios', label: 'Ratios', sections: [{ key: 'indicators' }] },
    { id: 'evaluation', label: 'Evaluation', evaluation: true, sections: [{ key: 'evaluationFlows' }] },
  ],
  [BusinessFamily.AGRIBUSINESS]: [
    INPUTS_TAB,
    {
      id: 'biological-assets',
      label: 'Biological Assets',
      sections: [{ key: 'indicators' }, { key: 'agribusinessTax' }],
    },
    { id: 'income-statement', label: 'Income Statement', sections: [{ key: 'incomeStatement', computed: true }] },
    {
      id: 'cash-flows',
      label: 'Cash Flows',
      sections: [{ key: 'cashFlow', computed: true }],
      chart: { statement: 'cashFlow', row: 'cf_net_cash_flow', title: 'Net Cash Flow' },
    },
    { id: 'balance', label: 'Balance Sheet', sections: [{ key: 'balanceSheet', computed: true }] },
    { id: 'evaluation', label: 'Evaluation', evaluation: true, sections: [{ key: 'evaluationFlows', computed: true }] },
  ],
}

/** Families shown with the Standard dashboard (the others keep the Novus tabs). */
export const STANDARD_DASHBOARD_FAMILIES = new Set(Object.keys(FAMILY_TABS))

/** Tabs of a Standard family, or null for Manufacturing / a Novus project. */
export function standardTabsFor(cbm) {
  const family = cbm?.metadata?.family
  if (!cbm?.standard?.sheets || !STANDARD_DASHBOARD_FAMILIES.has(family)) return null
  return FAMILY_TABS[family]
}

/**
 * How a Statement row is shown. Money by default (converted by the currency
 * selector); the rest never is.
 * @returns {'money'|'percent'|'times'|'number'}
 */
export function rowFormat(key) {
  // Statement rows are amounts even when the name says "margin" or "percentage" (is_academic_margin).
  if (/^(is|cf|bs|ev)_/.test(key)) return 'money'
  if (/current_ratio|quick_ratio|burden_factor|salary_index|asset_turnover|dscr|interest_coverage/.test(key)) return 'times'
  if (/days|students_per|units_served|tonnes|harvest|payback_flag/.test(key)) return 'number'
  if (/margin|rate|share|_pct|percent|_roe$|_roa$|_ltv$|yield|to_revenue|utilization|debt_ratio|equity_ratio|scholarship/.test(key)) {
    return 'percent'
  }
  return 'money'
}

/** Subtotal rows (bold, top border). */
export function isSubtotal(key) {
  return (
    /^(is_gross_profit|is_ebitda|is_ebit|is_net_income|is_surplus|is_cost_of_sales|is_cost_of_service|is_academic_margin|is_total_costs|is_operating_income|is_income_before_taxes|is_surplus_before_tax|cf_free_cash_flow|cf_net_cash_flow|cf_ending_cash|cf_total_inflows|cf_total_outflows|ev_free_cash_flow|pay_total)$/.test(
      key,
    ) || /^bs_(total|current_assets$|net_fixed_assets$|current_liabilities$)/.test(key)
  )
}

/**
 * A Statement (or its toJSON) → EditableTable rows / columns / getValue, with
 * money rows × `rate` (currency selector).
 */
export function statementTable(statement, { rate = 1 } = {}) {
  const json = typeof statement?.toJSON === 'function' ? statement.toJSON() : statement
  if (!json) return null
  const rows = json.rows.map((row) => ({ key: row.key, label: row.label, format: rowFormat(row.key), emphasis: isSubtotal(row.key) }))
  const byKey = new Map(json.rows.map((row) => [row.key, row.byYear]))
  const formatOf = new Map(rows.map((row) => [row.key, row.format]))
  return {
    title: json.title,
    columns: json.years.map((year) => ({ key: year, label: String(year) })),
    rows,
    getValue: (rowKey, year) => {
      const value = byKey.get(rowKey)?.[year] ?? 0
      return formatOf.get(rowKey) === 'money' ? value * rate : value
    },
  }
}
