# Technical debt

## Fat CBM GET for every financial tab

**What shipped:** `GET /api/feasibility/:gameId` rebuilds a full Excel-shaped CBM from Novus rows (`premises*`, `expenses`, employees, assets, BOM, capacity, demand). The client caches it with TanStack (`['feasibility-model', gameId]`) and attaches it as `project.cbm`. Income, Outflows, Cost Table, Profit, Break-even, and Flujo still run the old client `compute*` / `buildCostOfSales` / `useOutflows` / `useIncome` on that blob.

**Why it exists:** Upload no longer returns `cbm_json` on `GET /api/programs`. Teammate tabs assumed `project.cbm` was still on the catalog payload. The fat GET was a compat layer so those tabs would stop crashing without rewriting every calculator this week.

**Source of truth is already correct:** D1 Novus tables + `project.gameId`. The debt is the **contract** — one model for every screen, extra payload, client math still coupled to Excel-shaped JSON.

**Replace with:** one GET per tab, keyed by `gameId`, returning only that table’s rows. Examples:

| Tab | Intended query key | Intended payload |
|---|---|---|
| Outflows | `['expenses', gameId]` | years, admin series, investment lines, services, amortization, financials |
| Income | `['income', gameId]` | costs per unit, unit price, sales, utility price |
| Cost / Ratios | `['cost-table', gameId]` | cost-of-sales / profit / break-even inputs |
| Flujo | `['cash-flow', gameId]` | inflows and outflows by year |

Math may live on the worker or in a hook that only sees that slice. Do not add new features that require a fuller CBM. Do not put `cbm` back on `GET /api/programs`.

**When this debt is gone:** `GET /api/feasibility/:gameId`, `useFeasibilityModel`, and `project.cbm` on the dashboard go away.

## Projects saved before dynamic years

Projects uploaded before the year-zero picker were parsed with year zero fixed at 2025, even when the workbook started in another year (sheets shifted by a year, last year dropped). Their `game_team_assets.unit_price` is the **sum** of every year (value × 10); `game-to-cbm.mapper.js` `acquisitionSeries` now ignores it whenever the asset has yearly rows, but the column itself is still wrong for old rows. Fix by re-uploading the workbook; do not build features that read `unit_price` as a price.

## R2 workbooks of old deletions

`DELETE /api/programs/:programId/projects/:projectId` (`program.service.js` `deleteProject`) now removes the project's workbook from R2 along with its D1 game graph. Workbooks of anything deleted before that endpoint existed are still orphaned in R2 (`tecbooks-testing`, shared by production and develop) - no cleanup job yet.

`game_project.project_id` references `feasibility_projects(id)` (migration 0017). Deleting a project (or its whole program) first deletes its `game_project` rows (`programs.model.js`, same D1 batch): the game room survives **without a project** - nothing yet tells the room's teacher, and a room left with no project cannot start.

## Game: known limits of the multi-family game (worker/src/game, domain/game)

- **Transformative suppliers ↔ BOM rows by position**: `TeamScenario` writes supplier costs to the Standard Bill of Materials rows in order (part i of `cbm.bom.parts` = BOM row i, as `novusFields.bomOf` maps them). If the reader ever skips or reorders BOM rows, the costs land on the wrong rows. The supplier's cost per good unit goes into `unit cost`, and the BOM row's own yield still divides it (scrap counted twice for that row).
- **Standard rooms: no teacher notices for PREMISES edits**: `useGameNotifications` diffs only Novus premises; a teacher edit of the Standard PREMISES sheet just recalculates the team's numbers (no modal). Add it in `game/gameNotifications.js` with its test.
- **Standard edits by cell position**: same as the dashboard edits (`standardEdits` keys = sheet / table / row / column positions of the uploaded workbook); a room keeps working because its project is fixed, but keys are not portable to another upload.
- **Round close CPU vs Workers Free (10 ms per call)**: the close runs each team's model in one alarm call (measured in Node: 1 ms per team Manufacturing, 3-8 ms per team Standard / Transformative). A Standard room with more than ~2 teams can exceed the Free limit; the Paid plan (30 s) has no issue. If the app must stay on Free, close the teams in several alarm calls (one batch per call) instead of one.
- **Room project cache = project at first load**: `STORAGE_KEYS.roomProject` is never refreshed; a project edited or re-uploaded while its room is open isn't seen by that room (by design: every team plays the same numbers).
- **Rooms of a non-playable family (ENERGY)**: `GameRules.forFamily` throws when the room loads its project; nothing blocks creating that room yet (`POST /api/games/create` does not check the family).

