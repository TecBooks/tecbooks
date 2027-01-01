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

Team decisions → numbers: `src/sims/project-feasibility/domain/game/TeamScenario.js` `new TeamScenario(cbm, decisions, { rate })` is the ONLY place a team's choices enter the model (`cbm()`, `cashBalance()`, `yearNetCashFlow(i)`, `startingBalance()`, `overview(riskPremium)`). The dashboard, `useTeamOverview` and the worker's round close (`worker/src/game/RoundCloser.js`) all use it; `game/teamDecisions.js` `applyTeamDecisions` / `yearNetCashFlow` and `game/overviewMetrics.js` are thin wrappers kept for old callers. Decisions by family (`domain/game/GameRules.js`, `GameRules.forCbm`):
- Novus kind (Manufacturing, Transformative): `{ premises, employees, partCosts, lines }` (room amounts MXN, `rate` = `cbm.currencyRate`). Transformative: `productionLines: false` (its production comes from the Standard Demand / Capacity sheets) and `partCosts` are also written to the Standard Bill of Materials unit cost cells (part i = BOM row i, `novusFields.bomOf`).
- Standard kind (Human Capital, Real Estate incl. Sale / Hospitality, Agribusiness): `{ roomEdits, teamEdits }` = `standardEdits` keys (workbook units). The teacher edits only the PREMISES sheet (its `risk_premium` row is the room's risk premium; the room `riskPremium` key is ignored), teams edit every other input sheet, nobody edits General (`GameRules.canEditSheet`). Metrics = the family model's own `evaluation`; cash balance = Cash flow statement `cf_beginning_cash` / `cf_ending_cash`.
- ENERGY is not playable (`GameRules.forFamily` throws).
Don't recompute team results any other way. Tests: `domain/game/teamScenario.test.js` (no decisions = calculator, every family).

Game room classes (`worker/src/game/`): `GameRoom` (DO) only wires `fetch` → `GameSession.connect`, `alarm` → `endRound`, `webSocketMessage` → `commands/CommandRouter.js` `gameRoomRouter.dispatch`. Each WS message is one `GameCommand` subclass (`TeacherCommand` = FORBIDEN for non-teachers, `TeamCommand` = UNAUTHORIZED without join) in `commands/teacherCommands.js` / `teamCommands.js`; its `execute` calls one `GameSession` method. State lives in small classes over the same `STORAGE_KEYS` (open rooms keep working): `RoomStore` (storage + transaction), `RoundClock` (`round-control.service.js`), `TeamRoster` (`team-assignment.service.js`), `ProductionBook`, `TeamPayrolls`, `TeamSuppliers`, `StandardEditsBook`, `RoundResults`, `Broadcaster`, `ProjectSource` (the room's CBM + rules). The room project's CBM is built from D1 ONCE per room and kept in DO storage (`STORAGE_KEYS.roomProject = { projectGameId, cbm }`; memory → storage → D1): round closes never re-read D1, and players' `GET /api/games/rooms/:code/model` is answered by the room's DO (`GameRoom.fetch` internal `GET /model` → `GameSession.projectModel`, JSON text passed through), so N players = 1 model build. A room plays the project as it was when it first loaded it. Every team shares that object: TeamScenario must never mutate it (no clone per team; the game tests compare the CBM before/after a full game). Workers Free allows 10 ms of CPU per call: keep per-request work in the room this small. A new message = a new command class + a `GameSession` method + a test in `gameSession.test.js` (vitest, `testing/testRoom.js` fake room) and the type in `commands/commandRouter.test.js`. A session method that needs a family capability starts with `#require(rule)` (e.g. "This game has no payroll decisions").

Standard input edits in a game: DO key `standardEdits` (`StandardEditsBook`: `{ room: {key: value}, teams: { [teamId]: {key: value} } }`). WS: `standard_edit { key, value|null }` (teacher → room scope, lobby or running; student → own team, running and not paused), `standard_edits_reset`, `standard_edits_get { teamId? }` → `standard_edits` (`{ scope: 'room', edits }` to all, `{ scope: 'team', teamId, edits }` to the team + teacher, reply without scope `{ room, teamId, team }`). `welcome` carries `rules` and `standardEdits { room, team }` (`premises` is null in Standard rooms). Client: `useGameSocket` `rules`, `standardRoomEdits`, `standardTeamEdits`; `StandardDashboard game={{ baseEdits, edits, setEdit, resetEdits, canEdit(sheet) }}` (calculator mode = no `game`, saved per project with `useStandardEdits`); teacher settings `StandardGameSettings` (Premises tab, PREMISES only). Payroll / Suppliers tabs show only when `rules.payroll` / `rules.suppliers`.

Rounds: one round = one project year (round 1 = year zero). When a round ends (`GameSession.endRound` → `RoundCloser.closeYear`) each team's `productionState.teams[id].balance` += that year's net cash flow (`TeamScenario.yearNetCashFlow` = ending − beginning cash of that year) with its decisions; a team starts with `TeamScenario.startingBalance()`. History in DO `roundResults`, sent as `round_closed` (student: own team only) and in `welcome.roundResults`. The worker bundles the frontend model through `wrangler.jsonc` `"alias": { "@": "../src" }`; game tests run in vitest (`worker/src/game/**/*.test.js` in `vite.config.js`), the other worker tests in `node --test`. Frontend model files must stay worker-safe: no React, DOM or bare `import.meta.env` (use `?.`).

Round controls: pure state changes in `worker/src/services/round-control.service.js` (`pauseRound`, `resumeRound`, `scheduleGameEnd`, `setTeamReady`, `nextAlarmAt`, wrapped by `worker/src/game/RoundClock.js`); `GameSession` persists `gameState`, sets the single DO alarm to the round end or the scheduled game end (whichever is first) and broadcasts `round_state` (same shape as `round_started`, built by `roundStateMessage`). Status `"paused"` keeps `pausedRemainingMs` and freezes team decisions (`assertDecisionsOpen`). The student UI mirrors it: `StudentWorkspaceTabs paused` shows the sticky `PausedBanner` (the sidebar is not visible on phones) and makes every decision control read-only - `EmployeesEditor readOnly`, `BomSuppliersList readOnly` (both close open dialogs), `ProjectDashboard decisionsLocked` → `ProductionLinesPanel locked`. A new decision screen must take the same flag. WS: `pause_round`, `resume_round`, `end_round`, `schedule_game_end` (`minutes`: N, 0 = now, null = cancel) - teacher only; `team_ready` (`ready` bool) - students, reset every round. UI: the game route (`game/:code`) has no Programs sidebar; `GameSidebar` (`src/components/sims/program/game/`) holds the clock and these controls. Game UI text is English only.

Student game screen: the default tab is **Overview** (`GameOverview`), fed by `useTeamOverview` (`src/hooks/sims/project/`): room model in MXN → `TeamScenario(...).overview(riskPremium)` (yearly net flow like the round close; Novus: IRR / NPV / MARR exactly like the Cash Flows tab, risk premium default 0.1; Standard: the family model's evaluation). It also reports the impact of each decision (snackbar on any tab). The full `ProjectDashboard` is the secondary "Production & statements" tab. Don't add statement tables to the Overview.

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

## Feasibility domain (calculations as classes)

The CBM stays plain JSON (D1 round-trip, TanStack, Redux, the worker). Every calculation is a class over it, in `src/sims/project-feasibility/domain/`:

| Piece | File | Role |
|---|---|---|
| `YearSeries` | `YearSeries.js` | One value per year. `fromIndexed(series, years, start, fallback)` (CBM arrays) ↔ `toMap()` (`{ [year]: value }` the statements use). |
| `Project` | `Project.js` | Typed read-only view: `Project.fromCbm(json)` / `toCbm()`. `premises` (`Premises`), `positions` (`Position`), `machinery()` (Investment category first, else Capacity machines - the ONLY machinery rule), `assetClassOf(label)` (the ONLY asset-category match list), `operatingInputs(years)`. |
| Components | `components/` | `Payroll`, `DepreciationSchedule`, `Amortization` (`fixedRate` RF-56 loan, `yearlyRates` Outflows table), `Evaluation` (`irrTemplate` / `npvTemplate` - the teacher's method, never replaced). |
| Models | `models/` | `FeasibilityModel` = abstract base only (project, years, `memo`, registry, `statements()` contract). `ManufacturingModel` = Novus statements in the legacy shapes + hooks `production()` / `civilWorksRate` / `indirectMaterials(premises, netSales)`. `TransformativeModel` **extends `ManufacturingModel`**: same Novus tabs, hooks read from the Standard tables (Demand price/volume, BOM ÷ yield, Industry civil works rate, overhead absorbed when Industry › Manufacturing overhead has amounts), plus its own `routing()` / `overhead()` / `operationsStatements()` for the "Production Operations" tab. Standard money inside a Novus model is × `general.currencyRate` (the Novus fields already are). `StandardFamilyModel` = base of the Standard-only families (`EducationModel` = Human Capital, `RealEstateModel`, `AgribusinessModel`): they read `standardModelOf(cbm)`, never the Novus fields, and `statements()` returns `Statement`s whose row keys are the template's Operaciones keys. Register a family with `FeasibilityModel.register(BusinessFamily.X, Class)` and import it in `domain/model.js`. |
| Standard components | `components/standard/` | `StandardInputs` (calendar: `operatingFactor` time proration, `revenueFactor` seasonality proration, salary / inflation index, `carriedForward`; lookups by key), `StandardPayroll` (total monthly cost from every benefit % column, by Classification), `StandardExpenses` (annual by Unit), `StandardDepreciation` (rate of the purchase year, capped at cost, `startYearOf` / `keep`), `StandardLoan` (monthly schedule, grace, equal principal), `processRouting.js` (Capacity processes → cycle / effective / labor seconds per year, `bottleneckSeconds`, `PLANT_CALENDAR` + `calendarRow`: calendar rows found by pattern because templates name them `operating_*` or `working_*`). Reuse them for a new family. |
| Statement | `statements/Statement.js` | Ordered rows `{ key, label, series: YearSeries }`; `row(key)` throws on an unknown key. |
| Statements | `statements/cashFlowRows.js` | Flujo rows + base value per row (pure). |
| Readers | `readers/` | `WorkbookReader` (`id`, `canRead(workbook)`, `read(input, options)`), `NovusReader`, `StandardReader`, `ReaderRegistry` (`readers.parse`, `parseProjectFile` = upload entry). New format = one reader registered there. |
| Standard 1.0 | `readers/standard/` | `standardTables.js` = generic: every `TABLE` block of every sheet, every row (key, sheet row, cells by header id, `byYear`). `standardSections.js` = meaning: tables → the `datos_poo.mmd` sections, matched by table title + row Category (never a fixed key/table list); `PREMISE_KEYS` names the premises the model uses; `manufacturingParams(industry)` = Industry view for Manufacturing. `standardModel.js` rebuilds the sections from a CBM. |

- Standard CBM: `{ metadata: { source: 'standard-excel', family }, timeline, standard: { sheets }, ...Novus fields }`. `standard.sheets` = every table (lossless; Instructions/Dictionary dropped) - read sections with `standardModelOf(cbm)`, never store them. The Novus fields (`premises`, `demand`, `capacity`, `bom`, `assets`, `employees`, `services`) are filled by `standard/novusFields.js`, because the models and the worker DB mappers read those.
- Users add rows AND whole tables to any Standard sheet: a new reader rule must read every matching table and keep what it does not understand in the generic `series` / `parameters` / `lists` maps.
- Upload: `StandardReader` is in the registry. `CALCULATED_FAMILIES` (Manufacturing and Transformative, Novus tabs: `finishProject` checks + the model's `warnings`) and `MODELLED_FAMILIES` (Human Capital, Real Estate, Agribusiness, Standard dashboard) pass; for the modelled ones the reader runs the family model at upload (an exception = error, its warnings shown) and skips the Novus-mapping warnings. Energy is blocked: no model yet.
- Transformative tabs: `ProjectDashboard` shows `TRANSFORMATIVE_TABS` = the Novus TABS + "Production Operations" (`standard/TransformativeOperations.jsx`: capacity / effective time / overhead / unit cost Statements through `StatementItem`). A Statement row's `unit` meta sets its format in `statementTable` (`%` → percent, `pesos…` → money, other units → number) and `isSubtotal` meta its emphasis. Tests: `models/transformativeModel.test.js` (no workbook oracle: template notes + Operaciones formulas by hand).
- Standard dashboard (`src/sims/project-feasibility/standard/`), laid out like the official (Novus) template's: `standardLayout.js` holds the tabs. The six official tabs (Inflows, Outflows, Income Statement, Cash Flows, Balance Sheet, Ratios) come first, then one tab per business for what only that family calculates (`OPERATIONS_TABS`: Academic Operations / Real Estate Operations / Biological Assets), then Premises. `standardTabsFor(cbm)` gives the tab list (null = Novus tabs); `resolveLayout(family, { statements, sheets })` turns every section item into what to draw. `ProjectDashboard` renders `StandardDashboard` when it is not null.
  - A statement is split into small tables by row-key patterns (`GROUPS`: a row joins the group its key matches, else stays with the row before it; `endsAt` closes a group), never by a row list.
  - Inputs are edited inside the tab that uses them, claimed by sheet name: Demand / Capacity / Bill of Materials → Inflows; Employees / Expenses / Investment / Financing → Outflows; PREMISES › Project evaluation → Cash Flows (MARR); Industry → the business's tab; General / PREMISES → Premises.
  - Nothing is dropped: `rest` items take the rows the other items left, a statement no tab names gets its own section in the business's tab, and an input table no tab claims goes to Premises › Other Inputs. Test: `standardDashboard.test.js` checks every statement row and every input table is shown.
  - A new business = its `OPERATIONS_TABS` entry + `COMPUTED_STATEMENTS` + the model; a new operation of an existing one = a section (or a `GROUPS` entry) in its tab.
- Families without template ratios (Human Capital, Agribusiness) get `domain/statements/financialRatios.js`: the Real Estate formulas and `rt_*` keys over their own balance sheet and income statement (the test checks it reproduces Real Estate's own ratios).
- Standard input edits: `standardEdits.js` (`inputTables`, `applyEdits`, `cbmWithEdits`; result sheets Operaciones/Operations excluded) + hook `hooks/sims/project/useStandardEdits.js` (debounced save to `row_table`, tableKey `standardInputs`, via `PUT /api/feasibility/:gameId/rows/:tableKey`). Statements are recalculated in the browser from the edited CBM; nothing else is stored. The break-even "Desired profit" field edits the Industry cell `breakeven_target_profit`.
- Reusable UI: `EditableTable` works without a Redux slice (`onEditCell`, `showTotal`, per-row `editable` / `formatValue` / `emphasis` / `tooltip`); `components/global/StatCard.jsx`; `costTable/NetFlowChart.jsx` = presentational chart (`NetFlowGraph` = Novus data + it); `RatiosChart` takes `series` (default: the Novus ratios); `BreakEvenChart` takes `currency` and `title`.
- Recharts `tickFormatter` / `formatter` call `(value, index)`: never pass `formatCurrency` directly (the index becomes the currency → "—"). Wrap it.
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
- Worker-bundled `src/` files (everything reachable from `worker/src`, e.g. `domain/game/TeamScenario.js` → models → `readers/standard/*`) must not import `xlsx`: the worker has no such dependency and `wrangler deploy` fails ("Could not resolve \"xlsx\""). Workbook parsing stays in the readers (`StandardReader.js`, `parse/`); run `npx wrangler deploy --dry-run --env develop` in `worker/` after touching those files.
- Stay next to their code (not "constants"): table row definitions, Excel label maps of the parser (`parse/sheets.js`), field specs of a form, MUI style objects, UI copy. `src/config/` keeps data/config objects (navigation, forecasts options, business defaults).

## Client folders

- Sim HTTP: `src/sims/project-feasibility/api/` (auth, programs). Other leftover sim HTTP still in `src/api/sims/<feature>/`.
- Sim hooks: `src/hooks/sims/project/`
- Worker feature: `worker/src/{routes,controllers,usecases,services,models,mappers}/`
- Redux in this sim: edit slices only (`src/store/costTable.store.js`), not the project document.
- Table/row formula help: `InfoTooltip` (`src/components/global/InfoTooltip.jsx`) next to `TableContainer` titles (`titleTooltip`) and row labels (`row.tooltip`). Same icon on `CollapsibleSection` via `tooltip`.

## Model documentation (math + causal)

- One folder per family in `docs/modelos/<family>/`, four formats: `.tex` (LaTeX + TikZ graph), `.md` (Mermaid + `$$` math), `.html` (interactive causal graph, KaTeX), `.pdf` (the HTML printed by headless Chrome). Index: `docs/modelos/README.md`.
- All families are generated: edit `docs/modelos/<family>/modelo.data.mjs` (steps in code order, equations, graph nodes/edges, worked example) and run `node docs/modelos/_generador/build.mjs [family] [--pdf]`. Never edit the generated `.tex/.md/.html/.pdf` by hand. The build fails on a graph cycle or a node pointing to a missing step. `--pdf` needs Chrome/Edge (or `CHROME=<path>`) and internet for the KaTeX/Mermaid CDN.
- A formula change in a model updates its document in the same change. Worked-example numbers come from `src/test-fixtures/`.
