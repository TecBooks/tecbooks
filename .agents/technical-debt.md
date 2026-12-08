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
- Employee labor category is inferred from the **name/title** in three places (`applyDerivedBase`, `Employee.js`, `cbm-to-game.mapper.js`). `employees` has `job_title` but no category column; upload even stores type/category into `job_title`. Inflows Costs per Unit, the Cost Table and the IRR all use that one category (`sumSalariesByCategory`: prefix, Standard Classification, then `operacion` → indirect; unknown → dropped and warned as `unclassified-employees`). Inflows divides annual `12 × monthly × headcount` by purchase orders. Add an employee category field and stop parsing titles.
- `computeWorkforceAnualSalaries` still divides by customer orders despite the name. Outflows still uses it via `computeProductionCost`. Do not change that shared function until Outflows is reviewed.
- `computeAdminExpenses` sums `services[].monthlyAmount` and inflates it, but never ×12, so the series is monthly. Callers: `computeProductionCost` (Outflows Financial Expenses via `total`) and `computeInvestment` (Working Capital, loan principal → Outflows amortization, Balance long-term passives, Net Flow Graph). Outflows `calculateAdminExpenses` is the same monthly-sum bug with different inflation. Inflows Unit Costs now ×12 locally in `toCostPerWorkOrder` only. When Outflows/Investment are reviewed, annualize in the shared helper and remove that local ×12.
- **Standard document view is Inflows only.** The `standard-document` strategy (see `patterns.md` › Excel dialects; keep it, it is not dead code) renders multi-product Inflows; Outflows, Income statement, Cash flow, Balance and Ratios are still section shells ("—"). The game gets an empty Novus shell (`novusModel` in `cbm-to-game.mapper.js`). Currency conversion on the client assumes the CBM, so a document-strategy project is returned in the template currency.
- **Standard 1.0 → CBM limits** (`parse/standard/standardToCbm.js`; each one is a warning or an error at upload, never silent): one product per project (more is `unsupported`, so the file is read with the Standard document view instead); one loan, financed 100% and drawn in year zero (other values are warnings); services keep the year-zero monthly amount, so a per-year change in Expenses is not carried (inflation is applied by the CBM as for InputNovus); Expenses in `pesos per unit sold per year` or `% of revenue` are not read; machines carry no acquisition cost (it is in capex); civil works are the CBM's 35% of machinery, not the typed row; "Other income", "Capital contributions" and the "Fixed assets" list are not read; ~60 PREMISES rows (IMSS/ISR tables, tax depreciation, price/salary/material increases, observed inflation) have no CBM field and are listed in one warning; the operations start month and BOM yield are not applied (InputNovus does not apply them either).
