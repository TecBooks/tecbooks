import * as XLSX from 'xlsx'
import { DEFAULT_YEAR_ZERO, REQUIRED_SHEETS, SHEET_ALIASES } from '../../../utils/constants/projectFeasibility.js'
import { clampProjectionYears, horizonYears } from '../timeline.js'
import { createYearReport } from './yearReport.js'
import { detectYearZero } from './yearZero.js'
import { checkProjectCoherence, formatCoherenceIssue } from '../validation/coherenceChecks.js'
import { createProjectClass } from '../model/createProjectClass.js'
import { applyDerivedBase } from '../model/applyDerivedBase.js'
import { validateProjectClass } from '../model/validateProjectClass.js'
import { Logger } from '../utils/logger.js'
import {
  readBOM,
  readCOs,
  readCapacidad,
  readEmpleados,
  readInversion,
  readPremisas,
  readServicios,
} from './sheets.js'

const logger = new Logger('ParseNovusProject')

// Canonical (Spanish) sheet name → the sheet this workbook actually has, or null.
function resolveSheets(workbook) {
  return Object.fromEntries(
    REQUIRED_SHEETS.map((name) => [
      name,
      (SHEET_ALIASES[name] ?? [name]).find((alias) => workbook.Sheets[alias]) ?? null,
    ]),
  )
}

function toRows(workbook, sheetName) {
  const sheet = workbook.Sheets[sheetName]
  if (!sheet) return []
  return XLSX.utils.sheet_to_json(sheet, { header: 1, defval: undefined, raw: true })
}

/** True when the workbook has every Novus sheet (in any language listed in SHEET_ALIASES). */
export function hasNovusSheets(workbook) {
  const sheets = resolveSheets(workbook)
  return REQUIRED_SHEETS.every((name) => sheets[name])
}

export function readWorkbook(input) {
  if (input && input.SheetNames && input.Sheets) return input
  if (input instanceof ArrayBuffer) {
    return XLSX.read(input, { type: 'array' })
  }
  if (input instanceof Uint8Array) {
    return XLSX.read(input, { type: 'array' })
  }
  throw new Error('Expected an ArrayBuffer or an xlsx workbook')
}

/**
 * Last step of every reader that fills the CBM fields: derived base values,
 * then model + coherence validation (validation/coherenceChecks.js:
 * impossible data → error, incoherent strategy / likely mistake → warning).
 * `report` = reader errors/warnings so far ({ errors, warnings }).
 */
export function finishProject(project, report) {
  applyDerivedBase(project)
  const modelValidation = validateProjectClass(project)
  const coherence = checkProjectCoherence(project)
  const coherenceOf = (severity) =>
    coherence.filter((item) => item.severity === severity).map(formatCoherenceIssue)
  const errors = [...report.errors, ...modelValidation.errors, ...coherenceOf('error')]
  return {
    valid: errors.length === 0,
    errors,
    warnings: [...report.warnings, ...modelValidation.warnings, ...coherenceOf('warning')],
    coherence,
  }
}

/**
 * Parse one Novus project workbook.
 *
 * Year zero: `options.yearZero` (what the user picked at upload) or, when not
 * given, the one the workbook's own sheets suggest (parse/yearZero.js).
 * Projection: `options.projectionYears` (2-15, default 10). The horizon is
 * year zero .. year zero + projectionYears, and every sheet is read against
 * it (extra year columns past it are ignored).
 *
 * Returns { project, validation, yearZero: { selected, suggested, candidates, projectionYears } }.
 * `validation` includes the year report: a skipped or missing year column is
 * an error (blocks the upload), a blank cell is a warning.
 *
 * @param {ArrayBuffer | Uint8Array | object} input
 * @param {{ fileName?: string, yearZero?: number, projectionYears?: number }} [options]
 */
export function parseNovusProject(input, { fileName, yearZero, projectionYears } = {}) {
  logger.info('parsing workbook', { fileName, yearZero, projectionYears })
  const workbook = readWorkbook(input)
  const sheets = resolveSheets(workbook)
  const missing = REQUIRED_SHEETS.filter((name) => !sheets[name])
  if (missing.length) {
    logger.warn('workbook missing required sheets', { fileName, missing })
    return {
      project: null,
      validation: {
        valid: false,
        errors: missing.map((name) => `Missing sheet "${name}"`),
        warnings: [],
      },
      yearZero: null,
    }
  }

  const rows = Object.fromEntries(REQUIRED_SHEETS.map((name) => [name, toRows(workbook, sheets[name])]))
  const detected = detectYearZero(rows)
  const selected = Number.isInteger(yearZero) ? yearZero : (detected.suggested ?? DEFAULT_YEAR_ZERO)
  const projection = clampProjectionYears(projectionYears)
  const years = horizonYears(selected, projection)
  const report = createYearReport(years)

  const project = createProjectClass({ fileName, years })
  readPremisas(rows.Premisas, project, report)
  readCOs(rows.COs, project, report)
  readCapacidad(rows.Capacidad, project, report)
  readBOM(rows.BOM, project)
  readInversion(rows.Inversion, project, report)
  readEmpleados(rows.Empleados_2, project)
  readServicios(rows.Servicios, project)

  project.metadata.name = project.bom.productName || ''
  const validation = finishProject(project, report)
  if (!validation.valid) {
    logger.warn('workbook parsed with validation errors', { fileName, errors: validation.errors })
  } else {
    logger.debug('workbook parsed OK', { fileName })
  }

  return {
    project,
    validation,
    yearZero: {
      selected,
      suggested: detected.suggested,
      candidates: detected.candidates,
      projectionYears: projection,
    },
  }
}

