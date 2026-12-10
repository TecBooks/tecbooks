# Patterns

Project Feasibility V1: one user uploads year-0 InputNovus workbooks, grouped as a **program** (thin folder). Each Excel is one **actual operating business** → one `games` row + one `game_teams` row. Not a shop catalog, not a classroom lobby.

## Worker layers

```
routes → logger + session → controllers → usecases → services → models → env.DB / env.R2
```

Copy `worker/src/routes/programs.route.js` and `auth`. Pages and React components do **not** import axios. Feasibility HTTP lives in `src/sims/project-feasibility/api/`. Hooks call those functions.

## Identity and storage

- Session cookie is the auth source of truth: httpOnly JWT `session`, 7 days. `localStorage.tecbooks_user` is display-only and must not keep the UI “logged in” after the cookie dies.
- Worker session failures: `401 { "error": "session_invalid" }` from `session.middleware` only. Login 401s use other codes (`form_identifier_not_found`, `form_password_incorrect`).
- Client: shared axios lives in `src/utils/worker.util.js`. Its interceptor calls `logout` on `session_invalid` only — never on status 401 alone. TanStack skips retry/refetch for that code.

- Program: `feasibility_programs` (`name`, `created_by`).
- Child: `feasibility_projects` (`program_id`, `name`, `game_id`, `r2_key`). Not VAN `projects`.
- `games.class_id`: find-or-create class **"Project Feasibility"** under school slug **`general`**.
- Original Excel → R2 binding **`env.R2`**. Object key: `feasibility/{userId}/{programId}/{gameId}/{filename}`. Persist that string as `r2_key`. No R2 access key in `.env`; bucket name is `wrangler.jsonc` → `r2_buckets[].bucket_name`.
- Do **not** persist `derivedBase`, and do **not** put a CBM document on `GET /api/programs`. Both workbook types (InputNovus and Standard 1.0) now parse to the same CBM and are exploded into the Novus tables. `standard_models.document` (`game_id`, JSON) holds the second Standard strategy's document (today only rows stored before `standardToCbm`); `GET /api/feasibility/:gameId` returns that document when the row exists (see `technical-debt.md`).
- `employees.schedule` is a schema default (`full-time` row in migrations). Not an Excel field.

## Catalog (list / sidebar / cards)

| | |
|---|---|
| HTTP | `GET /api/programs` (session cookie) |
| Shape | `{ id, name, createdAt, projects: [{ id, name, gameId, r2Key }] }` |
| Client | `listProgramsRequest` → TanStack `queryKey: ['programs']` (`ProgramsContext`, `useProgram`) |
| After POST | `invalidateQueries({ queryKey: ['programs'] })` |

Upload is multipart: `name`, `projects` (JSON, CBM **without** `derivedBase`), `files` (one Excel per project, same order). Parse stays on the client; the worker explodes the CBM into Novus tables.

## Tab data (financial statements)

**Do not** read `project.cbm` from the catalog GET. It is not there.

**Current (compat — see `technical-debt.md`):**

| | |
|---|---|
| HTTP | `GET /api/feasibility/:gameId` |
| Client | `useFeasibilityModel(project.gameId)` → `queryKey: ['feasibility-model', gameId]` |
| Where | `src/hooks/sims/project/useFeasibilityModel.js` |
| Wired in | `ProjectDashboard` TabContent attaches `{ ...project, cbm }` for Income / Outflows / Ratios / Flujo |

**New work:** add a tab-scoped GET + TanStack key (table above in `technical-debt.md`). Query Novus tables by `gameId` (`premises`, `expenses`, `game_team_employees`, `game_team_assets`, `boms`, `capacity`, purchase orders). Never hardcode `gameId = 1`. `enabled: Number.isInteger(gameId) && gameId > 0`.

## Excel dialects

Templates and strategies live side by side; the user picks neither. `parse/templates.js` is the registry: each template (`standard-manufacturing`, `inputnovus`, future ones) has `recognize(workbook)` → `yes | maybe | no` and an ordered list of strategies. Detection is by content (Standard: sheets `General` + `PREMISES` + `Dictionary` and General › `business_family`; InputNovus: its sheets, ES or EN); the file name prefix (`STD-MFG_`, `NOVUS_`) only settles a tie or a blank business family. An unknown business family is an error, never read as Manufacturing. `readWithTemplate` runs the strategies in order and keeps the first whose result has no `unsupported` (what it cannot represent, not a data mistake); a skipped strategy leaves a `Read as …` warning. The parse result carries `template` and `strategy`.

