/**
 * D1 access for the Standard 1.0 workbook tables (migration 0022).
 *
 * A workbook has thousands of cells, and a Worker invocation has a query
 * budget, so each level is inserted with ONE statement per chunk: the rows go
 * as a JSON array bound to a single parameter and SQLite expands it with
 * json_each. Generated ids are read back with one SELECT per level.
 */

const JSON_CHUNK = 2000;

function chunks(items, size = JSON_CHUNK) {
  const result = [];
  for (let index = 0; index < items.length; index += size) result.push(items.slice(index, index + size));
  return result;
}

/** INSERT INTO table (columns) SELECT $[0], $[1]... FROM json_each(?) */
function insertFromJson(database, table, columns) {
  const select = columns.map((_, index) => `json_extract(value, '$[${index}]')`).join(', ');
  const sql = `INSERT INTO ${table} (${columns.join(', ')}) SELECT ${select} FROM json_each(?)`;
  return (tuples) => chunks(tuples).map((chunk) => database.prepare(sql).bind(JSON.stringify(chunk)));
}

async function runAll(database, statements) {
  if (statements.length) await database.batch(statements);
}

const SHEETS_OF_GAME = 'SELECT s.id FROM standard_sheets s WHERE s.game_id = ?';
const TABLES_OF_GAME = `SELECT t.id FROM standard_tables t WHERE t.sheet_id IN (${SHEETS_OF_GAME})`;
const ROWS_OF_GAME = `SELECT r.id FROM standard_rows r WHERE r.table_id IN (${TABLES_OF_GAME})`;

/** @param {ReturnType<import('../mappers/standard-workbook.mapper.js').toStandardWorkbookPlan>} plan */
export async function insertStandardWorkbook(database, gameId, plan) {
  if (!plan) return;
  const { workbook } = plan;
  await database
    .prepare(
      `INSERT INTO standard_workbooks
        (game_id, business_family, family_label, standard_version, first_projection_year, projection_horizon)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .bind(
      gameId,
      workbook.businessFamily,
      workbook.familyLabel,
      workbook.standardVersion,
      workbook.firstProjectionYear,
      workbook.projectionHorizon
    )
    .run();

  const insertSheets = insertFromJson(database, 'standard_sheets', ['game_id', 'name', 'position', 'title', 'description']);
  await runAll(
    database,
    insertSheets(plan.sheets.map((sheet) => [gameId, sheet.name, sheet.position, sheet.title, sheet.description]))
  );
  const sheetRows = await database.prepare('SELECT id, name FROM standard_sheets WHERE game_id = ?').bind(gameId).all();
  const sheetIdByName = new Map((sheetRows.results ?? []).map((row) => [row.name, row.id]));

  const insertTables = insertFromJson(database, 'standard_tables', [
    'sheet_id', 'position', 'title', 'sheet_row', 'header_row', 'notes',
  ]);
  await runAll(
    database,
    insertTables(
      plan.sheets.flatMap((sheet) =>
        sheet.tables.map((table) => [
          sheetIdByName.get(sheet.name), table.position, table.title, table.sheetRow, table.headerRow, table.notes,
        ])
      )
    )
  );
  const tableRows = await database
    .prepare(`SELECT id, sheet_id, position FROM standard_tables WHERE sheet_id IN (${SHEETS_OF_GAME})`)
    .bind(gameId)
    .all();
  const tableId = new Map((tableRows.results ?? []).map((row) => [`${row.sheet_id}:${row.position}`, row.id]));
  const tablesWithIds = plan.sheets.flatMap((sheet) =>
    sheet.tables.map((table) => ({ ...table, id: tableId.get(`${sheetIdByName.get(sheet.name)}:${table.position}`) }))
  );

  const insertColumns = insertFromJson(database, 'standard_columns', ['table_id', 'position', 'column_id', 'label', 'year']);
  const insertRows = insertFromJson(database, 'standard_rows', ['table_id', 'position', 'row_key', 'sheet_row']);
  await runAll(database, [
    ...insertColumns(
      tablesWithIds.flatMap((table) =>
        table.columns.map((column) => [table.id, column.position, column.columnId, column.label, column.year])
      )
    ),
    ...insertRows(
      tablesWithIds.flatMap((table) => table.rows.map((row) => [table.id, row.position, row.rowKey, row.sheetRow]))
    ),
  ]);
  const rowRows = await database
    .prepare(`SELECT id, table_id, position FROM standard_rows WHERE table_id IN (${TABLES_OF_GAME})`)
    .bind(gameId)
    .all();
  const rowId = new Map((rowRows.results ?? []).map((row) => [`${row.table_id}:${row.position}`, row.id]));
  const rowsWithIds = tablesWithIds.flatMap((table) =>
    table.rows.map((row) => ({ ...row, id: rowId.get(`${table.id}:${row.position}`) }))
  );

  const insertCells = insertFromJson(database, 'standard_cells', ['row_id', 'column_id', 'number_value', 'text_value']);
  const insertYears = insertFromJson(database, 'standard_row_years', ['row_id', 'year', 'value']);
  await runAll(database, [
    ...insertCells(
      rowsWithIds.flatMap((row) => row.cells.map((cell) => [row.id, cell.columnId, cell.numberValue, cell.textValue]))
    ),
    ...insertYears(rowsWithIds.flatMap((row) => row.years.map((item) => [row.id, item.year, item.value]))),
  ]);
}

/** Every stored row of one game's workbook (fromStandardWorkbookRows input), or null. */
export async function getStandardWorkbookRows(database, gameId) {
  const workbook = await database.prepare('SELECT * FROM standard_workbooks WHERE game_id = ?').bind(gameId).first();
  if (!workbook) return null;
  const all = async (sql) => (await database.prepare(sql).bind(gameId).all()).results ?? [];
  return {
    workbook,
    sheets: await all('SELECT id, name, position, title, description FROM standard_sheets WHERE game_id = ?'),
    tables: await all(
      `SELECT id, sheet_id, position, title, sheet_row, header_row, notes
       FROM standard_tables WHERE sheet_id IN (${SHEETS_OF_GAME})`
    ),
    columns: await all(
      `SELECT table_id, position, column_id, label, year FROM standard_columns WHERE table_id IN (${TABLES_OF_GAME})`
    ),
    rows: await all(
      `SELECT id, table_id, position, row_key, sheet_row FROM standard_rows WHERE table_id IN (${TABLES_OF_GAME})`
    ),
    cells: await all(
      `SELECT row_id, column_id, number_value, text_value FROM standard_cells WHERE row_id IN (${ROWS_OF_GAME})`
    ),
    years: await all(`SELECT row_id, year, value FROM standard_row_years WHERE row_id IN (${ROWS_OF_GAME})`),
  };
}

/** Children first: D1 enforces the foreign keys. No-op for a Novus game. */
export async function deleteStandardWorkbook(database, gameId) {
  const statements = [
    `DELETE FROM standard_row_years WHERE row_id IN (${ROWS_OF_GAME})`,
    `DELETE FROM standard_cells WHERE row_id IN (${ROWS_OF_GAME})`,
    `DELETE FROM standard_rows WHERE table_id IN (${TABLES_OF_GAME})`,
    `DELETE FROM standard_columns WHERE table_id IN (${TABLES_OF_GAME})`,
    `DELETE FROM standard_tables WHERE sheet_id IN (${SHEETS_OF_GAME})`,
    'DELETE FROM standard_sheets WHERE game_id = ?',
    'DELETE FROM standard_workbooks WHERE game_id = ?',
  ];
  await database.batch(statements.map((sql) => database.prepare(sql).bind(gameId)));
}
