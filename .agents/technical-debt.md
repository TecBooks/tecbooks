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

## Related leftovers

- `GET /api/expenses?gameId=` still exists (old seed-shaped payload). Outflows UI does **not** use it; it uses the fat CBM. Do not hardcode `gameId = 1`.
- `Empleados` `Cantidad` is blank for **MOD Operador** and **MOD Supervisor** (filled from Capacidad: sum of machine operators, one supervisor per machine). Upload currently persists empty as `1`.
- Redux `costTable` slices are **cell edits only**. REQ-00’s “Redux is the session CBM database” was never built. Do not revive it.
- Employee labor category is inferred from the **name/title** in three places (`applyDerivedBase`, `Employee.js`, `cbm-to-game.mapper.js`). `employees` has `job_title` but no category column; upload even stores type/category into `job_title`. Inflows Costs per Unit now buckets titles itself (`sumAnnualSalariesByTitle`: MOD → direct, MOID → indirect, IM / Ingeniero / Gerente de Operaciones → engineering, everyone else → administrative) then divides annual `12 × monthly × headcount` by purchase orders. Cost Table still uses the older name parse (`operacion` leftovers → indirect, unknown → dropped). Add an employee category field and stop parsing titles.
- `computeWorkforceAnualSalaries` still divides by customer orders despite the name. Outflows still uses it via `computeProductionCost`. Do not change that shared function until Outflows is reviewed.
- `computeAdminExpenses` sums `services[].monthlyAmount` and inflates it, but never ×12, so the series is monthly. Callers: `computeProductionCost` (Outflows Financial Expenses via `total`) and `computeInvestment` (Working Capital, loan principal → Outflows amortization, Balance long-term passives, Net Flow Graph). Outflows `calculateAdminExpenses` is the same monthly-sum bug with different inflation. Inflows Unit Costs now ×12 locally in `toCostPerWorkOrder` only. When Outflows/Investment are reviewed, annualize in the shared helper and remove that local ×12.

## Resolved: Third-party authentication sessions

The login flow previously used Clerk sign-in tickets and JWT-only sessions. Authentication now verifies passwords against D1 and persists opaque, hashed sessions in D1; logout and password resets revoke those records. Clerk identity synchronization and the user-table Clerk ID are removed.
