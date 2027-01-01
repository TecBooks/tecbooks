// Game (Project Feasibility rooms) rules shared by the frontend and the
// worker (worker/src imports this file). Worker-safe: no React, DOM or
// import.meta.

/** Risk premium added to the MARR until the teacher sets one. */
export const DEFAULT_RISK_PREMIUM = 0.1

// --- Real-time notices (game/gameNotifications.js) ---
/** A notice closes by itself after this many seconds. */
export const NOTIFICATION_SECONDS = 10
/** Below this (MXN) a change is rounding, not news. */
export const NOTIFICATION_MIN_EFFECT = 1
/** Premise changes listed in one notice; the rest is "…and N more". */
export const NOTIFICATION_MAX_LINES = 4
/** Teacher premise edits this close together become one notice. */
export const PREMISES_BATCH_MS = 1500

// --- Premises ---
/** Premises that are plain amounts; every other premise is a rate (0.035 = 3.5%). */
export const AMOUNT_PREMISES = Object.freeze(['startingMoney', 'fxClose'])

// --- Payroll ---
/** A project position keeps at least this many people. */
export const MIN_PER_POSITION = 1

// --- Production lines (game/productionLines.js) ---
/** Opening a line costs one month of its crew's integrated salary plus this. */
export const LINE_OPENING_EXTRA_COST = 400_000
/** Quality lost at 0% staffing (linear): yield x (1 - 0.5 x shortfall). */
export const STAFF_SHORTFALL_PENALTY = 0.5
/** Direct staff can't go below this share of what the open lines need. */
export const MIN_STAFF_SHARE = 0.5
/** Shifts longer than this lose quality... */
export const NORMAL_SHIFT_HOURS = 8
/** ...this much per extra hour (absolute yield points). */
export const QUALITY_LOSS_PER_EXTRA_HOUR = 0.015
export const MIN_QUALITY_YIELD = 0.05
/** Line schedule fields a team edits (machine time and quality come from the project). */
export const LINE_SCHEDULE_FIELDS = Object.freeze([
  'hoursShift',
  'shifts',
  'weekWorkingDays',
  'monthsWorkingWeeks',
  'yearWorkingMonths',
])
/** A team can open one line more than the project runs, and has at least this many slots. */
export const MIN_MAX_PRODUCTION_LINES = 3
/** Schedule used only when the project's Capacidad sheet leaves a field blank. */
export const DEFAULT_LINE_SCHEDULE = Object.freeze({
  hoursShift: 7.5,
  shifts: 2,
  weekWorkingDays: 5,
  monthsWorkingWeeks: 4,
  yearWorkingMonths: 12,
})

// --- Suppliers ---
/** The plant (Monterrey): the project supplier sits here and the map centers on it. */
export const PLANT_LOCATION = Object.freeze({ city: 'Monterrey', country: 'Mexico', latitude: 25.6866, longitude: -100.3161 })

// --- Rounds ---
/** Longest game end a teacher can schedule (minutes). */
export const MAX_GAME_END_MINUTES = 24 * 60
