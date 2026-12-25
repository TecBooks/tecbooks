import fs from 'fs'
import * as XLSX from 'xlsx'
import { describe, it, expect } from 'vitest'
import { StandardReader } from '../domain/readers/StandardReader.js'
import { feasibilityModelFor } from '../domain/model.js'
import { mapCbmToGamePlan } from '../../../../worker/src/mappers/cbm-to-game.mapper.js'
import { financialRatios } from '../domain/statements/financialRatios.js'
import { isSubtotal, rowFormat, statementTable } from './standardTabs.js'
import { groupRows, resolveLayout, standardTabsFor } from './standardLayout.js'
import { applyEdits, cbmWithEdits, editKey, editsFromRows, inputTables, rowsFromEdits } from './standardEdits.js'

const FIXTURES = new URL('../../../test-fixtures/standard/', import.meta.url)

function uploaded(name) {
  const workbook = XLSX.read(fs.readFileSync(new URL(`${name}.xlsx`, FIXTURES)), { type: 'buffer' })
  const { project } = new StandardReader().read(workbook, { fileName: `${name}.xlsx` })
  const { derivedBase: _derivedBase, ...cbm } = project
  return JSON.parse(JSON.stringify(cbm))
}

const FAMILIES = ['human_capital', 'real_estate', 'agribusiness']

/** The model's statements + the generic ratios, as the dashboard builds them. */
function dashboardStatements(cbm) {
  const statements = { ...feasibilityModelFor(cbm).statements() }
  if (!statements.indicators?.has('rt_current_ratio')) statements.ratios = financialRatios(statements) ?? undefined
  return statements
}

const layoutOf = (cbm, statements = dashboardStatements(cbm)) =>
  resolveLayout(cbm.metadata.family, { statements, sheets: cbm.standard.sheets })

const itemsOf = (layout) => layout.flatMap((tab) => tab.sections.flatMap((section) => section.items.map((item) => ({ ...item, tab: tab.id, section: section.title }))))

const OFFICIAL_TABS = ['Inflows', 'Outflows', 'Income Statement', 'Cash Flows', 'Balance Sheet', 'Ratios']
const OPERATIONS_TAB = { human_capital: 'Academic Operations', real_estate: 'Real Estate Operations', agribusiness: 'Biological Assets' }

