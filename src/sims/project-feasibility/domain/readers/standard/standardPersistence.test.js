import fs from 'fs'
import { createRequire } from 'module'
import * as XLSX from 'xlsx'
import { describe, it, expect, beforeEach } from 'vitest'
import { StandardReader } from '../StandardReader.js'
import { Project } from '../../Project.js'
import { FeasibilityModel } from '../../models/FeasibilityModel.js'
import '../../model.js'
import {
  fromStandardWorkbookRows,
  toStandardWorkbookPlan,
  withStandardWorkbook,
} from '../../../../../../worker/src/mappers/standard-workbook.mapper.js'
import {
  deleteStandardWorkbook,
  getStandardWorkbookRows,
  insertStandardWorkbook,
} from '../../../../../../worker/src/models/standard-workbook.model.js'

/**
 * Round trip of a Standard 1.0 upload through the D1 tables of migration
 * 0022, on a real SQLite (node:sqlite) behind a minimal D1 binding:
 * upload JSON → insert → select → `standard.sheets` must be identical, and
 * the family models must give the same statements.
 */

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite')

const FIXTURES = new URL('../../../../../test-fixtures/standard/', import.meta.url)
const MIGRATION = new URL('../../../../../../worker/migrations/0022_standard_workbooks.sql', import.meta.url)
const FIXTURE_NAMES = ['f1_manufacturing', 'manufacturing_blank_v1', 'transformative', 'agribusiness', 'real_estate', 'human_capital']
const STANDARD_TABLES = [
  'standard_workbooks',
  'standard_sheets',
  'standard_tables',
  'standard_columns',
  'standard_rows',
  'standard_cells',
  'standard_row_years',
]

/** The subset of the D1 binding the worker models use. */
function d1(sqlite) {
  const statement = (sql, params = []) => ({
    bind: (...values) => statement(sql, values),
    first: async () => sqlite.prepare(sql).get(...params) ?? null,
    all: async () => ({ results: sqlite.prepare(sql).all(...params) }),
    run: async () => sqlite.prepare(sql).run(...params),
  })
  return {
    prepare: (sql) => statement(sql),
    batch: async (statements) => {
      sqlite.exec('BEGIN')
      try {
        const results = []
        for (const item of statements) results.push(await item.run())
        sqlite.exec('COMMIT')
        return results
      } catch (error) {
        sqlite.exec('ROLLBACK')
        throw error
      }
    },
  }
}

/** The CBM exactly as the worker receives it (POST /api/programs JSON). */
function uploadedCbm(name) {
  const workbook = XLSX.read(fs.readFileSync(new URL(`${name}.xlsx`, FIXTURES)), { type: 'buffer' })
  const { project } = new StandardReader().read(workbook, { fileName: `${name}.xlsx` })
  const { derivedBase: _derivedBase, ...cbm } = project
  return JSON.parse(JSON.stringify(cbm))
}

const count = (sqlite, table) => sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n

describe('Standard workbook persistence (migration 0022)', () => {
  let sqlite
  let database

  beforeEach(() => {
    sqlite = new DatabaseSync(':memory:')
    sqlite.exec('PRAGMA foreign_keys = ON')
    sqlite.exec('CREATE TABLE games (id INTEGER PRIMARY KEY)')
    sqlite.exec(fs.readFileSync(MIGRATION, 'utf8'))
    database = d1(sqlite)
  })

  it.each(FIXTURE_NAMES)('%s: save → read gives the same sheets', async (name) => {
    const cbm = uploadedCbm(name)
    sqlite.prepare('INSERT INTO games (id) VALUES (?)').run(7)

    await insertStandardWorkbook(database, 7, toStandardWorkbookPlan(cbm))
    const stored = fromStandardWorkbookRows(await getStandardWorkbookRows(database, 7))

    expect(stored.family).toBe(cbm.metadata.family)
    expect(stored.familyLabel).toBe(cbm.metadata.familyLabel)
    expect(stored.standardVersion).toBe(cbm.metadata.standardVersion ?? null)
    expect(JSON.parse(JSON.stringify(stored.sheets))).toEqual(cbm.standard.sheets)
    // Same order of sheets, tables and rows, not only the same content.
    expect(Object.keys(stored.sheets)).toEqual(Object.keys(cbm.standard.sheets))
  })

  it.each(['human_capital', 'real_estate', 'agribusiness'])(
    '%s: the family model gives the same statements after the round trip',
    async (name) => {
      const cbm = uploadedCbm(name)
      sqlite.prepare('INSERT INTO games (id) VALUES (?)').run(7)
      await insertStandardWorkbook(database, 7, toStandardWorkbookPlan(cbm))

      const novusOnly = { ...cbm, metadata: { name: cbm.metadata.name, source: 'novus-tables' } }
      delete novusOnly.standard
      const reloaded = withStandardWorkbook(
        novusOnly,
        fromStandardWorkbookRows(await getStandardWorkbookRows(database, 7)),
      )

      const statementsOf = (value) =>
        JSON.parse(JSON.stringify(FeasibilityModel.forProject(new Project(value)).statements()))
      expect(statementsOf(reloaded)).toEqual(statementsOf(cbm))
    },
  )

  it('delete removes every Standard row, so the game itself can be deleted', async () => {
    for (const [gameId, name] of [[7, 'real_estate'], [8, 'human_capital']]) {
      sqlite.prepare('INSERT INTO games (id) VALUES (?)').run(gameId)
      await insertStandardWorkbook(database, gameId, toStandardWorkbookPlan(uploadedCbm(name)))
    }
    const otherGameCells = count(sqlite, 'standard_row_years')

    await deleteStandardWorkbook(database, 7)
    sqlite.prepare('DELETE FROM games WHERE id = ?').run(7)

    expect(await getStandardWorkbookRows(database, 7)).toBeNull()
    expect(count(sqlite, 'standard_row_years')).toBeGreaterThan(0)
    expect(count(sqlite, 'standard_row_years')).toBeLessThan(otherGameCells)
    await deleteStandardWorkbook(database, 8)
    for (const table of STANDARD_TABLES) expect(count(sqlite, table)).toBe(0)
  })

  it('a Novus game has no workbook: nothing stored, the CBM is returned as is', async () => {
    const novus = { metadata: { name: 'Novus', source: 'novus-excel' }, timeline: { years: [2025, 2026] } }
    expect(toStandardWorkbookPlan(novus)).toBeNull()
    expect(withStandardWorkbook(novus, fromStandardWorkbookRows({}))).toBe(novus)
    await deleteStandardWorkbook(database, 99)
  })

  it('Energy is never stored here (not a Standard 1.0 workbook yet)', () => {
    const cbm = uploadedCbm('human_capital')
    expect(toStandardWorkbookPlan({ ...cbm, metadata: { ...cbm.metadata, family: 'ENERGY' } })).toBeNull()
  })
})
