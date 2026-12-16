# Patterns

Project Feasibility V1: one user uploads year-0 InputNovus workbooks, grouped as a **program** (thin folder). Each Excel is one **actual operating business** → one `games` row + one `game_teams` row. Not a shop catalog, not a classroom lobby.

## Worker layers

```
routes → logger + session → controllers → usecases → services → models → env.DB / env.R2
```

Copy `worker/src/routes/programs.route.js` and `auth`. Pages and React components do **not** import axios. Feasibility HTTP lives in `src/sims/project-feasibility/api/`. Hooks call those functions.

Game room testing: a player is the game session token from `POST /api/games/rooms/:code/join` (new random id per join, kept in the tab's `sessionStorage`), not the account. One login can fill a lobby: `pnpm --dir worker bots --code <room> --bots N` (`worker/scripts/lobby-bots.mjs`; localhost or the develop worker only; `--register` creates the bot login; `--shuffle` picks random teams when the teacher allows changes). By hand, each new tab (not a duplicated one) joins as another player.

Team payroll in a game: each team edits its own copy of the project's employees. It lives in the GameRoom Durable Object (`teamEmployees: { [teamId]: Employee[] }`, seeded once from D1 via `listProjectEmployees`), never in D1, so the uploaded project stays untouched. WS messages: `employees_get` (student: own team; teacher: `payload.teamId`), `employee_create` / `employee_update` / `employee_delete` (students only, own team), answered with `team_employees` to that team and the teacher. Validation is `services/team-employees.service.js` (`sanitizeEmployee`; rates are decimals). The student dashboard recomputes with that payroll (`ProjectDashboard` `liveEmployees` → `applyTeamDecisions`), and the table's "Integrated salary" uses the same `integratedSalary` helper. Project positions (`fromProject: true`, set by `seedTeamEmployees`; rooms seeded before the flag count every row as one) can't be removed: `employee_delete` brings them down to `MIN_PER_POSITION` (1) and every position needs ≥1 person (an uploaded 0-row may stay 0 until raised). Positions the team added (`fromProject: false`) can be deleted. `EmployeesEditor` mirrors this ("Reduce to 1" dialog).

Team suppliers in a game: same pattern as payroll. DO keys `supplierSetup` (the project's BOM rows + `suppliers` catalog, read once) and `teamSuppliers: { [teamId]: { [requiredMaterialId]: { supplierId, unitCost, qualityYield } } }`. Every team starts on the virtual project supplier (`PROJECT_SUPPLIER_ID = 0`: Excel cost, yield 1, at the plant), so a game starts exactly on the calculator's numbers; catalog suppliers are switches from there and 0 can be chosen back (`services/team-suppliers.service.js`, price rule `supplier-assignment.logic.js`). Don't seed random suppliers: material is most of the price, so a few % off the Excel cost turns a profitable project into a loss before anyone decides. Each supplier has `quality_yield` (migration 0021); the model pays the cost per GOOD unit = price / yield (`goodUnitCost`, sent as `parts[].goodUnitCost`, used by `partCostsFor` and the dashboard). `SupplierMapDialog` compares price, yield and cost per good unit; lead time / freight / currency are deliberately not modeled. WS: `suppliers_get` (teacher: `payload.teamId`), `supplier_change` (students, running game) → `team_suppliers` to that team and the teacher. CBM BOM parts carry `requiredMaterialId` for this. The per-player D1 version (`/api/feasibility/:gameId/suppliers`, `player_part_supplier`) is not used by game rooms.

Team decisions → numbers: `src/sims/project-feasibility/game/teamDecisions.js` `applyTeamDecisions(cbm, { premises, employees, partCosts, lines }, rate)` is the ONLY place a team's choices enter the model. The dashboard uses it (instant recalculation; room amounts are MXN, `cbm.currencyRate` converts) and so does the worker's round close. Don't recompute team results any other way.

Rounds: one round = one project year (round 1 = year zero). When a round ends (`endRound` → `closeRoundYear`) each team's `productionState.teams[id].balance` += that year's net cash flow (`yearNetCashFlow` = Cash Flows tab ending − beginning balance, base values) with its payroll and suppliers; history in DO `roundResults`, sent as `round_closed` (student: own team only) and in `welcome.roundResults`. The worker bundles the frontend model through `wrangler.jsonc` `"alias": { "@": "../src" }` and imports `services/round-close.service.js` lazily (node --test can't resolve `@/`). Frontend model files must stay worker-safe: no React, DOM or bare `import.meta.env` (use `?.`).

Round controls: pure state changes in `worker/src/services/round-control.service.js` (`pauseRound`, `resumeRound`, `scheduleGameEnd`, `setTeamReady`, `nextAlarmAt`); the controller persists `gameState`, sets the single DO alarm to the round end or the scheduled game end (whichever is first) and broadcasts `round_state` (same shape as `round_started`, built by `roundStateMessage`). Status `"paused"` keeps `pausedRemainingMs` and freezes team decisions (`assertDecisionsOpen`). The student UI mirrors it: `StudentWorkspaceTabs paused` shows the sticky `PausedBanner` (the sidebar is not visible on phones) and makes every decision control read-only - `EmployeesEditor readOnly`, `BomSuppliersList readOnly` (both close open dialogs), `ProjectDashboard decisionsLocked` → `ProductionLinesPanel locked`. A new decision screen must take the same flag. WS: `pause_round`, `resume_round`, `end_round`, `schedule_game_end` (`minutes`: N, 0 = now, null = cancel) - teacher only; `team_ready` (`ready` bool) - students, reset every round. UI: the game route (`game/:code`) has no Programs sidebar; `GameSidebar` (`src/components/sims/program/game/`) holds the clock and these controls. Game UI text is English only.

Student game screen: the default tab is **Overview** (`GameOverview`), fed by `useTeamOverview` (`src/hooks/sims/project/`): room model in MXN → `applyTeamDecisions` → `overviewMetrics` (`game/overviewMetrics.js`: yearly net flow like the round close, IRR / NPV / MARR exactly like the Cash Flows tab, risk premium default 0.1). It also reports the impact of each decision (snackbar on any tab). The full `ProjectDashboard` is the secondary "Production & statements" tab. Don't add statement tables to the Overview.

Real-time notices (students): `useGameNotifications` (`src/hooks/sims/project/`) watches the room (premises, risk premium, `roundResults`, scheduled game end) and queues notices shown one at a time by `GameNotificationDialog` (modal, closes after `NOTIFICATION_SECONDS` = 10). What is worth a notice is decided in `game/gameNotifications.js` only: teacher premise edits are merged over 1.5 s and shown only if they touch a year that is still open AND move this team's current-year net flow or NPV (with the effect); risk premium (MARR / NPV); a closed year (flow, balance); game end scheduled / cancelled (a paused end is still scheduled). The team's own decisions stay in the small impact snackbar (`useTeamOverview` ignores premise-driven changes). Pause/resume is the `PausedBanner`, not a notice. Add a new notice there, with its test.

Money colors in the game: `moneyColor(amount)` (`game/formatMXN.js`) → green `success.main` when money is made, red `error.main` when lost, neutral at 0. Use it for every round result (closed-year notice, sidebar result, Round results table) instead of one fixed color.

Payroll "Reduce staff" (`EmployeesEditor` `ReduceStaffDialog`, person-minus icon): removes N people (default 1) via `employee_update { cantidad }`; project positions stop at 1 (button disabled at 1); a team-added position going to 0 is removed (`employee_delete`). Direct labor (DL/MOD) also stops at the open lines' minimum (`minimumDirectStaff` prop = `productionState` team `minimumStaff`).

Production lines (game): rules in `src/sims/project-feasibility/game/productionLines.js` only (shared by the dashboard, `applyTeamDecisions` and the worker; worker-safe, no `@/` imports). No machines: a team starts with the project's lines open (Capacidad `productionLines` year zero, its schedule and seconds per unit) plus one more to open (at least 3 slots). Line crew = the project's direct-labor positions ÷ project lines (F1: 11 operators + 1 supervisor). Opening a line (`buy_production_line { lineId }`) costs one month of that crew's integrated salary + `LINE_OPENING_EXTRA_COST` (400,000) from the balance and hires the crew into `teamEmployees` (same transaction; sends `production_updated` + `team_employees`). Students edit only the schedule (`LINE_SCHEDULE_FIELDS`). In the model (`applyTeamProduction`): capacity = the project's per-year plan scaled by the team's lines vs the project's year-zero lines; quality = project yield × (1 − 0.5 × staff shortfall) − 1.5 points per shift hour over 8 (or the project's shift if longer); units sold = min(demand, capacity × quality), written to `demand.yearlyTotals` (if the project's own plan is short, the demand is scaled by the team's gap to that plan). The worker rejects payroll cuts that leave direct staff under `MIN_STAFF_SHARE` (50%) of what the open lines need. With the project's lines, schedule and payroll the numbers equal the calculator - keep it that way (test in `teamDecisions.test.js`). DO `productionState` has `version: 2` and `crew`; older rooms are re-seeded keeping balances.

Game over: `game_over` carries every team's `roundResults` (students too). Ranking is `src/sims/project-feasibility/game/standings.js` `computeStandings`: highest final balance wins, ties → higher IRR (shared `computeIRR` over the team's closed-year net flows). `GameOverResults` shows confetti (`react-confetti`), the podium and a recharts balance-by-year line chart.

Room premises: same pattern as payroll. DO key `roomPremises: { projectGameId, data: { years, premises } }`, seeded once from D1 (`getGamePremises`) by `loadRoomPremises` (`worker/src/services/room-premises.service.js`; re-seeded if the room points at another project). `update_premise` (teacher; lobby or running, not after game over) changes only this copy (`applyRoomPremiseChange` → broadcast `premise_updated`); it never writes D1, so the uploaded project, the calculator and other rooms keep the Excel values. `welcome.premises` and the round close (`closeTeamYears(..., { premises })` → `applyTeamDecisions`) read the room copy. Rates are fractions 0–1 (everything except `startingMoney` and `fxClose`); `PremisesEditor` shows and takes them as percentages (type 12 → 0.12) through `premiseValues.js` (`parsePremiseText`, `premiseText`), keeping raw text per cell so decimals can be typed. Don't add a game path that writes project premises in D1.

Risk premium (MARR = market rate + inflation + risk premium) is a room setting, not a premise: DO key `riskPremium` (fraction, default `DEFAULT_RISK_PREMIUM` 0.1 in `src/utils/constants/game.js`, `worker/src/services/risk-premium.service.js`). Teacher sends `set_risk_premium { value }` (0–1; lobby or game, not after game over) → broadcast `risk_premium`; `welcome.riskPremium` on connect. Client: `useGameSocket().riskPremium` → `PremisesEditor` field (teacher "Game settings"), `useTeamOverview` / `overviewMetrics(cbm, riskPremium)`, and `ProjectDashboard riskPremium` → Cash Flows `ProjectEvaluationSummary gameRiskPremium` (field locked). Outside games the manual field stays. It moves MARR/NPV only, so it is not a team-decision impact.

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
- A project's years are `cbm.timeline.years` (`projectYears(cbm)` in `src/sims/project-feasibility/timeline.js`). Every per-year series (`premises.*`, `capacity.line.*`, `acquisitionByYear`) is indexed from that year zero: `series[i]` ↔ `timeline.years[i]`. Map index→year with `yearMapFromSeries(series, years, timelineStart(cbm))`.
- **Do not** use `HORIZON_YEARS` / `HORIZON_START_YEAR` (legacy 2025 default) to label or index project data, and never `2025 + index` in the worker (assets carry `yearly: [{year, cost}]` from `cbm-to-game.mapper.js`).
- Sheet readers take a `report` (`parse/yearReport.js`): a year header that skips a year or lacks a horizon year → **error** (blocks upload); a blank cell under an existing year column → **warning**. Invalid files stay staged so the user can change year zero and re-parse (`StagingContext.setYearZero`).
- A row is a year header only if it has ≥2 year-like cells strictly increasing (`detectYearHeader`).

## Upload coherence checks

- `validation/coherenceChecks.js` `checkProjectCoherence(project)` runs in `parseNovusProject` after `validateProjectClass`. Impossible data → `severity: 'error'` (blocks upload); incoherent strategy / likely mistake → `'warning'`. Issues are `{ id, severity, title, message }` and also land in `validation.coherence`.
- New check = one function + one case in `coherenceChecks.test.js` (clone the parsed official template, break one thing, assert the id). The official template must stay at 0 issues.
- Don't check fields no calculation reads (e.g. Premisas "Tipo de cambio") - noise.

## Workbook languages and dynamic reads

- Sheet names: `SHEET_ALIASES` (`src/utils/constants/projectFeasibility.js`) maps each canonical sheet to its Spanish and English names (`Premisas`/`Premises`, `Capacidad`/`Capacity`, `Inversion`/`Investment`, `Servicios`/`Services`, `Empleados_2`/`Employees_2`). Add a language = add an alias here.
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

## Constants

Every rule, limit, timing, URL and storage key lives in a constants folder, one file per domain. Don't declare a new one inside a component, hook or service, and never copy a value between front and worker - import it.

- `src/utils/constants/` (frontend; the worker imports the shared ones with `../../../src/utils/constants/...`):
  - `projectFeasibility.js` - horizon/projection years, sheet names and aliases, template URLs, coherence / KPI thresholds, category patterns, `SAVE_DEBOUNCE_MS`. Helpers that use them stay in the module (`src/sims/project-feasibility/timeline.js`: `projectYears`, `horizonYears`, `clampProjectionYears`).
  - `game.js` - game rules shared with the worker (risk premium default, notices, amount premises, payroll minimum, production line rules, plant location, game end limit).
  - `realtime.js` - WebSocket close codes, heartbeat, reconnect backoff (client + GameRoom DO).
  - `auth.js` - `SESSION_INVALID` (client + worker).
  - `uploads.js` - file size / extension limits.
  - `network.js` - **frontend only** (reads `import.meta.env`): `API_BASE_URL` (MxRep), `WORKER_API_URL`, caches, localStorage keys. Never import it from the worker or from worker-bundled model files; the other files must stay worker-safe (no React, DOM, `import.meta`).
- `worker/src/utils/constants/`: `auth.js` (session TTLs, cookie, game session header, password/reset, sign-up defaults), `database.js` (D1 batch size, class name), `game-room.js` (`STORAGE_KEYS` - every DO storage key, use `storage.get(STORAGE_KEYS.x)`, never a string literal; `PRODUCTION_STATE_VERSION`, room code, stale room age, payroll limits, project supplier), `external.js` (third-party URLs).
- Stay next to their code (not "constants"): table row definitions, Excel label maps of the parser (`parse/sheets.js`), field specs of a form, MUI style objects, UI copy. `src/config/` keeps data/config objects (navigation, forecasts options, business defaults).

## Client folders

- Sim HTTP: `src/sims/project-feasibility/api/` (auth, programs). Other leftover sim HTTP still in `src/api/sims/<feature>/`.
- Sim hooks: `src/hooks/sims/project/`
- Worker feature: `worker/src/{routes,controllers,usecases,services,models,mappers}/`
- Redux in this sim: edit slices only (`src/store/costTable.store.js`), not the project document.
- Table/row formula help: `InfoTooltip` (`src/components/global/InfoTooltip.jsx`) next to `TableContainer` titles (`titleTooltip`) and row labels (`row.tooltip`). Same icon on `CollapsibleSection` via `tooltip`.
