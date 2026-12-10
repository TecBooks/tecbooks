import * as XLSX from 'xlsx'
import { DEFAULT_YEAR_ZERO, REQUIRED_SHEETS, SHEET_ALIASES, clampProjectionYears, horizonYears } from '../constants.js'
import { createProjectClass } from '../model/createProjectClass.js'
import { Logger } from '../utils/logger.js'
import { finishProject } from './finishProject.js'
import { createYearReport } from './yearReport.js'
import { detectYearZero } from './yearZero.js'
import {
  readBOM,
  readCOs,
  readCapacidad,
  readEmpleados,
  readInversion,
  readPremisas,
  readServicios,
} from './sheets.js'

const logger = new Logger('InputNovus')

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

/** Every InputNovus sheet (Spanish or English name) is present. */
export function isInputNovusWorkbook(workbook) {
  return Object.values(resolveSheets(workbook)).every(Boolean)
}

/**
 * InputNovus (ES/EN) → CBM. Year zero: `yearZero` (the upload picker) or the
 * one the sheets suggest (parse/yearZero.js); projection 2-15, default 10.
 */
export function readInputNovus(workbook, { fileName, yearZero, projectionYears } = {}) {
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

  return finishProject(project, report, {
    fileName,
    yearZero: {
      selected,
      suggested: detected.suggested,
      candidates: detected.candidates,
      projectionYears: projection,
    },
  })
}
