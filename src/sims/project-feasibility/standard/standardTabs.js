/**
 * How a Standard family Statement row is drawn (format, subtotal) and turned
 * into EditableTable rows. The tabs and their sections are in
 * `standardLayout.js`.
 */

/**
 * How a Statement row is shown. Money by default (converted by the currency
 * selector); the rest never is.
 * A row's own `unit` (Statement.add meta) wins over its key: "%" → percent,
 * "pesos…" → money, any other unit (units, hours, seconds) → number.
 * @returns {'money'|'percent'|'times'|'number'}
 */
export function rowFormat(key, unit) {
  if (typeof unit === 'string' && unit.trim()) {
    const text = unit.trim().toLowerCase()
    if (text.startsWith('%')) return 'percent'
    return text.startsWith('peso') ? 'money' : 'number'
  }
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
 * money rows × `rate` (currency selector). `rowKeys` = only those rows, in
 * that order (a table of the statement's section).
 */
export function statementTable(statement, { rate = 1, rowKeys } = {}) {
  const json = typeof statement?.toJSON === 'function' ? statement.toJSON() : statement
  if (!json) return null
  const wanted = rowKeys ? new Set(rowKeys) : null
  const rows = json.rows
    .filter((row) => !wanted || wanted.has(row.key))
    .map((row) => ({
      key: row.key,
      label: row.label,
      format: rowFormat(row.key, row.unit),
      emphasis: row.isSubtotal ?? isSubtotal(row.key),
    }))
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