describe('Standard dashboard layout (the official template’s tabs)', () => {
  it.each(FAMILIES)('%s: the six official tabs, then the business’s own operations, then Premises', (name) => {
    const cbm = uploaded(name)
    expect(standardTabsFor(cbm).map((tab) => tab.label)).toEqual([...OFFICIAL_TABS, OPERATIONS_TAB[name], 'Premises'])
    // Every tab draws something.
    for (const tab of layoutOf(cbm)) expect(tab.sections.length, tab.id).toBeGreaterThan(0)
  })

  it.each(FAMILIES)('%s: every statement row and every input table is shown (input tables once)', (name) => {
    const cbm = uploaded(name)
    const statements = dashboardStatements(cbm)
    const items = itemsOf(layoutOf(cbm, statements))
    for (const [key, statement] of Object.entries(statements)) {
      if (typeof statement?.toJSON !== 'function') continue
      const shown = new Set(items.filter((item) => item.statementKey === key).flatMap((item) => item.rowKeys))
      for (const row of statement.toJSON().rows) expect(shown.has(row.key), `${key} › ${row.key}`).toBe(true)
    }
    const shownInputs = items.filter((item) => item.type === 'inputs').map((item) => `${item.sheet}#${item.tableIndex}`)
    const allInputs = inputTables(cbm.standard.sheets).flatMap((sheet) => sheet.tables.map((table) => `${sheet.name}#${table.tableIndex}`))
    expect(shownInputs.sort()).toEqual(allInputs.sort())
  })

  it('inputs are edited in the tab that uses them; MARR inputs in Cash Flows', () => {
    const items = itemsOf(layoutOf(uploaded('real_estate')))
    const tabOfSheet = (sheet) => new Set(items.filter((item) => item.type === 'inputs' && item.sheet === sheet).map((item) => item.tab))
    expect(tabOfSheet('Demand')).toEqual(new Set(['inflows']))
    expect(tabOfSheet('Employees')).toEqual(new Set(['outflows']))
    expect(tabOfSheet('Financing')).toEqual(new Set(['outflows']))
    expect(tabOfSheet('Industry')).toEqual(new Set(['real-estate']))
    const evaluationInputs = items.filter((item) => item.type === 'inputs' && item.sheet === 'PREMISES' && item.tab === 'cash-flows')
    expect(evaluationInputs.map((item) => item.title)).toEqual(['Project evaluation'])
  })

  it('statements are split like the official tabs (cost table, profit summary, cash in/out, balance groups)', () => {
    const items = itemsOf(layoutOf(uploaded('real_estate')))
    const table = (tab, title) => items.find((item) => item.tab === tab && item.title === title)?.rowKeys ?? []
    expect(table('income-statement', 'Revenue and Cost of Sales')).toEqual(expect.arrayContaining(['is_revenue', 'is_total_costs', 'is_gross_profit']))
    expect(table('income-statement', 'Operating Expenses')).toEqual(expect.arrayContaining(['is_administrative', 'is_operating_income']))
    expect(table('income-statement', 'Financial Result and Taxes')).toEqual(expect.arrayContaining(['is_interest', 'tax_base', 'is_net_income']))
    expect(table('income-statement', 'Profit Summary')).toEqual(expect.arrayContaining(['is_revenue', 'is_gross_profit', 'is_net_income']))
    expect(table('cash-flows', 'Cash Inflows').at(-1)).toBe('cf_total_inflows')
    expect(table('cash-flows', 'Cash Outflows').at(-1)).toBe('cf_total_outflows')
    expect(table('balance', 'Current Assets').at(-1)).toBe('bs_current_assets')
    expect(table('balance', 'Passives')).toEqual(['bs_current_debt', 'bs_accounts_payable', 'bs_current_liabilities', 'bs_long_term_debt', 'bs_total_liabilities'])
    expect(table('balance', "Shareholder's Equity")).toContain('bs_check')
    // Real Estate's own metrics go to its tab, the financial ratios stay in Ratios.
    expect(table('ratios', 'Financial Ratios')).toContain('rt_current_ratio')
    expect(table('real-estate', 'Property Valuation and Debt Metrics')).toEqual(expect.arrayContaining(['rt_dscr', 'rt_yield_on_cost']))
    expect(items.some((item) => item.tab === 'income-statement' && item.type === 'breakEven')).toBe(true)
  })

  it('Human Capital and Agribusiness: indirect cash flow groups, ratios calculated, no break-even card', () => {
    const hc = itemsOf(layoutOf(uploaded('human_capital')))
    expect(hc.filter((item) => item.tab === 'cash-flows' && item.type === 'statement').map((item) => item.title)).toEqual([
      'Operating Cash Flow',
      'Investment and Financing',
      'Net Flow and Cash Balance',
      'Project Evaluation Flows',
    ])
    expect(hc.find((item) => item.statementKey === 'ratios')).toMatchObject({ tab: 'ratios', computed: true })
    expect(hc.find((item) => item.title === 'Academic KPIs').rowKeys).toContain('kpi_students_per_academic')
    expect(hc.some((item) => item.type === 'breakEven')).toBe(false)

    const agro = itemsOf(layoutOf(uploaded('agribusiness')))
    expect(agro.filter((item) => item.tab === 'biological-assets').map((item) => item.title)).toEqual(
      expect.arrayContaining(['Bearer Plants', 'Plantation in Development', 'Fruit on Trees (Biological Assets)', 'Agribusiness income tax']),
    )
    expect(agro.some((item) => item.type === 'investmentSummary' && item.tab === 'outflows')).toBe(true)
  })

  it('what a model or a user adds is still shown: a new row, a new statement, a new sheet', () => {
    const cbm = uploaded('human_capital')
    const statements = dashboardStatements(cbm)
    const income = statements.incomeStatement.toJSON()
    const after = income.rows.findIndex((row) => row.key === 'is_ebitda')
    const withRow = { ...income, rows: [...income.rows.slice(0, after + 1), { key: 'is_new_cost', label: 'New cost', byYear: {} }, ...income.rows.slice(after + 1)] }
    const extra = { toJSON: () => ({ title: 'Campus operations', years: income.years, rows: [{ key: 'campus_rooms', label: 'Rooms', byYear: {} }] }) }
    const sheets = { ...cbm.standard.sheets, 'My sheet': { tables: [{ title: 'My table', columns: [], years: [2026], rows: [{ key: 'x', cells: { item: 'X' }, byYear: { 2026: 1 } }] }] } }
    const items = itemsOf(
      resolveLayout(cbm.metadata.family, {
        statements: { ...statements, incomeStatement: { toJSON: () => withRow }, campus: extra },
        sheets,
      }),
    )
    expect(items.find((item) => item.rowKeys?.includes('is_new_cost')).title).toBe('Operating Expenses')
    expect(items.find((item) => item.statementKey === 'campus')).toMatchObject({ tab: 'academic', title: 'Campus operations' })
    expect(items.find((item) => item.sheet === 'My sheet')).toMatchObject({ tab: 'premises', section: 'Other Inputs' })
  })

  it('groupRows: a row joins the group its key matches, else stays with the row before it', () => {
    const groups = [{ id: 'a', title: 'A', endsAt: ['a_end'] }, { id: 'b', title: 'B' }, { id: 'c', title: 'C', match: /^c_/ }]
    const rows = ['a1', 'a_end', 'b1', 'c_1', 'unknown'].map((key) => ({ key, label: key }))
    expect(groupRows(rows, groups).map((group) => [group.id, group.rows.map((row) => row.key)])).toEqual([
      ['a', ['a1', 'a_end']],
      ['b', ['b1']],
      ['c', ['c_1', 'unknown']],
    ])
  })

  it('generic financial ratios: same formulas as Real Estate, over the family’s own statements', () => {
    const cbm = uploaded('human_capital')
    const statements = feasibilityModelFor(cbm).statements()
    const ratios = financialRatios(statements)
    const year = ratios.years[2]
    const bs = (key) => statements.balanceSheet.at(key, year)
    expect(ratios.at('rt_current_ratio', year)).toBeCloseTo(bs('bs_current_assets') / bs('bs_accounts_payable'), 9)
    expect(ratios.at('rt_roe', year)).toBeCloseTo(statements.incomeStatement.at('is_surplus', year) / bs('bs_total_equity'), 9)
    expect(ratios.has('rt_interest_coverage')).toBe(false) // Human Capital has no interest row

    // Real Estate: the generic formulas give the template's own ratios.
    const re = feasibilityModelFor(uploaded('real_estate')).statements()
    const generic = financialRatios(re)
    for (const row of generic.rows) {
      for (const y of generic.years) {
        const own = re.indicators.at(row.key, y)
        if (own === null) expect(generic.at(row.key, y)).toBeNull()
        else expect(generic.at(row.key, y), `${row.key} ${y}`).toBeCloseTo(own, 6)
      }
    }
  })

  it('Manufacturing and Novus projects keep the Novus tabs', () => {
    expect(standardTabsFor(uploaded('f1_manufacturing'))).toBeNull()
    expect(standardTabsFor({ metadata: { family: 'HUMAN_CAPITAL' } })).toBeNull()
  })

  it('formats: ratios and margins are not money, money is converted by the rate', () => {
    expect(rowFormat('kpi_ebitda_margin')).toBe('percent')
    expect(rowFormat('effective_income_tax_rate')).toBe('percent')
    expect(rowFormat('rt_current_ratio')).toBe('times')
    expect(rowFormat('rt_collection_days')).toBe('number')
    expect(rowFormat('kpi_students_per_academic')).toBe('number')
    expect(rowFormat('kpi_revenue_per_student')).toBe('money')
    expect(rowFormat('is_revenue')).toBe('money')
    expect(rowFormat('is_academic_margin')).toBe('money')
    expect(rowFormat('is_other_percentage_costs')).toBe('money')
    expect(isSubtotal('is_net_income')).toBe(true)
    expect(isSubtotal('bs_total_assets')).toBe(true)
    expect(isSubtotal('is_revenue')).toBe(false)
    expect(isSubtotal('is_operating_expenses')).toBe(false) // a line item (EBITDA subtracts it), not a sum

    const cbm = uploaded('human_capital')
    const { incomeStatement, indicators } = feasibilityModelFor(cbm).statements()
    const year = incomeStatement.years[1]
    const table = statementTable(incomeStatement, { rate: 0.05 })
    expect(table.getValue('is_revenue', year)).toBeCloseTo(incomeStatement.at('is_revenue', year) * 0.05, 6)
    const kpis = statementTable(indicators, { rate: 0.05 })
    expect(kpis.getValue('kpi_ebitda_margin', year)).toBe(indicators.at('kpi_ebitda_margin', year))
  })
})