## Calculation quirks kept on purpose by the OOP refactor

The refactor (`src/sims/project-feasibility/domain/`) moved the math without changing a single number (`model/cbmPipeline.snapshot.test.js`). These were kept as they are because fixing them changes results - each is a business decision, then its own commit with the snapshot diff:

- **Payroll inflation** (`Payroll.byYear` → `getInflation`): `(1 + inflation[t])^t`, while price and material compound `(1+i1)…(1+it)`. Equal only with flat inflation (`it.fails` in `cbmGolden.test.js`).
- **Two loans**: `Amortization.fixedRate` (RF-56: financing amount, year-zero rate - Income Statement, Cash Flow, Balance) vs `Amortization.yearlyRates` (initial investment total, each year's rate - Outflows "Amortization / Interests" via `useOutflows`).
- **Two services series**: `FeasibilityModel.servicesExpense()` (annual ×12, compounded - Income Statement, loan) vs `monthlyServicesExpense()` (monthly, power inflation - Outflows production costs, Working Capital). Same debt as the `computeAdminExpenses` bullet below.
- **Two labor classifiers**: `derivedBase.employees[].category` (Cost Table) vs `sumAnnualSalariesByTitle` (Inflows unit costs) - see the leftover bullet below.
- **Placeholders**: current actives `stocks` = 2,000,000 × currencyRate at year zero; `computeSales` / `salesAtMaterialCost` = CO × material COST (only the unused `computeFlow` reads it).

## Standard 1.0 files calculated with the Novus meaning

`domain/readers/standard/novusFields.js` fills the Novus CBM fields from a Standard file so the current models (and the worker DB mappers) work unchanged: F1 Standard gives exactly the F1 Novus (case1) statements. What the Standard says beyond Novus is not used yet (warnings at upload say which rows):

- BOM cost = quantity × unit cost; the Standard **Yield** column is ignored (Standard's own "Cost per unit of product" divides by it).
- No proration by `operations_start_month` (the Standard's calculated depreciation schedule prorates the first year; Novus uses full years).
- Expenses: only `pesos per month` rows, first-year amount (the model inflates it). `per unit sold`, `per employee` and `% of revenue` rows, and different amounts per year, are not calculated.
- Employees: first-year headcount only; Standard-only columns (state payroll tax, other benefits) are not in the cost.
- Demand: first product only; price comes from its first-year price (the model inflates it).
- Investment: installation / civil works = `civilWorksRate` × machinery (model), the Standard row is not read.
- After saving, only these Novus fields reach D1 (the worker maps them to tables); `standard.sheets` and the family are not stored yet, so a reloaded project is a plain Novus CBM.
- Only Manufacturing passes upload (`CALCULATED_FAMILIES`); the other families need their model.

Fix = a model that reads `standardModelOf(cbm)` directly (step 2 of the Standard plan), then storing the Standard tables in D1.

## Standard family models: what is still unchecked

`EducationModel` (Human Capital), `RealEstateModel` and `AgribusinessModel` calculate from the Standard tables and are checked against each template's own Operaciones results (`models/standardFamilies.test.js`). They upload, are stored (migration 0022: applied to develop D1 2026-12-23, not production; worker and frontend deployed to develop 2026-12-24) and are shown by `standard/StandardDashboard.jsx` (official-template layout, `standard/standardLayout.js`), but:

- Break-even: only Real Estate's template calculates one, so the Income Statement › Break-even Point section exists only there. Human Capital and Agribusiness have none.
- Percent inputs (unit starting with "%") show as % but are edited as the decimal (7% → type 0.07).

- `feat/standardTemplatePipeline` has `0016_standard_models.sql` (one JSON document per game). It is superseded by 0022: do not apply it nor build on `standard_models`.
- Real Estate: Rent, Sale and Hospitality are each checked against a workbook (`real_estate_sale.xlsx` / `real_estate_hospitality.xlsx` = the template with `business_model` switched and recalculated by Excel). The selector drives cached formulas the model reads as inputs (Demand volumes, PREMISES % by model, Capacity › annual capacity, loan terms): switching the model means changing it in Excel and re-uploading; the dashboard cannot switch it. The break-even price takes the Demand product in the selector's order (Rent, Sale, Hospitality); a file with another product list falls back to the first product with volume.
- Agribusiness: the template only calculates the investment summary, biological assets, AGAPES tax and farm inputs (checked). Income statement, cash flow, balance sheet and IRR are calculated by TECBooks with no workbook to compare: tests only check consistency (balance = 0, cash = cash flow, Δequity = net income + contributions).
- Human Capital: the template has no balance sheet nor IRR; both are calculated by TECBooks, consistency-checked only. Its flows never turn negative, so IRR is N/A and there is no decision (never-positive flows with NPV < 0 are rejected; `hc_stress_2_decline.xlsx`).
- Human Capital, pending decision (user, 2026-12-30): first operating year with a Demand › Monthly seasonality. The model prorates that year's tuition by the seasonality share (Σ months from the start month ÷ Σ all); the workbook's Operaciones always uses (13 − start month) ÷ 12 and ignores seasonality. `hc_stress_1_startup.xlsx` (opens in August with seasonality) differs from its workbook in 2027 and in the cash carried from it; its test leaves that year out. Decide which one is right before changing either.
- Dashboard input edits (`standard/standardEdits.js`, stored in `row_table` under `standardInputs`) are keyed by sheet / table / row position: a re-uploaded file with rows inserted above moves them to other rows. Only numbers are editable (text cells never), inputs are shown in the workbook currency (only statements are converted).
- `ManufacturingModel` has no `statements()` (legacy shapes only); Energy has no model.
- Transformative Processes (`TransformativeModel` extends `ManufacturingModel`, user's choice: Novus tabs + hooks). Its template's Operaciones has formulas only, no cached results: tests are consistency / hand-worked checks, no oracle. Not done yet:
  - op_17 absorption costing: productive depreciation stays in operating expenses (Novus), not in the cost of sales; labor goes by Classification like Manufacturing.
  - One routing shared by every product: Industry › Production routing by product rows give a warning, not per-product times.
  - Not prorated from `operations_start_month` (payroll and expenses full first year, like Novus); the first-year volume is the template's own.
  - Industry › Manufacturing overhead and the hooks read the uploaded workbook (`cbm.standard.sheets`); Novus-tab cell edits do not change them.
  - Inflows "Unit Costs" MOD / MOI / Engineering read 0 for English Standard titles (title parser, see "Employee labor category" below) - same for F1 Manufacturing.
  - Not deployed; Transformative uploads only on local until develop is redeployed.
- NPV: the Standard workbooks do not discount the first year (`Evaluation.npvProject`); the Novus `computeNPV` discounts from t + 1 although its own comment says year 0 is not discounted. Left as is (methodology decision).

## Related leftovers

- `GET /api/expenses?gameId=` still exists (old seed-shaped payload). Outflows UI does **not** use it; it uses the fat CBM. Do not hardcode `gameId = 1`.
- `Empleados` `Cantidad` is blank for **MOD Operador** and **MOD Supervisor** (filled from Capacidad: sum of machine operators, one supervisor per machine). Upload currently persists empty as `1`.
- Redux `costTable` slices are **cell edits only**. REQ-00’s “Redux is the session CBM database” was never built. Do not revive it.
- Employee labor category is inferred from the **name/title** in three places (`applyDerivedBase`, `Employee.js`, `cbm-to-game.mapper.js`). `employees` has `job_title` but no category column; upload even stores type/category into `job_title`. Inflows Costs per Unit now buckets titles itself (`sumAnnualSalariesByTitle`: MOD → direct, MOID → indirect, IM / Ingeniero / Gerente de Operaciones → engineering, everyone else → administrative) then divides annual `12 × monthly × headcount` by purchase orders. Cost Table still uses the older name parse (`operacion` leftovers → indirect, unknown → dropped). Add an employee category field and stop parsing titles.
- `computeWorkforceAnualSalaries` still divides by customer orders despite the name. Outflows still uses it via `computeProductionCost`. Do not change that shared function until Outflows is reviewed.
- `computeAdminExpenses` sums `services[].monthlyAmount` and inflates it, but never ×12, so the series is monthly. Callers: `computeProductionCost` (Outflows Financial Expenses via `total`) and `computeInvestment` (Working Capital, loan principal → Outflows amortization, Balance long-term passives, Net Flow Graph). Outflows `calculateAdminExpenses` is the same monthly-sum bug with different inflation. Inflows Unit Costs now ×12 locally in `toCostPerWorkOrder` only. When Outflows/Investment are reviewed, annualize in the shared helper and remove that local ×12.

## Resolved: Third-party authentication sessions

The login flow previously used Clerk sign-in tickets and JWT-only sessions. Authentication now verifies passwords against D1 and persists opaque, hashed sessions in D1; logout and password resets revoke those records. Clerk identity synchronization and the user-table Clerk ID are removed.
