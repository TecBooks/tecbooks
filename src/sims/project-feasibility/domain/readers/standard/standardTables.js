import * as XLSX from 'xlsx'
import { detectYearHeader, isBlank, normalizeLabel, toNumberOrUndefined } from '../../../parse/cells.js'

/**
 * Generic layer of the TECBooks Standard 1.0 reader.
 *
 * Every Standard sheet is a list of tables. A table starts at a row whose
 * column A is "TABLE" (column B = title); the next row is its header; every
 * row after that, up to the next "TABLE" marker, belongs to it. Users can add
 * rows to any table AND whole new tables to any sheet, so nothing here knows
 * a fixed list of tables, keys or row positions: it returns every table and
 * every row it finds. The meaning (premises, products, loans...) is mapped on
 * top of this in standardSections.js.
 */

const TABLE_MARKER = 'table'

/** Header label → stable column id ("Monthly base salary" → "monthly base salary"). */
export const columnId = (label) => normalizeLabel(label)

function cellValue(value) {
  if (isBlank(value)) return undefined
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined
  return String(value).trim()
}

function parseHeader(row) {
  const yearHeader = detectYearHeader(row)
  const yearColumns = new Set(Object.values(yearHeader?.columns ?? {}))
  const columns = []
  ;(row ?? []).forEach((cell, index) => {
    if (index === 0 || yearColumns.has(index)) return
    const label = cellValue(cell)
    if (label === undefined) return
    columns.push({ id: columnId(label), label: String(label), index })
  })
  return { years: yearHeader?.years ?? [], yearColumnByYear: yearHeader?.columns ?? {}, columns }
}

/** True when the row has something besides text in its label/note columns. */
function hasData(cells, byYear) {
  return (
    Object.values(byYear).some((value) => value !== null) ||
    Object.values(cells).some((value) => typeof value === 'number')
  )
}

function parseRow(row, header, sheetRow) {
  const cells = {}
  for (const column of header.columns) {
    const value = cellValue(row[column.index])
    if (value !== undefined) cells[column.id] = value
  }
  const byYear = {}
  for (const year of header.years) {
    byYear[year] = toNumberOrUndefined(row[header.yearColumnByYear[year]]) ?? null
  }
  const key = typeof row[0] === 'string' && row[0].trim() ? row[0].trim() : null
  return { key, row: sheetRow, cells, byYear }
}

/**
 * Tables of one sheet.
 * @returns {{ title?: string, description?: string, tables: object[] }}
 */
export function readSheetTables(sheetName, rows, warnings = []) {
  const tables = []
  const intro = []
  let table = null
  let header = null

  rows.forEach((row, index) => {
    const sheetRow = index + 1
    if (!Array.isArray(row) || row.every(isBlank)) return
    if (normalizeLabel(row[0]) === TABLE_MARKER) {
      table = {
        sheet: sheetName,
        title: cellValue(row[1]) === undefined ? `Table at row ${sheetRow}` : String(cellValue(row[1])),
        row: sheetRow,
        headerRow: null,
        columns: [],
        years: [],
        rows: [],
        notes: [],
      }
      tables.push(table)
      header = null
      return
    }
    if (!table) {
      const text = row.map(cellValue).filter((value) => value !== undefined)
      if (text.length) intro.push(String(text[0]))
      return
    }
    if (!header) {
      header = parseHeader(row)
      table.headerRow = sheetRow
      table.columns = header.columns.map(({ id, label }) => ({ id, label }))
      table.years = header.years
      return
    }
    const parsed = parseRow(row, header, sheetRow)
    if (parsed.key || hasData(parsed.cells, parsed.byYear)) {
      if (!parsed.key) {
        warnings.push(`${sheetName} › ${table.title}: row ${sheetRow} has data but no Key (column A)`)
      }
      table.rows.push(parsed)
      return
    }
    // Text-only row without a key: instructions written inside the table.
    const text = Object.values(parsed.cells).filter((value) => typeof value === 'string')
    if (text.length) table.notes.push(text.join(' '))
  })

  return { title: intro[0], description: intro[1], tables }
}

/**
 * Every table of every sheet of a Standard workbook.
 * @returns {{ sheets: Record<string, { title?: string, description?: string, tables: object[] }>, warnings: string[] }}
 */
export function readStandardTables(workbook) {
  const warnings = []
  const sheets = {}
  for (const name of workbook.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1, defval: undefined, raw: true })
    sheets[name] = readSheetTables(name, rows, warnings)
  }
  return { sheets, warnings }
}

/** Sheet lookup ignoring case/accents ("PREMISES" = "Premises"). */
export function findSheet(sheets, name) {
  const target = normalizeLabel(name)
  const found = Object.keys(sheets).find((sheetName) => normalizeLabel(sheetName) === target)
  return found ? sheets[found] : undefined
}

/** Tables of a sheet whose title contains `fragment` (normalized). */
export function tablesMatching(sheet, fragment) {
  const target = normalizeLabel(fragment)
  return (sheet?.tables ?? []).filter((table) => normalizeLabel(table.title).includes(target))
}

/** Value of a row's cell, by any of the header labels it may have. */
export function cellOf(row, ...labels) {
  for (const label of labels) {
    const value = row.cells[columnId(label)]
    if (value !== undefined) return value
  }
  // Prefix match: "Useful life (years)" found by "useful life".
  for (const label of labels) {
    const prefix = columnId(label)
    const id = Object.keys(row.cells).find((candidate) => candidate.startsWith(prefix))
    if (id) return row.cells[id]
  }
  return undefined
}

export const numberOf = (row, ...labels) => toNumberOrUndefined(cellOf(row, ...labels))

export function textOf(row, ...labels) {
  const value = cellOf(row, ...labels)
  return value === undefined ? undefined : String(value)
}
