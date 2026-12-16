// Project Feasibility (calculator) constants. Worker-safe: no React, DOM or
// import.meta - the worker bundles the model that reads these.

// The horizon is year zero + N projected years, N chosen by the user at
// upload (MIN..MAX_PROJECTION_YEARS, default 10 → 11 years). Year zero comes
// from the uploaded workbook (also chosen at upload - see parse/yearZero.js);
// a project's real years live in `cbm.timeline.years` - its length is the
// horizon length, never assume 11.
// HORIZON_YEARS / HORIZON_START_YEAR / HORIZON_LENGTH are only the legacy
// default (2025 + 10) for callers that have no project at hand (old tests,
// fixtures) - never use them to label, index or size a project's own data.
export const MIN_PROJECTION_YEARS = 2
export const MAX_PROJECTION_YEARS = 15
export const DEFAULT_PROJECTION_YEARS = 10
export const HORIZON_LENGTH = DEFAULT_PROJECTION_YEARS + 1
export const DEFAULT_YEAR_ZERO = 2025
export const HORIZON_START_YEAR = DEFAULT_YEAR_ZERO
export const HORIZON_YEARS = Array.from({ length: HORIZON_LENGTH }, (_, i) => DEFAULT_YEAR_ZERO + i)
export const HORIZON_END_YEAR = HORIZON_YEARS[HORIZON_LENGTH - 1]

// A header cell counts as a year in this range (wide on purpose - the check
// that matters is "strictly increasing", see detectYearHeader).
export const MIN_SHEET_YEAR = 1950
export const MAX_SHEET_YEAR = 2150

export const MONTHS = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
]

export const REQUIRED_SHEETS = [
  'Premisas',
  'COs',
  'Capacidad',
  'BOM',
  'Inversion',
  'Empleados_2',
  'Servicios',
]

// Sheet names per language. The parser reads whichever alias the workbook has,
// so the Spanish (InputNovus) and English templates both load.
export const SHEET_ALIASES = {
  Premisas: ['Premisas', 'Premises'],
  COs: ['COs'],
  Capacidad: ['Capacidad', 'Capacity'],
  BOM: ['BOM'],
  Inversion: ['Inversion', 'Investment'],
  Empleados_2: ['Empleados_2', 'Employees_2'],
  Servicios: ['Servicios', 'Services'],
}

export const MAX_PROJECTS_PER_PROGRAM = 10

// Downloadable input templates (public/).
export const TEMPLATE_FILE_URL = '/official-input-template.xlsx'
export const TEMPLATE_FILE_URL_EN = '/official-input-template_EN.xlsx'

// Services rows for salaries are skipped (employees come from Empleados_2).
export const SKIP_SERVICES_SUBCATEGORY = /sueldos y salarios|wages and salaries/i

// Employee category rules (Empleados_2): these names are engineering even
// without an IM/ME prefix. Used by the model and the worker's CBM mapper.
export const ENGINEERING_EXACT_NAMES = ['GERENTE DE OPERACIONES', 'OPERATIONS MANAGER']

// Inversion category that holds machinery.
export const MACHINERY_CATEGORY_PATTERN = /maquinaria|machinery/i

// Upload coherence checks (validation/coherenceChecks.js).
export const COHERENCE_THRESHOLDS = {
  demandJumpRatio: 2, // year-zero demand vs historical average (both ways)
  growthTolerance: 0.1, // |implied COs growth - Demanda Anual| in points
  capacityDropRatio: 0.5, // capacity below this share of the previous year
  excelCapacityTolerance: 0.01, // Excel "Anual Capacity" vs the app's formula
  machineryMismatchTolerance: 0.01,
  yearZeroTotalTolerance: 0.05, // year-zero total vs sum of year-zero monthly orders
  maxListed: 4,
}

// Dashboard KPI alerts (validation/kpiAlerts.js).
export const KPI_ALERT_THRESHOLDS = {
  // Projected units vs average of the historical COs totals.
  demandJumpRatio: 2,
  // Captured COs total vs the "Demanda Anual" projection (relative gap).
  demandGrowthTolerance: 0.1,
  // TIR above this (1 = 100%) is flagged.
  maxIrr: 1,
}

// Table edits are saved to D1 this long after the last change.
export const SAVE_DEBOUNCE_MS = 800
