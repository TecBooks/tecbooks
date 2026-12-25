import { BusinessFamily } from '../domain/Project.js'
import { isSubtotal } from './standardTabs.js'
import { inputTables } from './standardEdits.js'

/**
 * Dashboard layout of the Standard 1.0 families (Human Capital, Real Estate,
 * Agribusiness), modelled on the official (Novus) template's dashboard: the
 * same six tabs (Inflows, Outflows, Income Statement, Cash Flows, Balance
 * Sheet, Ratios), each split in collapsible sections of small tables, inputs
 * edited inside the tab that uses them. What only one business calculates
 * gets its own tab (OPERATIONS_TABS), and the workbook's premises a last one.
 *
 * Nothing is matched by a fixed row list: a statement is split into tables by
 * row-key patterns (a row a model adds lands in the table of the row before
 * it), input tables are claimed by sheet name, and whatever no section claims
 * is still shown (`rest` items, statements no tab names → the operations tab,
 * input tables no tab names → Premises › Other inputs).
 */

/**
 * How a statement is split into tables. A row joins the first group whose
 * `match` tests its key, else stays in the current group; `endsAt` moves the
 * following rows to the next group.
 */
const GROUPS = {
  income: [
    { id: 'cost', title: 'Revenue and Cost of Sales' },
    {
      id: 'opex',
      title: 'Operating Expenses',
      match: /^is_(administrative|operating_|other_percentage|selling|ebitda|depreciation|dep_|ebit$|operating_income)/,
    },
    {
      id: 'financial',
      title: 'Financial Result and Taxes',
      match: /^(is_(interest|fair_value|income_before|surplus_before|profit_sharing|income_tax|taxes|net_income|surplus$|memo)|tax_)/,
    },
  ],
  cashDirect: [
    { id: 'inflows', title: 'Cash Inflows', endsAt: ['cf_total_inflows'] },
    { id: 'outflows', title: 'Cash Outflows', endsAt: ['cf_total_outflows'] },
    { id: 'balance', title: 'Ending Cash' },
  ],
  cashIndirect: [
    { id: 'operating', title: 'Operating Cash Flow' },
    { id: 'investing', title: 'Investment and Financing', match: /^cf_(capex|investment|loan|principal|contributions|equity_contributions)/ },
    { id: 'balance', title: 'Net Flow and Cash Balance', match: /^cf_(free_cash_flow|net_cash_flow|beginning_cash|ending_cash)$/ },
  ],
  balance: [
    { id: 'current', title: 'Current Assets', endsAt: ['bs_current_assets'] },
    { id: 'fixed', title: 'Fixed and Other Assets', endsAt: ['bs_total_assets'] },
    { id: 'liabilities', title: 'Passives', match: /^bs_(current_debt|long_term_debt|accounts_payable|current_liabilities|total_liabilities)$/ },
    { id: 'equity', title: "Shareholder's Equity", match: /equity|paid_in|net_income|surplus|retained|check/ },
  ],
  realEstateOperations: [
    { id: 'drivers', title: 'Operating Drivers' },
    { id: 'payroll', title: 'Payroll by Area', match: /^pay_/ },
    { id: 'inventory', title: 'Development Inventory (Sale model)', match: /^inv_/ },
  ],
  biological: [
    { id: 'bearer', title: 'Bearer Plants' },
    { id: 'development', title: 'Plantation in Development', match: /^development_/ },
    { id: 'fruit', title: 'Fruit on Trees (Biological Assets)', match: /^fruit_/ },
  ],
}

const cashGroups = (json) => (json.rows.some((row) => row.key === 'cf_total_inflows') ? GROUPS.cashDirect : GROUPS.cashIndirect)
const groupsOf = (name, json) => (name === 'cash' ? cashGroups(json) : GROUPS[name])

/** Financial ratios (Ratios tab); the rest of a family's indicators go to its operations tab. */
const FINANCIAL_RATIO = /^rt_(current_ratio|quick_ratio|working_capital|debt_ratio|equity_ratio|asset_turnover|payables_days|collection_days|net_margin|operating_margin|roa|roe|ebitda_margin|interest_coverage)$/
const OPERATING_KPI = /^kpi_\w*(margin|to_revenue)$/

/** `{ id, title, rows }[]` (non-empty groups, in group order). */
export function groupRows(rows, groups) {
  const byGroup = new Map(groups.map((group) => [group.id, []]))
  let current = groups[0]
  for (const row of rows) {
    current = groups.find((group) => group.match?.test(row.key)) ?? current
    byGroup.get(current.id).push(row)
    if (current.endsAt?.includes(row.key)) current = groups[groups.indexOf(current) + 1] ?? current
  }
  return groups.map((group) => ({ id: group.id, title: group.title, rows: byGroup.get(group.id) })).filter((group) => group.rows.length)
}

