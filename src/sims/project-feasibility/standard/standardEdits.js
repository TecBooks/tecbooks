import { normalizeLabel } from '../parse/cells.js'

/**
 * User edits of a Standard project's INPUT cells (any number in any data
 * sheet: a price, a headcount, a rate...). The edit is applied to
 * `cbm.standard.sheets` before the family model runs, so every statement is
 * recalculated from it - nothing downstream is overridden by hand.
 *
 * Saved in D1 `row_table` (no worker change) under STANDARD_EDITS_TABLE_KEY:
 * one row_table row per edited cell, `rowId` = JSON [sheet, table, row, column]
 * (positions in the uploaded workbook), `values` = { [year]: value } for a
 * year cell, { 0: value } for any other numeric cell.
 */
export const STANDARD_EDITS_TABLE_KEY = 'standardInputs'

/** The results sheet (the template's own calculations) is not an input. */
const RESULT_SHEETS = new Set(['operaciones', 'operations'])

/** Text columns that name a row (first one present is its label). */
const LABEL_COLUMNS = ['item', 'variable', 'product', 'position', 'description', 'month', 'year']

const NON_YEAR = 0

export const editKey = (sheet, table, row, column) => JSON.stringify([sheet, table, row, String(column)])

const isYearColumn = (column) => /^\d{4}$/.test(String(column))

/** Data sheets with their tables, for the Inputs tab (only tables with rows). */
export function inputTables(sheets) {
  return Object.entries(sheets ?? {})
    .filter(([name]) => !RESULT_SHEETS.has(normalizeLabel(name)))
    .map(([name, sheet]) => ({
      name,
      tables: (sheet.tables ?? [])
        .map((table, tableIndex) => {
          if (!table.rows.length) return null
          const numericColumns = table.columns.filter((column) =>
            table.rows.some((row) => typeof row.cells[column.id] === 'number'),
          )
          return {
            tableIndex,
            title: table.title,
            columns: [
              ...numericColumns.map((column) => ({ key: `c:${column.id}`, label: column.label })),
              ...table.years.map((year) => ({ key: year, label: String(year) })),
            ],
            rows: table.rows.map((row, rowIndex) => {
              const labelColumn = LABEL_COLUMNS.find((id) => row.cells[id] !== undefined && typeof row.cells[id] !== 'number')
              return {
                rowIndex,
                key: String(rowIndex),
                label: labelColumn ? String(row.cells[labelColumn]) : row.key ?? `Row ${row.row}`,
                cells: row.cells,
                byYear: row.byYear,
              }
            }),
          }
        })
        .filter(Boolean),
    }))
    .filter((sheet) => sheet.tables.length)
}

/** `{ [editKey]: number }` → the sheets with those cells replaced (inputs untouched). */
export function applyEdits(sheets, edits) {
  const entries = Object.entries(edits ?? {})
  if (!sheets || !entries.length) return sheets
  const result = { ...sheets }
  for (const [key, value] of entries) {
    let sheet, tableIndex, rowIndex, column
    try {
      ;[sheet, tableIndex, rowIndex, column] = JSON.parse(key)
    } catch {
      continue
    }
    const source = result[sheet]?.tables?.[tableIndex]?.rows?.[rowIndex]
    if (!source || typeof value !== 'number' || !Number.isFinite(value)) continue
    if (result[sheet] === sheets[sheet]) result[sheet] = { ...sheets[sheet], tables: [...sheets[sheet].tables] }
    const tables = result[sheet].tables
    if (tables[tableIndex] === sheets[sheet].tables[tableIndex]) {
      tables[tableIndex] = { ...tables[tableIndex], rows: [...tables[tableIndex].rows] }
    }
    const row = { ...tables[tableIndex].rows[rowIndex] }
    if (isYearColumn(column)) {
      if (!(column in (row.byYear ?? {}))) continue
      row.byYear = { ...row.byYear, [column]: value }
    } else {
      const id = column.startsWith('c:') ? column.slice(2) : column
      // Only a number (or a blank) can become a number: never overwrite text.
      if (row.cells[id] !== undefined && typeof row.cells[id] !== 'number') continue
      row.cells = { ...row.cells, [id]: value }
    }
    tables[tableIndex].rows[rowIndex] = row
  }
  return result
}

/**
 * Is `key` a cell applyEdits would change in these sheets? (a year of a
 * yearly row, or a numeric / blank cell - never text, never the results sheet).
 */
export function inputValueExists(sheets, key) {
  let parts
  try {
    parts = JSON.parse(key)
  } catch {
    return false
  }
  if (!Array.isArray(parts) || parts.length !== 4) return false
  const [sheet, tableIndex, rowIndex, column] = parts
  if (typeof sheet !== 'string' || RESULT_SHEETS.has(normalizeLabel(sheet))) return false
  const row = sheets?.[sheet]?.tables?.[tableIndex]?.rows?.[rowIndex]
  if (!row || typeof column !== 'string') return false
  if (isYearColumn(column)) return column in (row.byYear ?? {})
  const id = column.startsWith('c:') ? column.slice(2) : column
  return row.cells[id] === undefined || typeof row.cells[id] === 'number'
}

/** The CBM with the edits applied to its Standard sheets. */
export function cbmWithEdits(cbm, edits) {
  if (!cbm?.standard?.sheets || !Object.keys(edits ?? {}).length) return cbm
  return { ...cbm, standard: { ...cbm.standard, sheets: applyEdits(cbm.standard.sheets, edits) } }
}

/** row_table rows (GET /rows) → `{ [editKey]: value }`. */
export function editsFromRows(rows) {
  const edits = {}
  for (const row of rows ?? []) {
    let parts
    try {
      parts = JSON.parse(row.rowId)
    } catch {
      continue
    }
    if (!Array.isArray(parts) || parts.length !== 4) continue
    const value = Object.values(row.values ?? {})[0]
    if (typeof value === 'number') edits[JSON.stringify(parts.map((part, index) => (index === 3 ? String(part) : part)))] = value
  }
  return edits
}

/** `{ [editKey]: value }` → row_table rows (PUT /rows/standardInputs). */
export function rowsFromEdits(edits) {
  return Object.entries(edits ?? {}).map(([rowId, value]) => {
    const column = JSON.parse(rowId)[3]
    return { rowId, label: rowId, values: { [isYearColumn(column) ? Number(column) : NON_YEAR]: value } }
  })
}
