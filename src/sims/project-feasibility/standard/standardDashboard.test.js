import fs from 'fs'
import * as XLSX from 'xlsx'
import { describe, it, expect } from 'vitest'
import { StandardReader } from '../domain/readers/StandardReader.js'
import { feasibilityModelFor } from '../domain/model.js'
import { mapCbmToGamePlan } from '../../../../worker/src/mappers/cbm-to-game.mapper.js'
import { isSubtotal, rowFormat, standardTabsFor, statementTable } from './standardTabs.js'
import { applyEdits, cbmWithEdits, editKey, editsFromRows, inputTables, rowsFromEdits } from './standardEdits.js'

const FIXTURES = new URL('../../../test-fixtures/standard/', import.meta.url)

function uploaded(name) {
  const workbook = XLSX.read(fs.readFileSync(new URL(`${name}.xlsx`, FIXTURES)), { type: 'buffer' })
  const { project } = new StandardReader().read(workbook, { fileName: `${name}.xlsx` })
  const { derivedBase: _derivedBase, ...cbm } = project
  return JSON.parse(JSON.stringify(cbm))
}

const FAMILIES = ['human_capital', 'real_estate', 'agribusiness']

describe('Standard dashboard tabs', () => {
  it.each(FAMILIES)('%s: every tab section is a statement the model returns', (name) => {
    const cbm = uploaded(name)
    const tabs = standardTabsFor(cbm)
    const statements = feasibilityModelFor(cbm).statements()
    expect(tabs[0].inputs).toBe(true)
    for (const tab of tabs.filter((candidate) => !candidate.inputs)) {
      for (const section of tab.sections) {
        expect(statements[section.key], `${tab.id} › ${section.key}`).toBeDefined()
        expect(typeof statements[section.key].toJSON).toBe('function')
      }
      if (tab.chart) expect(statements[tab.chart.statement].has(tab.chart.row)).toBe(true)
      if (tab.evaluation) expect(statements.evaluation).toBeTruthy()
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