/** Rows of the Profit Summary: revenue and every subtotal / total. */
const isSummaryRow = (row) => row.key === 'is_revenue' || isSubtotal(row.key) || /^total\b/i.test(row.label)

const sheet = (name) => ({ sheet: new RegExp(`^${name}$`, 'i') })

const COMMON_TABS = [
  {
    id: 'inflows',
    label: 'Inflows',
    intro:
      "This tab describes the project's inflows: sales volume and price by product, the capacity that serves them and the unit cost of each product. Double-click a number to change it: every statement is recalculated from it.",
    sections: [
      { id: 'sales', title: 'Sales', items: [{ statement: 'incomeStatement', filter: /^is_revenue$/, title: 'Revenue' }, { inputs: sheet('demand') }] },
      { id: 'capacity', title: 'Capacity', items: [{ inputs: sheet('capacity') }] },
      { id: 'unit-costs', title: 'Unit Costs', items: [{ inputs: sheet('bill of materials') }] },
    ],
  },
  {
    id: 'outflows',
    label: 'Outflows',
    intro: 'Payroll, operating expenses, investment and financing: what the project spends. Double-click a number to change it.',
    sections: [
      { id: 'payroll', title: 'Payroll', items: [{ inputs: sheet('employees') }] },
      { id: 'expenses', title: 'Operating Expenses', items: [{ inputs: sheet('expenses') }] },
      { id: 'investment', title: 'Investment', items: [{ special: 'investmentSummary' }, { inputs: sheet('investment') }] },
      { id: 'financing', title: 'Financing', items: [{ statement: 'debt', title: 'Debt Summary' }, { inputs: sheet('financing') }] },
    ],
  },
  {
    id: 'income-statement',
    label: 'Income Statement',
    sections: [
      {
        id: 'cost-table',
        title: 'Cost Table',
        intro: 'Revenue and the cost of producing what this project sells.',
        items: [{ statement: 'incomeStatement', groups: 'income', only: ['cost'] }],
      },
      {
        id: 'profit-summary',
        title: 'Profit Summary',
        intro: 'From gross profit through net income: operating expenses, financial result and taxes.',
        items: [
          { statement: 'incomeStatement', groups: 'income', only: ['opex', 'financial'] },
          { statement: 'incomeStatement', summary: true, title: 'Profit Summary' },
        ],
      },
      { id: 'break-even', title: 'Break-even Point', items: [{ special: 'breakEven' }] },
    ],
  },
  {
    id: 'cash-flows',
    label: 'Cash Flows',
    sections: [
      { expand: { statement: 'cashFlow', groups: 'cash' } },
      { id: 'net-flow', title: 'Net Flow Graph', items: [{ special: 'netFlow' }] },
      {
        id: 'evaluation',
        title: 'MARR / IRR / NPV',
        intro:
          "MARR, IRR and NPV from the project's free cash flow - the accept / reject call follows directly from them. Change the minimum market rate or the risk premium to recalculate.",
        items: [
          { inputs: { sheet: /^premises$/i, table: /evaluation/i } },
          { special: 'evaluation' },
          { statement: 'evaluationFlows', title: 'Project Evaluation Flows' },
        ],
      },
    ],
  },
  {
    id: 'balance',
    label: 'Balance Sheet',
    sections: [{ expand: { statement: 'balanceSheet', groups: 'balance' } }],
  },
  {
    id: 'ratios',
    label: 'Ratios',
    intro: 'Liquidity, leverage, efficiency and profitability - computed from the Balance Sheet and Income Statement.',
    sections: [
      {
        id: 'financial-ratios',
        title: 'Financial Ratios',
        items: [
          { statement: 'ratios', title: 'Financial Ratios' },
          { statement: 'indicators', filter: FINANCIAL_RATIO, title: 'Financial Ratios' },
          { statement: 'indicators', filter: OPERATING_KPI, title: 'Operating KPIs' },
        ],
      },
      { id: 'kpi-trend', title: 'KPI Trend', items: [{ special: 'kpiChart' }] },
    ],
  },
]

