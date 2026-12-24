-- TECBooks Standard 1.0 workbooks (every business family: Manufacturing,
-- Transformative, Agribusiness, Real Estate, Human Capital, Energy).
--
-- The family models (src/sims/project-feasibility/domain/models/) calculate
-- from `cbm.standard.sheets`: every TABLE block of every data sheet, lossless.
-- Users add rows, columns AND whole tables to any sheet, so there is no table
-- per family: the workbook is stored generically, in the reader's own shape
-- (standardTables.js), and `standardModelOf(cbm)` rebuilds the sections.
--
-- One workbook per game (game IS the project via feasibility_projects.game_id).
-- The Novus tables keep receiving the Novus fields (Manufacturing screens).
-- Blank cells are not stored: a missing cell / year reads as blank (null).

CREATE TABLE "standard_workbooks" (
  "game_id" INTEGER PRIMARY KEY,
  "business_family" TEXT NOT NULL,          -- BusinessFamily enum: MANUFACTURING, REAL_ESTATE...
  "family_label" TEXT,                      -- General › business_family as written
  "standard_version" TEXT,                  -- General › standard_version
  "first_projection_year" INTEGER NOT NULL,
  "projection_horizon" INTEGER NOT NULL,
  "created_at" TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY ("game_id") REFERENCES "games"("id")
);

-- A data sheet (General, PREMISES, ..., Industry, Operaciones).
CREATE TABLE "standard_sheets" (
  "id" INTEGER PRIMARY KEY,
  "game_id" INTEGER NOT NULL,
  "name" TEXT NOT NULL,
  "position" INTEGER NOT NULL,              -- order in the workbook
  "title" TEXT,
  "description" TEXT,
  FOREIGN KEY ("game_id") REFERENCES "standard_workbooks"("game_id")
);
CREATE UNIQUE INDEX "idx_standard_sheets_game_name" ON "standard_sheets" ("game_id", "name");

-- A TABLE block of a sheet.
CREATE TABLE "standard_tables" (
  "id" INTEGER PRIMARY KEY,
  "sheet_id" INTEGER NOT NULL,
  "position" INTEGER NOT NULL,              -- order in the sheet
  "title" TEXT NOT NULL,
  "sheet_row" INTEGER NOT NULL,             -- row of the TABLE marker
  "header_row" INTEGER,
  "notes" TEXT,                             -- JSON array of the text-only rows
  FOREIGN KEY ("sheet_id") REFERENCES "standard_sheets"("id")
);
CREATE INDEX "idx_standard_tables_sheet" ON "standard_tables" ("sheet_id");

-- Header columns of a table. Year columns have "year" set (the table's years).
CREATE TABLE "standard_columns" (
  "id" INTEGER PRIMARY KEY,
  "table_id" INTEGER NOT NULL,
  "position" INTEGER NOT NULL,
  "column_id" TEXT NOT NULL,                -- normalized label (standardTables columnId)
  "label" TEXT NOT NULL,
  "year" INTEGER,
  FOREIGN KEY ("table_id") REFERENCES "standard_tables"("id")
);
CREATE INDEX "idx_standard_columns_table" ON "standard_columns" ("table_id");

-- A data row of a table (Key in column A; a row without a key is kept too).
CREATE TABLE "standard_rows" (
  "id" INTEGER PRIMARY KEY,
  "table_id" INTEGER NOT NULL,
  "position" INTEGER NOT NULL,
  "row_key" TEXT,
  "sheet_row" INTEGER NOT NULL,
  FOREIGN KEY ("table_id") REFERENCES "standard_tables"("id")
);
CREATE INDEX "idx_standard_rows_table" ON "standard_rows" ("table_id");
CREATE INDEX "idx_standard_rows_key" ON "standard_rows" ("row_key");

-- Non-year cells (Item, Category, Unit, Value, Classification, benefit %...).
CREATE TABLE "standard_cells" (
  "row_id" INTEGER NOT NULL,
  "column_id" TEXT NOT NULL,
  "number_value" REAL,
  "text_value" TEXT,
  PRIMARY KEY ("row_id", "column_id"),
  FOREIGN KEY ("row_id") REFERENCES "standard_rows"("id")
);

-- Year cells: one value per row and year.
CREATE TABLE "standard_row_years" (
  "row_id" INTEGER NOT NULL,
  "year" INTEGER NOT NULL,
  "value" REAL NOT NULL,
  PRIMARY KEY ("row_id", "year"),
  FOREIGN KEY ("row_id") REFERENCES "standard_rows"("id")
);
