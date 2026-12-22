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

When `develop-gamming` merges: `game_project.project_id` references `feasibility_projects(id)` (migration 0017 there). `deleteProject` must then delete (or block on) `game_project` rows for that project before deleting it, or the D1 foreign key will fail.

## Calculation quirks kept on purpose by the OOP refactor

The refactor (`src/sims/project-feasibility/domain/`) moved the math without changing a single number (`model/cbmPipeline.snapshot.test.js`). These were kept as they are because fixing them changes results - each is a business decision, then its own commit with the snapshot diff:

- **Payroll inflation** (`Payroll.byYear` → `getInflation`): `(1 + inflation[t])^t`, while price and material compound `(1+i1)…(1+it)`. Equal only with flat inflation (`it.fails` in `cbmGolden.test.js`).
- **Two loans**: `Amortization.fixedRate` (RF-56: financing amount, year-zero rate - Income Statement, Cash Flow, Balance) vs `Amortization.yearlyRates` (initial investment total, each year's rate - Outflows "Amortization / Interests" via `useOutflows`).
- **Two services series**: `FeasibilityModel.servicesExpense()` (annual ×12, compounded - Income Statement, loan) vs `monthlyServicesExpense()` (monthly, power inflation - Outflows production costs, Working Capital). Same debt as the `computeAdminExpenses` bullet below.
- **Two labor classifiers**: `derivedBase.employees[].category` (Cost Table) vs `sumAnnualSalariesByTitle` (Inflows unit costs) - see the leftover bullet below.
- **Placeholders**: current actives `stocks` = 2,000,000 × currencyRate at year zero; `computeSales` / `salesAtMaterialCost` = CO × material COST (only the unused `computeFlow` reads it).

## Related leftovers

- `GET /api/expenses?gameId=` still exists (old seed-shaped payload). Outflows UI does **not** use it; it uses the fat CBM. Do not hardcode `gameId = 1`.
- `Empleados` `Cantidad` is blank for **MOD Operador** and **MOD Supervisor** (filled from Capacidad: sum of machine operators, one supervisor per machine). Upload currently persists empty as `1`.
- Redux `costTable` slices are **cell edits only**. REQ-00’s “Redux is the session CBM database” was never built. Do not revive it.
- Employee labor category is inferred from the **name/title** in three places (`applyDerivedBase`, `Employee.js`, `cbm-to-game.mapper.js`). `employees` has `job_title` but no category column; upload even stores type/category into `job_title`. Inflows Costs per Unit now buckets titles itself (`sumAnnualSalariesByTitle`: MOD → direct, MOID → indirect, IM / Ingeniero / Gerente de Operaciones → engineering, everyone else → administrative) then divides annual `12 × monthly × headcount` by purchase orders. Cost Table still uses the older name parse (`operacion` leftovers → indirect, unknown → dropped). Add an employee category field and stop parsing titles.
- `computeWorkforceAnualSalaries` still divides by customer orders despite the name. Outflows still uses it via `computeProductionCost`. Do not change that shared function until Outflows is reviewed.
- `computeAdminExpenses` sums `services[].monthlyAmount` and inflates it, but never ×12, so the series is monthly. Callers: `computeProductionCost` (Outflows Financial Expenses via `total`) and `computeInvestment` (Working Capital, loan principal → Outflows amortization, Balance long-term passives, Net Flow Graph). Outflows `calculateAdminExpenses` is the same monthly-sum bug with different inflation. Inflows Unit Costs now ×12 locally in `toCostPerWorkOrder` only. When Outflows/Investment are reviewed, annualize in the shared helper and remove that local ×12.
