import { checkProjectCoherence, formatCoherenceIssue } from '../validation/coherenceChecks.js'
import { applyDerivedBase } from '../model/applyDerivedBase.js'
import { validateProjectClass } from '../model/validateProjectClass.js'
import { Logger } from '../utils/logger.js'
import { COHERENCE_NOT_FOR_STANDARD, toStandardTerms } from './standard/standardTerms.js'

const logger = new Logger('FinishProject')

/**
 * The shared end of every CBM strategy: derived values, model validation,
 * coherence, and the year report. Same checks for every template.
 */
export function finishProject(project, report, { fileName, problems = [], yearZero }) {
  applyDerivedBase(project)

  // Same checks for both templates. A Standard file gets the messages in its
  // own sheet names, and skips the two checks that only make sense for
  // InputNovus (standard/standardTerms.js).
  const isStandard = project.metadata?.source === 'standard-excel'
  const reword = isStandard ? toStandardTerms : (message) => message

  const modelValidation = validateProjectClass(project)
  // Coherence (validation/coherenceChecks.js): impossible data → error,
  // incoherent strategy / likely mistake → warning.
  const coherence = checkProjectCoherence(project)
    .filter((item) => !(isStandard && COHERENCE_NOT_FOR_STANDARD.has(item.id)))
    .map((item) => (isStandard ? { ...item, message: reword(item.message) } : item))
  const coherenceOf = (severity) =>
    coherence.filter((item) => item.severity === severity).map(formatCoherenceIssue)
  const errors = [...problems, ...report.errors, ...modelValidation.errors.map(reword), ...coherenceOf('error')]
  const validation = {
    valid: errors.length === 0,
    errors,
    warnings: [...report.warnings, ...modelValidation.warnings.map(reword), ...coherenceOf('warning')],
    coherence,
  }
  if (!validation.valid) {
    logger.warn('workbook parsed with validation errors', { fileName, errors: validation.errors })
  } else {
    logger.debug('workbook parsed OK', { fileName })
  }

  return { project, validation, yearZero }
}