/** The operations only one business has: one tab per family. */
const OPERATIONS_TABS = {
  [BusinessFamily.HUMAN_CAPITAL]: {
    id: 'academic',
    label: 'Academic Operations',
    intro: 'What only an education business calculates: enrollment, scholarships, students per academic and cost per student.',
    sections: [
      { id: 'academic-kpis', title: 'Academic KPIs', items: [{ statement: 'indicators', rest: true, title: 'Academic KPIs' }] },
      { id: 'academic-programs', title: 'Academic Programs', items: [{ inputs: sheet('industry') }] },
    ],
  },
  [BusinessFamily.REAL_ESTATE]: {
    id: 'real-estate',
    label: 'Real Estate Operations',
    intro: 'What only a real estate business calculates: occupancy, units served, development inventory, property value and debt metrics.',
    sections: [
      { expand: { statement: 'operations', groups: 'realEstateOperations' } },
      {
        id: 'valuation',
        title: 'Property Valuation and Debt Metrics',
        items: [{ statement: 'indicators', rest: true, title: 'Property Valuation and Debt Metrics' }],
      },
      { id: 'parameters', title: 'Real Estate Parameters', items: [{ inputs: sheet('industry') }] },
    ],
  },
  [BusinessFamily.AGRIBUSINESS]: {
    id: 'biological-assets',
    label: 'Biological Assets',
    intro: 'What only an agribusiness calculates: bearer plants, the plantation in development, the fair value of the fruit on the trees and the AGAPES tax regime.',
    sections: [
      { expand: { statement: 'indicators', groups: 'biological' } },
      { id: 'agapes', title: 'Agribusiness Income Tax (AGAPES)', items: [{ statement: 'agribusinessTax' }] },
      { id: 'parameters', title: 'Orchard Parameters', items: [{ inputs: sheet('industry') }] },
    ],
  },
}

const PREMISES_TAB = {
  id: 'premises',
  label: 'Premises',
  intro: "The workbook's macroeconomic, tax and operating assumptions. Double-click a number to change it: every statement is recalculated from it.",
  sections: [
    { id: 'general', title: 'General Information', items: [{ inputs: sheet('general') }] },
    { id: 'premises', title: 'Premises', items: [{ inputs: sheet('premises') }] },
    { id: 'other-inputs', title: 'Other Inputs', items: [{ inputs: 'rest' }] },
  ],
}

/**
 * Statements the family's template has no result for (TECBooks builds them
 * from the same inputs; the tests check them against the other statements).
 */
const COMPUTED_STATEMENTS = {
  [BusinessFamily.HUMAN_CAPITAL]: ['balanceSheet', 'evaluationFlows', 'ratios'],
  [BusinessFamily.REAL_ESTATE]: [],
  [BusinessFamily.AGRIBUSINESS]: ['incomeStatement', 'cashFlow', 'balanceSheet', 'evaluationFlows', 'ratios'],
}

/** Statements plotted by the KPI Trend chart of their tab. */
const RATIO_STATEMENTS = new Set(['ratios', 'indicators'])

/** Statement entries that are not tables (read by the special items). */
const NOT_TABLES = new Set(['evaluation', 'investmentSummary', 'loan', 'verified', 'warnings'])

/** Families shown with the Standard dashboard (the others keep the Novus tabs). */
export const STANDARD_DASHBOARD_FAMILIES = new Set(Object.keys(OPERATIONS_TABS))

/** Tabs of a family (`{ id, label, intro, sections }`, unresolved). */
export function familyTabs(family) {
  const operations = OPERATIONS_TABS[family]
  return operations ? [...COMMON_TABS, operations, PREMISES_TAB] : null
}

/** Tabs of a Standard family, or null for Manufacturing / a Novus project. */
export function standardTabsFor(cbm) {
  const family = cbm?.metadata?.family
  if (!cbm?.standard?.sheets || !STANDARD_DASHBOARD_FAMILIES.has(family)) return null
  return familyTabs(family)
}

const asJson = (statement) => (typeof statement?.toJSON === 'function' ? statement.toJSON() : null)

/**
 * The family's tabs with every item turned into what to draw:
 * - `{ type: 'statement', statementKey, title, rowKeys, computed }`
 * - `{ type: 'inputs', sheet, tableIndex, title }`
 * - `{ type: 'evaluation' | 'netFlow' | 'breakEven' | 'kpiChart' | 'investmentSummary' }`
 * Sections with nothing to draw are dropped.
 *
 * @param {string} family
 * @param {{ statements: Object, sheets: Object }} data `statements` = the model's, plus `ratios`.
 */