describe('Standard input edits', () => {
  it('an edited price recalculates every statement; other cells are untouched', () => {
    const cbm = uploaded('real_estate')
    const sheet = 'Demand'
    const tableIndex = cbm.standard.sheets[sheet].tables.findIndex((table) => /sales price/i.test(table.title))
    const year = cbm.timeline.years[3]
    const original = cbm.standard.sheets[sheet].tables[tableIndex].rows[0].byYear[year]
    const edits = { [editKey(sheet, tableIndex, 0, year)]: original * 2 }

    const edited = cbmWithEdits(cbm, edits)
    expect(edited.standard.sheets[sheet].tables[tableIndex].rows[0].byYear[year]).toBe(original * 2)
    expect(cbm.standard.sheets[sheet].tables[tableIndex].rows[0].byYear[year]).toBe(original)
    expect(edited.standard.sheets.PREMISES).toBe(cbm.standard.sheets.PREMISES)

    const before = feasibilityModelFor(cbm).statements()
    const after = feasibilityModelFor(edited).statements()
    expect(after.incomeStatement.at('is_revenue', year)).toBeGreaterThan(before.incomeStatement.at('is_revenue', year))
    expect(after.evaluation.projectNpv).not.toBe(before.evaluation.projectNpv)
    // Still consistent after the edit.
    for (const y of after.balanceSheet.years) expect(Math.abs(after.balanceSheet.at('bs_check', y))).toBeLessThan(1e-3)
  })

  it('a non-year number (Value column) can be edited; text never becomes a number', () => {
    const cbm = uploaded('agribusiness')
    const tables = inputTables(cbm.standard.sheets)
    const industry = tables.find((sheet) => sheet.name === 'Industry')
    const params = industry.tables.find((table) => /orchard parameters/i.test(table.title))
    expect(params.columns.map((column) => column.key)).toContain('c:value')
    const rowIndex = params.rows.findIndex((row) => typeof row.cells.value === 'number')
    const sheets = applyEdits(cbm.standard.sheets, {
      [editKey('Industry', params.tableIndex, rowIndex, 'c:value')]: 0.5,
      [editKey('Industry', params.tableIndex, rowIndex, 'c:variable')]: 3,
    })
    const row = sheets.Industry.tables[params.tableIndex].rows[rowIndex]
    expect(row.cells.value).toBe(0.5)
    expect(row.cells.variable).toBe(cbm.standard.sheets.Industry.tables[params.tableIndex].rows[rowIndex].cells.variable)
  })

  it('the results sheet is not an input; every input table with rows is', () => {
    const names = inputTables(uploaded('human_capital').standard.sheets).map((sheet) => sheet.name)
    expect(names).not.toContain('Operaciones')
    expect(names).toEqual(expect.arrayContaining(['PREMISES', 'Demand', 'Employees', 'Industry']))
  })

  it('edits round-trip through the row_table shape', () => {
    const edits = { [editKey('Demand', 2, 0, 2027)]: 1500, [editKey('Industry', 0, 3, 'c:value')]: 0.25 }
    const rows = rowsFromEdits(edits)
    expect(rows.map((row) => Object.keys(row.values)[0]).sort()).toEqual(['0', '2027'])
    // As the worker returns them (values keyed by year string).
    expect(editsFromRows(JSON.parse(JSON.stringify(rows)))).toEqual(edits)
  })
})

describe('Upload of the modelled families', () => {
  it.each(FAMILIES)('%s: the worker maps its CBM to the Novus tables', (name) => {
    const plan = mapCbmToGamePlan(uploaded(name), name)
    expect(plan.game.name).toBeTruthy()
    expect(plan.game.startYear).toBe(uploaded(name).timeline.years[0])
  })
})
