import * as XLSX from 'xlsx'
import { normalizeLabel } from '../cells.js'
import { STANDARD_SHEETS, tableStorageKey } from './keyMap.js'

function sheetGrid(workbook, sheetName) {
  const sheet = workbook.Sheets[sheetName]
  if (!sheet?.['!ref']) return []
  const range = XLSX.utils.decode_range(sheet['!ref'])
  const rows = []
  for (let r = range.s.r; r <= range.e.r; r += 1) {
    const values = []
    const formulas = []
    for (let c = 0; c <= range.e.c; c += 1) {
      const cell = sheet[XLSX.utils.encode_cell({ r, c })]
      values[c] = cell?.v
      formulas[c] = cell?.f
    }
    // `sheetRow` is the 1-based Excel row, so a warning can point to the cell.
    rows.push({ values, formulas, sheetRow: r + 1 })
  }
  return rows
}

export function isStandardWorkbook(workbook) {
  const names = new Set(workbook?.SheetNames ?? [])
  return STANDARD_SHEETS.every((name) => names.has(name))
}

function headerLabels(row) {
  return (row ?? []).map((cell) => (cell == null || cell === '' ? '' : String(cell).trim()))
}

function isYearHeader(label) {
  const year = Number(label)
  return Number.isInteger(year) && year >= 1900 && year <= 2200
}

function inferType(columns) {
  if (columns.some((column) => isYearHeader(column))) return 'yearly series'
  if (columns.some((column) => normalizeLabel(column) === 'value')) return 'single values'
  return 'list'
}

function dictionaryTypes(workbook) {
  const types = new Map()
  const rows = sheetGrid(workbook, 'Dictionary').map((row) => row.values)
  let header = null
  for (const row of rows) {
    const label = normalizeLabel(row?.[0])
    if (!header) {
      if (label === 'key') header = headerLabels(row).map((cell) => normalizeLabel(cell))
      continue
    }
    if (!label) continue
    if (label === 'table') break
    const record = {}
    header.forEach((column, index) => {
      if (column) record[column] = row[index]
    })
    const title = normalizeLabel(record.title)
    const type = normalizeLabel(record['table type'])
    if (title && type) types.set(title, type)
  }
  return types
}

function cellsFrom(header, row) {
  const cells = {}
  const formulas = {}
  header.forEach((column, index) => {
    if (!column) return
    const value = row.values?.[index]
    if (value !== undefined && value !== null && value !== '') cells[column] = value
    if (row.formulas?.[index]) formulas[column] = row.formulas[index]
  })
  return { cells, formulas }
}

function tablesOnSheet(sheetName, rows, typeByTitle) {
  const tables = []
  let current = null

  const commit = () => {
    if (!current?.header) {
      current = null
      return
    }
    const columns = current.header.filter(Boolean)
    const titleKey = normalizeLabel(current.title)
    tables.push({
      sheet: sheetName,
      title: current.title,
      type: typeByTitle.get(titleKey) ?? inferType(columns),
      columns,
      rows: current.rows,
    })
    current = null
  }

  for (const row of rows) {
    const label = row.values?.[0]
    const normalized = normalizeLabel(label)
    if (normalized === 'table') {
      commit()
      current = { title: String(row.values?.[1] ?? '').trim(), header: null, rows: [] }
      continue
    }
    if (!current) continue
    if (!normalized) {
      if (current.header) commit()
      continue
    }
    if (!current.header) {
      if (normalized === 'key') current.header = headerLabels(row.values)
      else current = null
      continue
    }
    current.rows.push({ key: String(label).trim(), sheet: sheetName, sheetRow: row.sheetRow, ...cellsFrom(current.header, row) })
  }
  commit()
  return tables
}

/**
 * Read every TABLE in a TECBooks Standard 1.0 workbook.
 * Dictionary supplies the table type by title. Its sheet column is ignored:
 * some files label PREMISES as "Assumptions".
 * Each row keeps the Excel formula of a cell when the file stored one.
 */
export function readStandardWorkbook(workbook) {
  const typeByTitle = dictionaryTypes(workbook)
  const tables = {}
  for (const sheetName of workbook.SheetNames ?? []) {
    for (const table of tablesOnSheet(sheetName, sheetGrid(workbook, sheetName), typeByTitle)) {
      tables[tableStorageKey(table.sheet, table.title)] = table
    }
  }
  return { version: '1.0', tables }
}
