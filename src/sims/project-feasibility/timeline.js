import {
  DEFAULT_PROJECTION_YEARS,
  DEFAULT_YEAR_ZERO,
  MAX_PROJECTION_YEARS,
  MIN_PROJECTION_YEARS,
} from '../../utils/constants/projectFeasibility.js'

// Project horizon helpers. The limits and legacy defaults live in
// src/utils/constants/projectFeasibility.js.

export function clampProjectionYears(value) {
  const n = Number.isInteger(value) ? value : DEFAULT_PROJECTION_YEARS
  return Math.min(MAX_PROJECTION_YEARS, Math.max(MIN_PROJECTION_YEARS, n))
}

/** Year zero .. year zero + projectionYears (projectionYears + 1 years). */
export function horizonYears(yearZero = DEFAULT_YEAR_ZERO, projectionYears = DEFAULT_PROJECTION_YEARS) {
  const length = clampProjectionYears(projectionYears) + 1
  return Array.from({ length }, (_, i) => yearZero + i)
}

/** A project's own horizon: `cbm.timeline.years`, or the legacy default. */
export function projectYears(cbm) {
  const years = cbm?.timeline?.years
  return Array.isArray(years) && years.length ? years : horizonYears()
}
