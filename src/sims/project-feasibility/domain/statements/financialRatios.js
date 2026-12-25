import { Statement } from './Statement.js'

const ratio = (a, b) => (b ? a / b : null)

/** First row of `keys` the statement has, as `(year) => value` (0 when none). */
function rowOf(statement, keys) {
  const key = keys.find((candidate) => statement?.has(candidate))
  return key ? (year) => statement.at(key, year) ?? 0 : null
}

/**
 * Financial ratios of a family whose template has none (Human Capital,
 * Agribusiness), from its own balance sheet and income statement: the same
 * formulas and row keys as the Real Estate template's ratios
 * (`RealEstateModel`), so the dashboard reads them the same way.
 *
 * A ratio whose inputs the statements do not have is not added.
 *
 * @param {{ incomeStatement?: Statement, balanceSheet?: Statement }} statements
 * @returns {Statement|null} null when there is no balance sheet.
 */
export function financialRatios({ incomeStatement, balanceSheet }) {
  if (!balanceSheet) return null
  const years = balanceSheet.years
  const bs = (keys) => rowOf(balanceSheet, keys)
  const is = (keys) => rowOf(incomeStatement, keys)

  const currentAssets = bs(['bs_current_assets'])
  // Human Capital: accounts payable is its only liability.
  const currentLiabilities = bs(['bs_current_liabilities', 'bs_accounts_payable'])
  const liabilities = bs(['bs_total_liabilities', 'bs_accounts_payable'])
  const inventory = bs(['bs_inventory']) ?? (() => 0)
  const totalAssets = bs(['bs_total_assets'])
  const totalEquity = bs(['bs_total_equity'])
  const receivables = bs(['bs_accounts_receivable'])
  const revenue = is(['is_revenue'])
  const netIncome = is(['is_net_income', 'is_surplus'])
  const operatingIncome = is(['is_ebit', 'is_operating_income'])
  const ebitda = is(['is_ebitda'])
  const interest = is(['is_interest'])

  const ratios = new Statement('Financial ratios', years)
  const add = (key, label, inputs, fn) => {
    if (inputs.every(Boolean)) ratios.add(key, label, fn)
  }
  add('rt_current_ratio', 'Current ratio', [currentAssets, currentLiabilities], (y) => ratio(currentAssets(y), currentLiabilities(y)))
  add('rt_quick_ratio', 'Quick ratio', [currentAssets, currentLiabilities], (y) => ratio(currentAssets(y) - inventory(y), currentLiabilities(y)))
  add('rt_working_capital', 'Working capital', [currentAssets, currentLiabilities], (y) => currentAssets(y) - currentLiabilities(y))
  add('rt_debt_ratio', 'Debt ratio (liabilities ÷ assets)', [liabilities, totalAssets], (y) => ratio(liabilities(y), totalAssets(y)))
  add('rt_equity_ratio', 'Equity ratio (equity ÷ assets)', [totalEquity, totalAssets], (y) => ratio(totalEquity(y), totalAssets(y)))
  add('rt_asset_turnover', 'Asset turnover (revenue ÷ assets)', [revenue, totalAssets], (y) => ratio(revenue(y), totalAssets(y)))
  add('rt_collection_days', 'Collection days', [receivables, revenue], (y) => ratio(receivables(y) * 365, revenue(y)))
  add('rt_net_margin', 'Net margin', [netIncome, revenue], (y) => ratio(netIncome(y), revenue(y)))
  add('rt_operating_margin', 'Operating margin', [operatingIncome, revenue], (y) => ratio(operatingIncome(y), revenue(y)))
  add('rt_roa', 'Return on assets', [netIncome, totalAssets], (y) => ratio(netIncome(y), totalAssets(y)))
  add('rt_roe', 'Return on equity', [netIncome, totalEquity], (y) => ratio(netIncome(y), totalEquity(y)))
  add('rt_ebitda_margin', 'EBITDA margin', [ebitda, revenue], (y) => ratio(ebitda(y), revenue(y)))
  add('rt_interest_coverage', 'Interest coverage (EBITDA ÷ interest)', [ebitda, interest], (y) => ratio(ebitda(y), interest(y)))
  return ratios.rows.length ? ratios : null
}
