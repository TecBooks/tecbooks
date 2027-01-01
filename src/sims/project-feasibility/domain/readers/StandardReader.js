import * as XLSX from 'xlsx'
import { finishProject, readWorkbook } from '../../parse/parseNovusProject.js'
import { applyDerivedBase } from '../../model/applyDerivedBase.js'
import { feasibilityModelFor } from '../model.js'
import { normalizeLabel } from '../../parse/cells.js'
import { createProjectClass } from '../../model/createProjectClass.js'
import { Logger } from '../../utils/logger.js'
import { BusinessFamily } from '../Project.js'
import { WorkbookReader } from './WorkbookReader.js'
import { findSheet, readSheetTables } from './standard/standardTables.js'
import { standardModel } from './standard/standardModel.js'
import { toNovusFields } from './standard/novusFields.js'

const logger = new Logger('StandardReader')

/** Documentation sheets: not stored in the CBM (Instructions text, generated Dictionary). */
const DOCUMENTATION_SHEETS = new Set(['instructions', 'dictionary'])

/**
 * Every table of every sheet of a Standard workbook. Lives here, not in
 * standardTables.js, so that module stays free of `xlsx`: the worker bundles
 * it (through TeamScenario) and has no `xlsx` dependency.
 * @returns {{ sheets: Record<string, { title?: string, description?: string, tables: object[] }>, warnings: string[] }}
 */
function readStandardTables(workbook) {
  const warnings = []
  const sheets = {}
  for (const name of workbook.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1, defval: undefined, raw: true })
    sheets[name] = readSheetTables(name, rows, warnings)
  }
  return { sheets, warnings }
}

/**
 * Manufacturing and Transformative (a ManufacturingModel subclass): the Novus
 * fields + the Novus coherence checks (finishProject).
 */
const CALCULATED_FAMILIES = new Set([BusinessFamily.MANUFACTURING, BusinessFamily.TRANSFORMATIVE])

/**
 * Families with their own Standard model (StandardFamilyModel): stored in D1
 * (migration 0022) and shown by the Standard dashboard (standard/). Their
 * upload check is their model: it must calculate, and its warnings (an input
 * it could not use) are shown.
 */
const MODELLED_FAMILIES = new Set([BusinessFamily.HUMAN_CAPITAL, BusinessFamily.REAL_ESTATE, BusinessFamily.AGRIBUSINESS])

/** Upload check of a MODELLED family: its model's statements. */
function checkFamilyModel(project, { errors, warnings }) {
  try {
    // The staging preview reads the derived Novus fields; never blocks.
    applyDerivedBase(project)
  } catch (error) {
    logger.warn('derived base failed for a Standard family (preview only)', { error: error.message })
  }
  try {
    const statements = feasibilityModelFor(project).statements()
    warnings.push(...(statements.warnings ?? []))
  } catch (error) {
    errors.push(`The ${project.metadata.familyLabel ?? project.metadata.family} calculation failed: ${error.message}`)
  }
  return { valid: errors.length === 0, errors, warnings }
}

/** A calculated family's model may say what it could not use (TransformativeModel.warnings). */
function withModelWarnings(validation, project) {
  try {
    const modelWarnings = feasibilityModelFor(project).warnings ?? []
    validation.warnings.push(...modelWarnings.filter((warning) => !validation.warnings.includes(warning)))
  } catch (error) {
    logger.warn('model warnings failed', { error: error.message })
  }
  return validation
}

function horizonYearsOf(general) {
  const first = general.firstProjectionYear
  const count = general.horizon
  if (!Number.isInteger(first) || !Number.isInteger(count) || count < 2) return null
  return Array.from({ length: count }, (_, index) => first + index)
}

/** Every yearly table must have exactly the horizon years, in order. */
function checkYearHeaders(sheets, years, errors) {
  const expected = years.join(',')
  for (const sheet of Object.values(sheets)) {
    for (const table of sheet.tables) {
      if (!table.years.length) continue
      if (table.years.join(',') !== expected) {
        errors.push(
          `${table.sheet} › ${table.title} (row ${table.headerRow}): years ${table.years[0]}-${table.years.at(-1)} ` +
            `do not match the projection ${years[0]}-${years.at(-1)} (General › first_projection_year / projection_horizon)`,
        )
      }
    }
  }
}