- New template: add an entry to `TEMPLATES`. New way to read one: add a strategy to its list. Do not branch on file type anywhere else.
- CBM strategies (`inputNovus.js` `readInputNovus`, `standard/standardStrategies.js` `standardCbmStrategy`) fill the **same** CBM (`createProjectClass`) and end in the same `finishProject.js`: `applyDerivedBase`, `validateProjectClass`, coherence checks, year report. No CBM strategy returns its own shape or skips validation.

- Standard → CBM conversions live next to each field in `standardToCbm.js`, each with the F1 value it reproduces: horizon = `projection_horizon - 1`; units per hour → seconds per unit; capex spend → running total (gross value in service); Expenses by their `Unit` column (`pesos per month` as is, `pesos per year` ÷ 12, other units reported); Christmas bonus days ÷ 12 → `aguinaldo`; vacation days × premium ÷ 360 → `primaVacacional`; loan `Term (months)` → `timeline.financingPeriods`; one machine per row of "Processes and productive resources" with zero acquisition (its cost is in capex); "Machinery installation and civil works" is not read because the CBM adds civil works at 35% of machinery (a different typed value is reported).
- Equivalence guard: `parse/standard/standardToCbm.test.js` reads the same project (F1) in both templates and asserts the same cash flow every year and the same IRR (24.81%). Any change to either reader or the shared pipeline must keep it green.
- The upload page's horizon picker works for both: Standard suggests its General year (`candidates: [{ sheet: 'General', firstYear }]`) and a different pick is honored with a warning.
- Second Standard strategy (keep it, it is not legacy): `standardDocumentStrategy` → `buildStandardProject` → `standard_models.document` → `isStandardProject` → `src/sims/project-feasibility/standard/` + `src/components/sims/program/standard/`. It reads the template as its own document (multi-product, per-year prices). Used when `standardToCbm` reports `unsupported` (today: more than one product). Only the chosen strategy's output is stored; the original workbook is in R2, so any strategy can re-read it.
- Standard messages: `finishProject` runs the same `validateProjectClass` + `checkProjectCoherence` for both templates; for `metadata.source === 'standard-excel'` it rewords them with `parse/standard/standardTerms.js` and skips `COHERENCE_NOT_FOR_STANDARD`. `standardToCbm` applies the same year-column rule (`detectYearHeader` + `report.checkHeader`) to every yearly table with data. A new shared message worded in InputNovus terms needs a `REWORDS` entry.
## Years (horizon)

- Year zero and projection length are picked by the user at upload (`NewProgram` → "Year zero" picker, pre-selected by `parse/yearZero.js` `detectYearZero`; "Projection" picker, 2-15 years (`MIN/MAX_PROJECTION_YEARS`), default 10). Horizon = year zero .. +N (`horizonYears(yearZero, projectionYears)`). Size series by `timeline.years.length`, never by `HORIZON_LENGTH` (legacy 11).
- A project's years are `cbm.timeline.years` (`projectYears(cbm)` in `constants.js`). Every per-year series (`premises.*`, `capacity.line.*`, `acquisitionByYear`) is indexed from that year zero: `series[i]` ↔ `timeline.years[i]`. Map index→year with `yearMapFromSeries(series, years, timelineStart(cbm))`.
- **Do not** use `HORIZON_YEARS` / `HORIZON_START_YEAR` (legacy 2025 default) to label or index project data, and never `2025 + index` in the worker (assets carry `yearly: [{year, cost}]` from `cbm-to-game.mapper.js`).
- Sheet readers take a `report` (`parse/yearReport.js`): a year header that skips a year or lacks a horizon year → **error** (blocks upload); a blank cell under an existing year column → **warning**. Invalid files stay staged so the user can change year zero and re-parse (`StagingContext.setYearZero`).
- A row is a year header only if it has ≥2 year-like cells strictly increasing (`detectYearHeader`).

## Upload coherence checks

- `validation/coherenceChecks.js` `checkProjectCoherence(project)` runs in `parseNovusProject` after `validateProjectClass`. Impossible data → `severity: 'error'` (blocks upload); incoherent strategy / likely mistake → `'warning'`. Issues are `{ id, severity, title, message }` and also land in `validation.coherence`.
- New check = one function + one case in `coherenceChecks.test.js` (clone the parsed official template, break one thing, assert the id). The official template must stay at 0 issues.
- Don't check fields no calculation reads (e.g. Premisas "Tipo de cambio") - noise.

