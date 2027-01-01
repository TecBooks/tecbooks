/**
 * CBM `standard.sheets` (StandardReader, src/.../readers/standard/standardTables.js)
 * ↔ the generic Standard tables of migration 0022.
 *
 * Lossless on purpose: users add rows, columns and whole tables to any sheet,
 * so every sheet, table, column, row, cell and year value is kept as read.
 * Blank cells are not stored; a missing year reads back as null (the reader's
 * own blank).
 *
 * Energy is not a Standard 1.0 workbook yet (old format): never stored here.
 */

const NOT_STANDARD_FAMILIES = new Set(['ENERGY']);

const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value);

/**
 * Rows to insert for one project, or null when the CBM is not a Standard
 * workbook (Novus upload, Energy, or no sheets).
 */
export function toStandardWorkbookPlan(cbm) {
  const sheets = cbm?.standard?.sheets;
  const family = cbm?.metadata?.family;
  if (!sheets || typeof sheets !== 'object' || !family || NOT_STANDARD_FAMILIES.has(family)) return null;

  const years = cbm?.timeline?.years ?? [];
  if (!Number.isInteger(years[0]) || !years.length) return null;

  return {
    workbook: {
      businessFamily: family,
      familyLabel: cbm.metadata.familyLabel ?? null,
      standardVersion: cbm.metadata.standardVersion ?? null,
      firstProjectionYear: years[0],
      projectionHorizon: years.length,
    },
    sheets: Object.entries(sheets).map(([name, sheet], sheetPosition) => ({
      name,
      position: sheetPosition,
      title: sheet?.title ?? null,
      description: sheet?.description ?? null,
      tables: (sheet?.tables ?? []).map((table, tablePosition) => ({
        position: tablePosition,
        title: table.title,
        sheetRow: table.row,
        headerRow: table.headerRow ?? null,
        notes: table.notes?.length ? JSON.stringify(table.notes) : null,
        columns: [
          ...(table.columns ?? []).map((column) => ({ columnId: column.id, label: column.label, year: null })),
          ...(table.years ?? []).map((year) => ({ columnId: String(year), label: String(year), year })),
        ].map((column, position) => ({ ...column, position })),
        rows: (table.rows ?? []).map((row, rowPosition) => ({
          position: rowPosition,
          rowKey: row.key ?? null,
          sheetRow: row.row,
          cells: Object.entries(row.cells ?? {})
            .filter(([, value]) => value !== undefined && value !== null)
            .map(([columnId, value]) => ({
              columnId,
              numberValue: isFiniteNumber(value) ? value : null,
              textValue: isFiniteNumber(value) ? null : String(value),
            })),
          years: Object.entries(row.byYear ?? {})
            .filter(([, value]) => isFiniteNumber(value))
            .map(([year, value]) => ({ year: Number(year), value })),
        })),
      })),
    })),
  };
}

function groupBy(items, keyOf) {
  const groups = new Map();
  for (const item of items ?? []) {
    const key = keyOf(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return groups;
}

const byPosition = (a, b) => a.position - b.position;

/**
 * D1 rows of one workbook → `{ family, familyLabel, standardVersion, sheets }`,
 * `sheets` in the reader's exact shape (standardTables.readSheetTables).
 */
export function fromStandardWorkbookRows({ workbook, sheets, tables, columns, rows, cells, years }) {
  if (!workbook) return null;
  const tablesBySheet = groupBy(tables, (table) => table.sheet_id);
  const columnsByTable = groupBy(columns, (column) => column.table_id);
  const rowsByTable = groupBy(rows, (row) => row.table_id);
  const cellsByRow = groupBy(cells, (cell) => cell.row_id);
  const yearsByRow = groupBy(years, (year) => year.row_id);

  const sheetEntries = [...(sheets ?? [])].sort(byPosition).map((sheet) => {
    const sheetTables = [...(tablesBySheet.get(sheet.id) ?? [])].sort(byPosition).map((table) => {
      const tableColumns = [...(columnsByTable.get(table.id) ?? [])].sort(byPosition);
      const tableYears = tableColumns.filter((column) => column.year !== null).map((column) => column.year);
      return {
        sheet: sheet.name,
        title: table.title,
        row: table.sheet_row,
        headerRow: table.header_row,
        columns: tableColumns
          .filter((column) => column.year === null)
          .map((column) => ({ id: column.column_id, label: column.label })),
        years: tableYears,
        rows: [...(rowsByTable.get(table.id) ?? [])].sort(byPosition).map((row) => {
          const stored = new Map((yearsByRow.get(row.id) ?? []).map((item) => [item.year, item.value]));
          return {
            key: row.row_key,
            row: row.sheet_row,
            cells: Object.fromEntries(
              (cellsByRow.get(row.id) ?? []).map((cell) => [
                cell.column_id,
                cell.number_value !== null ? cell.number_value : cell.text_value,
              ]),
            ),
            byYear: Object.fromEntries(tableYears.map((year) => [year, stored.get(year) ?? null])),
          };
        }),
        notes: table.notes ? JSON.parse(table.notes) : [],
      };
    });
    const value = { tables: sheetTables };
    if (sheet.title !== null) value.title = sheet.title;
    if (sheet.description !== null) value.description = sheet.description;
    return [sheet.name, value];
  });

  return {
    family: workbook.business_family,
    familyLabel: workbook.family_label,
    standardVersion: workbook.standard_version,
    sheets: Object.fromEntries(sheetEntries),
  };
}

/** GET /api/feasibility/:gameId: the Novus-table CBM plus its Standard workbook. */
export function withStandardWorkbook(cbm, workbook) {
  if (!workbook) return cbm;
  return {
    ...cbm,
    metadata: {
      ...cbm.metadata,
      family: workbook.family,
      familyLabel: workbook.familyLabel,
      standardVersion: workbook.standardVersion,
    },
    standard: { sheets: workbook.sheets },
  };
}
