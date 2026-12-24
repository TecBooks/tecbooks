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
- Do **not** persist `derivedBase` or a `cbm_json` blob.
- `employees.schedule` is a schema default (`full-time` row in migrations). Not an Excel field.

## Catalog (list / sidebar / cards)

| | |
|---|---|
| HTTP | `GET /api/programs` (session cookie) |
| Shape | `{ id, name, createdAt, projects: [{ id, name, gameId, r2Key }] }` |
| Client | `listProgramsRequest` → TanStack `queryKey: ['programs']` (`ProgramsContext`, `useProgram`) |
| After POST | `invalidateQueries({ queryKey: ['programs'] })` |

Upload is multipart: `name`, `projects` (JSON, CBM **without** `derivedBase`), `files` (one Excel per project, same order). Parse stays on the client; the worker explodes the CBM into Novus tables.

Standard 1.0 uploads also store `cbm.standard.sheets` losslessly in the generic tables of migration 0022 (`standard_workbooks` › `standard_sheets` › `standard_tables` › `standard_columns` / `standard_rows` › `standard_cells` / `standard_row_years`; blank cells not stored):

- Mapper `worker/src/mappers/standard-workbook.mapper.js` (`toStandardWorkbookPlan`, `fromStandardWorkbookRows`, `withStandardWorkbook`); D1 access `worker/src/models/standard-workbook.model.js`.
- Write in `createProgram` (`persistGameFromPlan`), one `json_each` statement per level/chunk (query budget) — never one INSERT per cell.
- `GET /api/feasibility/:gameId` adds `standard.sheets` + `metadata.family/familyLabel/standardVersion`; `deleteGameGraph` deletes them before `games` (FKs).
- Energy is not stored (old format, not Standard 1.0). Novus uploads store nothing here.
- Test: `readers/standard/standardPersistence.test.js` (node:sqlite + the real migration; 6 fixtures round trip; family statements identical after reload). Any change to the reader's table shape must keep it green.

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
- Category keywords are substring matches: "transportation equipment" does NOT contain "transport equipment", so each list (`computeFixedAssets`, `outflowCalculations`, `validateProjectClass`, `sheets.js`) needs both spellings.
- Employee category: name prefix (MOD/DL direct, MOID/IL indirect, IM/ME engineering) first, then type (administracion/administration, operacion/operations). Same rule in `applyDerivedBase.js` and `worker/src/mappers/cbm-to-game.mapper.js` (keep both in sync).
- Test fixtures: `src/test-fixtures/official-input-template_EN.xlsx` (English template) and `public/official-input-template.xlsx` (Spanish).

## Feasibility domain (calculations as classes)

The CBM stays plain JSON (D1 round-trip, TanStack, Redux, the worker). Every calculation is a class over it, in `src/sims/project-feasibility/domain/`:

