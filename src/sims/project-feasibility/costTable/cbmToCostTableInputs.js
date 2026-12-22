import { projectYears } from '../constants.js'
import { feasibilityModelFor, Project } from '../domain/model.js'
import { YearSeries } from '../domain/YearSeries.js'

// Thin wrappers over the feasibility domain (src/sims/project-feasibility/domain).
// The logic lives in ManufacturingModel.production() and Project.operatingInputs().
// Every per-year CBM series is indexed from the project's own year zero:
// series[i] is cbm.timeline.years[i]. Never index them with HORIZON_YEARS.

/**
 * `{ employees, production, premises }` the Cost Table functions
 * (costCalculations.js) read: classified positions, purchase orders, quality
 * yield, and price / material cost per unit grown by national inflation.
 */
export function cbmToCostTableInputs(cbm) {
  if (!cbm) {
    return { employees: [], production: {}, premises: {} }
  }
  return feasibilityModelFor(cbm).costTableInputs()
}

/**
 * series[i] belongs to year `startYear + i` (startYear = the project's year
 * zero, see timelineStart); 0 where the series has no value. Default keeps the
 * legacy 2025 start for callers that have no project.
 */
export function yearMapFromSeries(series, years, startYear = projectYears(null)[0]) {
  return YearSeries.fromIndexed(series, years, startYear, 0).toMap()
}

export function mapAssetsToYears(assetList, years, startYear) {
  return (assetList ?? []).map((asset) => ({
    // Machines (capacity.machines) have no "name", only code/description.
    name: asset.name ?? asset.description ?? asset.code,
    acquisitionByYear: yearMapFromSeries(asset.acquisitionByYear, years, startYear),
  }))
}

/** The year series index 0 belongs to. */
export function timelineStart(cbm) {
  return projectYears(cbm)[0]
}

/**
 * Assets (buildings / transport / compute, machinery counted once) and the
 * Premisas rates depreciation, admin, financing and taxes need, as
 * `{ [year]: value }` maps.
 */
export function cbmToOperatingExpenseInputs(cbm, years) {
  return Project.fromCbm(cbm).operatingInputs(years)
}
