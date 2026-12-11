# Patterns

Project Feasibility V1: one user uploads year-0 InputNovus workbooks, grouped as a **program** (thin folder). Each Excel is one **actual operating business** → one `games` row + one `game_teams` row. Not a shop catalog, not a classroom lobby.

## Worker layers

```
routes → logger + session → controllers → usecases → services → models → env.DB / env.R2
```

Copy `worker/src/routes/programs.route.js` and `auth`. Pages and React components do **not** import axios. Feasibility HTTP lives in `src/sims/project-feasibility/api/`. Hooks call those functions.

Game room testing: a player is the game session token from `POST /api/games/rooms/:code/join` (new random id per join, kept in the tab's `sessionStorage`), not the account. One login can fill a lobby: `pnpm --dir worker bots --code <room> --bots N` (`worker/scripts/lobby-bots.mjs`; localhost or the develop worker only; `--register` creates the bot login; `--shuffle` picks random teams when the teacher allows changes). By hand, each new tab (not a duplicated one) joins as another player.

Team payroll in a game: each team edits its own copy of the project's employees. It lives in the GameRoom Durable Object (`teamEmployees: { [teamId]: Employee[] }`, seeded once from D1 via `listProjectEmployees`), never in D1, so the uploaded project stays untouched. WS messages: `employees_get` (student: own team; teacher: `payload.teamId`), `employee_create` / `employee_update` / `employee_delete` (students only, own team), answered with `team_employees` to that team and the teacher. Validation is `services/team-employees.service.js` (`sanitizeEmployee`; rates are decimals). The student dashboard recomputes with that payroll (`ProjectDashboard` `liveEmployees` → `applyTeamDecisions`), and the table's "Integrated salary" uses the same `integratedSalary` helper.

Team suppliers in a game: same pattern as payroll. DO keys `supplierSetup` (the project's BOM rows + `suppliers` catalog, read once) and `teamSuppliers: { [teamId]: { [requiredMaterialId]: { supplierId, unitCost } } }`, seeded at random per team (`services/team-suppliers.service.js`, price rule `supplier-assignment.logic.js`). WS: `suppliers_get` (teacher: `payload.teamId`), `supplier_change` (students, running game) → `team_suppliers` to that team and the teacher. CBM BOM parts carry `requiredMaterialId` for this. The per-player D1 version (`/api/feasibility/:gameId/suppliers`, `player_part_supplier`) is not used by game rooms.

Team decisions → numbers: `src/sims/project-feasibility/game/teamDecisions.js` `applyTeamDecisions(cbm, { premises, employees, partCosts }, rate)` is the ONLY place a team's choices enter the model. The dashboard uses it (instant recalculation; room amounts are MXN, `cbm.currencyRate` converts) and so does the worker's round close. Don't recompute team results any other way.

Rounds: one round = one project year (round 1 = year zero). When a round ends (`endRound` → `closeRoundYear`) each team's `productionState.teams[id].balance` += that year's net cash flow (`yearNetCashFlow` = Cash Flows tab ending − beginning balance, base values) with its payroll and suppliers; history in DO `roundResults`, sent as `round_closed` (student: own team only) and in `welcome.roundResults`. The worker bundles the frontend model through `wrangler.jsonc` `"alias": { "@": "../src" }` and imports `services/round-close.service.js` lazily (node --test can't resolve `@/`). Frontend model files must stay worker-safe: no React, DOM or bare `import.meta.env` (use `?.`).

Player access to the room's project: players don't own it, so `/api/feasibility/:gameId` (owner-only) 404s for them. They read through the room instead: `GET /api/games/rooms/:code/model` and `/rows`, header `X-Game-Session: <join token>` (`services/game-room-model.service.js`: token must verify for that room; only the room's own project). Client: `GameLobby` wraps the player's `ProjectDashboard` in `GameRoomAccessProvider` (`src/sims/project-feasibility/game/GameRoomAccessContext.js`); `useFeasibilityModel` / `useTableRows` switch route when it is set, and `useTableRowsSync` / `useOverridesSync` stop writing (edits stay in the session). Teacher and calculator keep the owner routes.

## Identity and storage

- Session cookie is the auth source of truth: httpOnly, random opaque `session` token stored as a SHA-256 hash in D1, 7 days. The browser restores the current user from `GET /api/auth/session`; local storage must not keep the UI “logged in” after the cookie expires or is revoked.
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
