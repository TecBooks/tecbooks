import { Project } from '../domain/Project.js'
import { DepreciationSchedule } from '../domain/components/DepreciationSchedule.js'

// Thin wrappers over domain/components/DepreciationSchedule.js (per-item
// depreciation rates, machinery counted once via Project.machinery()).

/**
 * Balance Sheet > Fixed Assets: gross value, annual / accumulated depreciation
 * and net value for every asset category the Excel has, plus machinery.
 * `{ [category]: { rows: [{ year, grossValue, annualDepreciation, accumulatedDepreciation, netValue }], items } }`.
 */
export function computeFixedAssetsByCategory(cbm, years) {
  return new DepreciationSchedule(Project.fromCbm(cbm), years).byCategory()
}

/** Total Fixed Assets across every category, one row per year. */
export function computeFixedAssetsTotal(byCategory, years) {
  return DepreciationSchedule.totalsOf(byCategory, years)
}