| Piece | File | Role |
|---|---|---|
| `YearSeries` | `YearSeries.js` | One value per year. `fromIndexed(series, years, start, fallback)` (CBM arrays) ↔ `toMap()` (`{ [year]: value }` the statements use). |
| `Project` | `Project.js` | Typed read-only view: `Project.fromCbm(json)` / `toCbm()`. `premises` (`Premises`), `positions` (`Position`), `machinery()` (Investment category first, else Capacity machines - the ONLY machinery rule), `assetClassOf(label)` (the ONLY asset-category match list), `operatingInputs(years)`. |
| Components | `components/` | `Payroll`, `DepreciationSchedule`, `Amortization` (`fixedRate` RF-56 loan, `yearlyRates` Outflows table), `Evaluation` (`irrTemplate` / `npvTemplate` - the teacher's method, never replaced). |
| Models | `models/` | `FeasibilityModel` = abstract base only (project, years, `memo`, registry, `statements()` contract). `ManufacturingModel` = Novus statements in the legacy shapes + hooks `production()` / `civilWorksRate`; `TransformativeModel` will **extend `ManufacturingModel`**. `StandardFamilyModel` = base of the Standard-only families (`EducationModel` = Human Capital, `RealEstateModel`, `AgribusinessModel`): they read `standardModelOf(cbm)`, never the Novus fields, and `statements()` returns `Statement`s whose row keys are the template's Operaciones keys. Register a family with `FeasibilityModel.register(BusinessFamily.X, Class)` and import it in `domain/model.js`. |
| Standard components | `components/standard/` | `StandardInputs` (calendar: `operatingFactor` time proration, `revenueFactor` seasonality proration, salary / inflation index, `carriedForward`; lookups by key), `StandardPayroll` (total monthly cost from every benefit % column, by Classification), `StandardExpenses` (annual by Unit), `StandardDepreciation` (rate of the purchase year, capped at cost, `startYearOf` / `keep`), `StandardLoan` (monthly schedule, grace, equal principal). Reuse them for a new family. |
| Statement | `statements/Statement.js` | Ordered rows `{ key, label, series: YearSeries }`; `row(key)` throws on an unknown key. |
| Statements | `statements/cashFlowRows.js` | Flujo rows + base value per row (pure). |
| Readers | `readers/` | `WorkbookReader` (`id`, `canRead(workbook)`, `read(input, options)`), `NovusReader`, `StandardReader`, `ReaderRegistry` (`readers.parse`, `parseProjectFile` = upload entry). New format = one reader registered there. |
| Standard 1.0 | `readers/standard/` | `standardTables.js` = generic: every `TABLE` block of every sheet, every row (key, sheet row, cells by header id, `byYear`). `standardSections.js` = meaning: tables → the `datos_poo.mmd` sections, matched by table title + row Category (never a fixed key/table list); `PREMISE_KEYS` names the premises the model uses; `manufacturingParams(industry)` = Industry view for Manufacturing. `standardModel.js` rebuilds the sections from a CBM. |

- Standard CBM: `{ metadata: { source: 'standard-excel', family }, timeline, standard: { sheets }, ...Novus fields }`. `standard.sheets` = every table (lossless; Instructions/Dictionary dropped) - read sections with `standardModelOf(cbm)`, never store them. The Novus fields (`premises`, `demand`, `capacity`, `bom`, `assets`, `employees`, `services`) are filled by `standard/novusFields.js`, because the models and the worker DB mappers read those.
- Users add rows AND whole tables to any Standard sheet: a new reader rule must read every matching table and keep what it does not understand in the generic `series` / `parameters` / `lists` maps.
- Upload: `StandardReader` is in the registry. `CALCULATED_FAMILIES` (Manufacturing, Novus tabs) and `MODELLED_FAMILIES` (Human Capital, Real Estate, Agribusiness, Standard dashboard) pass; for the modelled ones the reader runs the family model at upload (an exception = error, its warnings shown) and skips the Novus-mapping warnings. The rest (Transformative, Energy) are blocked: no model yet.
- Standard dashboard (`src/sims/project-feasibility/standard/`): `standardTabsFor(cbm)` gives the family tabs (`FAMILY_TABS`: Inputs first, then `sections` = statement keys of `feasibilityModelFor(cbm).statements()`, optional `chart` / `evaluation`); `ProjectDashboard` renders `StandardDashboard` instead of the Novus `TabContent` when it is not null. A new family = its tabs there + the model; no new page.
- Standard input edits: `standardEdits.js` (`inputTables`, `applyEdits`, `cbmWithEdits`; result sheets Operaciones/Operations excluded) + hook `hooks/sims/project/useStandardEdits.js` (debounced save to `row_table`, tableKey `standardInputs`, via `PUT /api/feasibility/:gameId/rows/:tableKey`). Statements are recalculated in the browser from the edited CBM; nothing else is stored.
- Reusable UI: `EditableTable` works without a Redux slice (`onEditCell`, `showTotal`, per-row `editable` / `formatValue` / `emphasis`); `components/global/StatCard.jsx`; `costTable/NetFlowChart.jsx` = presentational chart (`NetFlowGraph` = Novus data + it).
- Standard family tests: `models/standardFamilies.test.js` compares every model row with the Operaciones row of the same Key in the fixture itself (the template's cached results). A new family model = same kind of oracle test.
- Labor class: a CBM employee may carry `category` (Standard Classification). `applyDerivedBase` and the worker mappers use it before the Novus name-prefix classifier; the worker stores it in `employees.job_title` and `game-to-cbm.mapper.js` returns it.
- Tests: `readers/standard/standardReader.test.js` (6 fixtures in `src/test-fixtures/standard/`, added rows/tables, F1 Standard = case1 Novus for every shared input AND for the income statement, financing, cash flow, IRR and balance).

- Calculations: `feasibilityModelFor(cbm)` from `domain/model.js` (NOT `domain/index.js`: the readers import the parser, which imports the calculations through `coherenceChecks` - `model.js` keeps that out of the cycle).
- One model instance = one calculation; results are memoized on it (`model.memo(key, fn)`). Do not cache models across calls - the CBM can change between them.
- The old functions (`buildCostOfSales`, `cbmToCostTableInputs`, `computeFinancing`, `computeCashBalanceByYear`, `computeActives`/`computePassives`, `computeFixedAssets*`, `computeInvestment`, `computeProductionCost`, outflow helpers...) are thin wrappers that build a model - React tabs and hooks keep calling them. New code calls the model.
- Shared formula primitives stay in `src/utils/dashboard/` (the standalone Cost Table uses them too). Do not copy them into the domain.
- Safety net: `model/cbmGolden.test.js` (independent Python oracle) + `model/cbmPipeline.snapshot.test.js` (27 JSON under `model/__snapshots__/pipeline/`: every public calculation × 3 workbooks). A change to any of them is either a bug or an intentional fix (`-u` + explain in the commit).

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