/**
 * TECBooks Standard 1.0 (one workbook format for every business family: the
 * same sheets and table format, only the Industry sheet changes).
 *
 * The CBM it returns has:
 * - `standard.sheets`: every table of every data sheet (lossless - users add
 *   rows and whole tables anywhere). `standardModelOf(cbm)` rebuilds the typed
 *   sections from it.
 * - the Novus CBM fields (premises, demand, capacity, bom, assets, employees,
 *   services) filled from those sections (standard/novusFields.js), because
 *   the models and the worker's DB mappers read those today.
 *
 * Families in CALCULATED_FAMILIES and MODELLED_FAMILIES pass validation; the
 * others (Energy) are read but the upload is blocked with an
 * explicit error until their model exists.
 */
export class StandardReader extends WorkbookReader {
  get id() {
    return 'standard'
  }

  /** A General sheet with the business_family or standard_version key. */
  canRead(workbook) {
    const name = workbook.SheetNames.find((sheetName) => normalizeLabel(sheetName) === 'general')
    if (!name) return false
    const rows = XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1, raw: true })
    const { tables } = readSheetTables(name, rows)
    return tables.some((table) => table.rows.some((row) => ['business_family', 'standard_version'].includes(row.key)))
  }

  read(input, { fileName, yearZero } = {}) {
    const workbook = readWorkbook(input)
    const { sheets: allSheets, warnings } = readStandardTables(workbook)
    const sheets = Object.fromEntries(
      Object.entries(allSheets).filter(([name]) => !DOCUMENTATION_SHEETS.has(normalizeLabel(name))),
    )
    const errors = []
    if (!findSheet(sheets, 'General')) errors.push('Missing sheet "General"')

    const model = standardModel(sheets)
    const { general } = model
    if (!general.family) {
      errors.push(`General › business_family: "${general.familyLabel}" is not a supported business family`)
    } else if (!CALCULATED_FAMILIES.has(general.family) && !MODELLED_FAMILIES.has(general.family)) {
      errors.push(
        `General › business_family: "${general.familyLabel}" files are read, but their calculations are not available yet (Manufacturing, Transformative Processes, Human Capital, Real Estate and Agribusiness for now)`,
      )
    }
    const years = horizonYearsOf(general)
    if (!years) {
      errors.push('General › first_projection_year and projection_horizon must be whole numbers')
      return { project: null, model, validation: { valid: false, errors, warnings }, yearZero: null }
    }
    checkYearHeaders(sheets, years, errors)
    if (Number.isInteger(yearZero) && yearZero !== years[0]) {
      warnings.push(`Standard files set their own first year: ${years[0]} is used, not ${yearZero}`)
    }

    // Same meaning as Novus Premisas › Periodos: the loan term in months.
    const termMonths = model.loans.find((loan) => loan.termMonths)?.termMonths
    // The Novus fields are what the Manufacturing model reads: what they cannot
    // hold ("only the first product", "classification not used by the
    // Manufacturing model"...) is a warning for Manufacturing only. A modelled
    // family calculates from the Standard tables, so those notes do not apply.
    const novusWarnings = MODELLED_FAMILIES.has(general.family) ? [] : warnings
    const project = {
      ...createProjectClass({ fileName, years }),
      ...toNovusFields(model, years, novusWarnings),
    }
    project.metadata = {
      name: general.companyName || model.demand.products[0]?.name || fileName || '',
      source: 'standard-excel',
      fileName: fileName ?? '',
      family: general.family,
      familyLabel: general.familyLabel,
      standardVersion: general.standardVersion,
    }
    project.timeline.financingPeriods = termMonths
    project.standard = { sheets }

    // Coherence checks run the family's model - only for families that have one.
    const validation = CALCULATED_FAMILIES.has(general.family)
      ? withModelWarnings(finishProject(project, { errors, warnings }), project)
      : MODELLED_FAMILIES.has(general.family)
        ? checkFamilyModel(project, { errors, warnings })
        : { valid: false, errors, warnings }
    if (!validation.valid) logger.warn('standard workbook has errors', { fileName, errors: validation.errors })
    return {
      project,
      model,
      validation,
      // Same shape as the Novus year-zero detection (parse/yearZero.js): the
      // staging screen shows "Sheets start in: General 2026".
      yearZero: {
        selected: years[0],
        suggested: years[0],
        candidates: [{ sheet: 'General', firstYear: years[0] }],
        projectionYears: years.length - 1,
      },
    }
  }
}
