import * as XLSX from 'xlsx'
import { getFileGateError } from './fileGates.js'
import { readWithTemplate } from './templates.js'
import { Logger } from '../utils/logger.js'

const logger = new Logger('ParseNovusProject')

function readWorkbook(input) {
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
 * Parse one project workbook.
 *
 * The template (InputNovus ES/EN, TECBooks Standard · Manufacturing, …) is
 * recognized from the file, and the first of its strategies that can
 * represent it is used (parse/templates.js). The user picks neither.
 *
 * The CBM strategies share one pipeline (finishProject: applyDerivedBase,
 * validateProjectClass, coherence checks, year report), so the same project
 * gives the same CBM from either template.
 *
 * Year zero for an InputNovus file: `options.yearZero` (what the user picked
 * at upload) or, when not given, the one the workbook's own sheets suggest
 * (parse/yearZero.js). Projection: `options.projectionYears` (2-15, default
 * 10). A Standard file names its own first year and horizon in General.
 *
 * Returns { project, validation, yearZero, template, strategy }. yearZero is
 * { selected, suggested, candidates, projectionYears }. `validation` includes
 * the year report: a skipped or missing year column is an error (blocks the
 * upload), a blank cell is a warning.
 *
 * @param {ArrayBuffer | Uint8Array | object} input
 * @param {{ fileName?: string, yearZero?: number, projectionYears?: number }} [options]
 */
export function parseNovusProject(input, { fileName, yearZero, projectionYears } = {}) {
  logger.info('parsing workbook', { fileName, yearZero, projectionYears })
  const result = readWithTemplate(readWorkbook(input), { fileName, yearZero, projectionYears })
  logger.debug('workbook read', { fileName, template: result.template?.id, strategy: result.strategy?.id })
  return result
}

export async function parseNovusProjectFile(file, { yearZero, projectionYears } = {}) {
  const gate = getFileGateError(file)
  if (gate) {
    logger.warn('rejected file before parsing', { fileName: file?.name, reason: gate })
    return {
      project: null,
      validation: { valid: false, errors: [gate], warnings: [] },
      yearZero: null,
    }
  }
  const buffer = await file.arrayBuffer()
  return parseNovusProject(buffer, { fileName: file.name, yearZero, projectionYears })
}