export function resolveLayout(family, { statements, sheets }) {
  const tabs = familyTabs(family)
  if (!tabs) return null
  const computed = new Set(COMPUTED_STATEMENTS[family] ?? [])
  const jsonOf = new Map(
    Object.entries(statements ?? {})
      .filter(([key]) => !NOT_TABLES.has(key))
      .map(([key, statement]) => [key, asJson(statement)])
      .filter(([, json]) => json),
  )
  const inputs = inputTables(sheets).flatMap((sheetEntry) =>
    sheetEntry.tables.map((table) => ({ sheet: sheetEntry.name, tableIndex: table.tableIndex, title: table.title })),
  )
  const claimed = new Set()
  const shownRows = new Map([...jsonOf.keys()].map((key) => [key, new Set()]))
  const tableKey = (input) => `${input.sheet}\u0000${input.tableIndex}`

  const statementItem = (statementKey, title, rows) => {
    rows.forEach((row) => shownRows.get(statementKey).add(row.key))
    return { type: 'statement', statementKey, title, rowKeys: rows.map((row) => row.key), computed: computed.has(statementKey) }
  }

  // Sections whose rows come from a statement's groups expand to one section per group.
  const expandSections = (section) => {
    if (!section.expand) return [section]
    const json = jsonOf.get(section.expand.statement)
    if (!json) return []
    return groupRows(json.rows, groupsOf(section.expand.groups, json)).map((group) => ({
      id: `${section.expand.statement}-${group.id}`,
      title: group.title,
      items: [{ statement: section.expand.statement, groups: section.expand.groups, only: [group.id] }],
    }))
  }

  const available = {
    evaluation: () => Boolean(statements?.evaluation),
    breakEven: () => Boolean(statements?.evaluation?.breakEven),
    netFlow: () => Boolean(jsonOf.get('evaluationFlows')?.rows.some((row) => row.key === 'ev_free_cash_flow')),
    investmentSummary: () => Boolean(statements?.investmentSummary),
    kpiChart: () => true, // dropped below when its tab has no ratio table
  }

  // First pass: everything but `rest` items (they take what the others left).
  const firstPass = (item) => {
    if (item.special) return available[item.special]?.() ? [{ type: item.special }] : []
    if (item.inputs) {
      if (item.inputs === 'rest') return [item]
      return inputs
        .filter((input) => !claimed.has(tableKey(input)) && item.inputs.sheet.test(input.sheet) && (!item.inputs.table || item.inputs.table.test(input.title)))
        .map((input) => {
          claimed.add(tableKey(input))
          return { type: 'inputs', ...input }
        })
    }
    const json = jsonOf.get(item.statement)
    if (!json) return []
    if (item.rest) return [item]
    if (item.groups) {
      return groupRows(json.rows, groupsOf(item.groups, json))
        .filter((group) => !item.only || item.only.includes(group.id))
        .map((group) => statementItem(item.statement, group.title, group.rows))
    }
    const rows = json.rows.filter((row) => (item.summary ? isSummaryRow(row) : !item.filter || item.filter.test(row.key)))
    return rows.length ? [statementItem(item.statement, item.title ?? json.title, rows)] : []
  }

  const resolved = tabs.map((tab) => ({
    ...tab,
    sections: tab.sections.flatMap(expandSections).map((section) => ({ ...section, items: section.items.flatMap(firstPass) })),
  }))

  // Statements no tab names: their own sections in the operations tab.
  const named = new Set(tabs.flatMap((tab) => tab.sections.flatMap((section) => (section.expand ? [section.expand.statement] : section.items.map((item) => item.statement)))))
  const operationsTab = resolved.find((tab) => tab.id === OPERATIONS_TABS[family].id)
  for (const [key, json] of jsonOf) {
    if (named.has(key)) continue
    operationsTab.sections.push({ id: `statement-${key}`, title: json.title, items: [statementItem(key, json.title, json.rows)] })
  }

  // Second pass: `rest` items.
  for (const tab of resolved) {
    for (const section of tab.sections) {
      section.items = section.items.flatMap((item) => {
        if (item.type) return [item]
        if (item.inputs === 'rest') {
          return inputs.filter((input) => !claimed.has(tableKey(input))).map((input) => {
            claimed.add(tableKey(input))
            return { type: 'inputs', ...input }
          })
        }
        const json = jsonOf.get(item.statement)
        const rows = json.rows.filter((row) => !shownRows.get(item.statement).has(row.key))
        return rows.length ? [statementItem(item.statement, item.title ?? json.title, rows)] : []
      })
    }
    const hasRatios = tab.sections.some((section) => section.items.some((item) => item.type === 'statement' && RATIO_STATEMENTS.has(item.statementKey)))
    if (!hasRatios) {
      tab.sections.forEach((section) => {
        section.items = section.items.filter((item) => item.type !== 'kpiChart')
      })
    }
    tab.sections = tab.sections.filter((section) => section.items.length)
  }
  return resolved
}
