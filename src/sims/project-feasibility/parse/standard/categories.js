import { normalizeLabel } from '../cells.js'

// Read a sheet block by its category text, not by fixed keys or positions.
// A row added under a category later is read like the others, because the
// block is found again each time from the labels the file holds.

/** The table column whose header is one of `candidates` (labels are normalized). */
export function categoryColumn(tableObject, candidates) {
  const columns = tableObject?.columns ?? []
  const wanted = candidates.map((name) => normalizeLabel(name))
  return columns.find((column) => wanted.includes(normalizeLabel(column))) ?? null
}

/**
 * Groups a table's rows by the text in its category column.
 * Returns { column, groups: Map<normalizedLabel, { label, rows }>, unlabeled }.
 * A row with no category text goes to `unlabeled` so it can be reported.
 */
export function groupByCategory(tableObject, candidates) {
  const column = categoryColumn(tableObject, candidates)
  const groups = new Map()
  const unlabeled = []
  for (const row of tableObject?.rows ?? []) {
    const label = String(column ? row.cells?.[column] ?? '' : '').trim()
    if (!label) {
      unlabeled.push(row)
      continue
    }
    const key = normalizeLabel(label)
    if (!groups.has(key)) groups.set(key, { label, rows: [] })
    groups.get(key).rows.push(row)
  }
  return { column, groups, unlabeled }
}

/** Where a row sits in the workbook, for warnings: "PREMISES row 12 (inventory)". */
export function locate(row) {
  return `${row.sheet} row ${row.sheetRow} (${row.key})`
}

/**
 * True when a row has a number in any column. Text (Item, Unit, Note) does not
 * count, so a template row with only a name is treated as empty.
 */
export function hasValues(row) {
  return Object.values(row?.cells ?? {}).some((value) => typeof value === 'number' && Number.isFinite(value))
}