## Workbook languages and dynamic reads

- Sheet names: `SHEET_ALIASES` (`constants.js`) maps each canonical sheet to its Spanish and English names (`Premisas`/`Premises`, `Capacidad`/`Capacity`, `Inversion`/`Investment`, `Servicios`/`Services`, `Empleados_2`/`Employees_2`). Add a language = add an alias here.
- Columns and rows are found by **header label**, never by fixed index, with the old position only as a fallback: `pickColumn` / `pickColumnStartingWith` (`parse/sheets.js`). Label maps (`PREMISES_ROWS`, `LINE_LABELS`, `EMPLOYEE_HEADER`, `MACHINE_COLUMN_PREFIXES`, `ASSET_BLOCKS`) hold both languages.
- COs: the yearly list is the "Year Zero | Total" pair found by header; year zero is the yearly row whose year equals the selected year zero. BOM: parts start under the row whose first cell is "ID", product name is the "Product:"/"Producto:" row.
- Investment categories are structural (any year-header row starts a category); a new category needs its own Premisas depreciation row (`Depreciation rate - X` or `Porcentaje depreciacion X`), or the upload is blocked.
- Category keywords are substring matches: "transportation equipment" does NOT contain "transport equipment", so each list (`computeFixedAssets`, `outflowCalculations`, `validateProjectClass`, `sheets.js`) needs both spellings. Standard's "Vehicles" is matched by `vehicle` in `outflowCalculations` (otherwise it is counted as an extra category on top of the transport bucket).
- Employee category, in this order: name prefix (MOD/DL direct, MOID/IL indirect, IM/ME engineering); then the Standard `Classification` label (`Direct labor`, `Indirect labor`, `Engineering`, `Administration`); then name guesses (Ingeniero/Engineer, exact names); then InputNovus type (administracion/administration, operacion/operations). Same rule and order in `applyDerivedBase.js` and `worker/src/mappers/cbm-to-game.mapper.js` (keep both in sync).
- **Read by category, never by fixed key or row.** Standard tables are found by their `TABLE` title; rows inside a table are grouped by their category text with `parse/standard/categories.js` (`groupByCategory(table, ['Category', 'Asset class'])`). A row a user adds under a category is read with the rest. Every Standard row keeps `sheet` and `sheetRow` (1-based Excel row) so a warning can name the cell (`locate(row)`). A row with numbers that the CBM cannot hold is a warning, never a silent drop (`hasValues` counts numbers only, not Item/Unit/Note text).
- Test fixtures: `src/test-fixtures/official-input-template_EN.xlsx` (older English sample), `public/official-input-template_EN.xlsx` (F1, English), `src/test-fixtures/F1_Standard_1.0.xlsx` (the same F1 project in Standard 1.0), and `public/official-input-template.xlsx` (Spanish).

## Editable fixed cells (user override, saved per project)

- `EditableTable` editing is globally off (`ROWS_EDITABLE = false`). To let the user edit ONE fixed row anyway, mark it `editable: true` in that table's `rows` (double-click to edit, dashed underline as hint).
- Persist those overrides with `useOverridesSync(gameId, slice, tableKey, rowKeys)` (`src/hooks/sims/project/`): saved in `row_table` under its own `tableKey` (e.g. `currentActivesOverrides`), one row per rowKey, `values = { [year]: value }`. No worker change needed.
- Call it where the table's totals are read for every tab (e.g. `useEffectiveBalanceTotals`), not only in the table component, so other tabs see the saved value without the table being opened.
- Example: Current Actives → Stocks (`balance/currentActivesOverrides.js`).

## Client folders

- Sim HTTP: `src/sims/project-feasibility/api/` (auth, programs). Other leftover sim HTTP still in `src/api/sims/<feature>/`.
- Sim hooks: `src/hooks/sims/project/`
- Worker feature: `worker/src/{routes,controllers,usecases,services,models,mappers}/`
- Redux in this sim: edit slices only (`src/store/costTable.store.js`), not the project document.
- Table/row formula help: `InfoTooltip` (`src/components/global/InfoTooltip.jsx`) next to `TableContainer` titles (`titleTooltip`) and row labels (`row.tooltip`). Same icon on `CollapsibleSection` via `tooltip`.
