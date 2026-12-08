// Template registry. Every workbook kind the app reads is one entry here, with
// the strategies that can read it, in order of preference. The user never
// picks either: the template is recognized from the file's content (the file
// name prefix only settles a tie), and the first strategy that can represent
// the file is used. To add a template, add an entry; to add a way of reading
// one, add a strategy to its list.
//
// Strategy: { id, label, read(workbook, options) → { project, validation,
// yearZero, unsupported? } }. `unsupported` lists what that strategy cannot
// represent (not a data mistake the user can fix): the next one is tried.

import { normalizeLabel } from './cells.js'
import { isInputNovusWorkbook, readInputNovus } from './inputNovus.js'
import { isStandardWorkbook } from './standard/readStandardWorkbook.js'
import { tableStorageKey } from './standard/keyMap.js'
import { capturedOf, standardCbmStrategy, standardDocumentStrategy } from './standard/standardStrategies.js'

const inputNovusStrategy = {
  id: 'cbm',
  label: 'Full model (cost table, IRR and statements)',
  read: readInputNovus,
}

/** General › business_family of a Standard workbook, normalized ('' when blank). */
function standardFamily(workbook) {
  const general = capturedOf(workbook).tables?.[tableStorageKey('General', 'General information')]
  const row = (general?.rows ?? []).find((item) => item.key === 'business_family')
  return normalizeLabel(row?.cells?.Value ?? '')
}

function standardTemplate({ id, label, family, filePrefix, strategies }) {
  return {
    id,
    label,
    filePrefix,
    family,
    strategies,
    // 'yes' | 'maybe' | 'no'. A blank business family is a maybe: the file
    // name prefix (or being the only Standard reader) settles it.
    recognize(workbook) {
      if (!isStandardWorkbook(workbook)) return 'no'
      const found = standardFamily(workbook)
      if (!found) return 'maybe'
      return found === family ? 'yes' : 'no'
    },
  }
}

export const TEMPLATES = [
  standardTemplate({
    id: 'standard-manufacturing',
    label: 'TECBooks Standard · Manufacturing',
    family: 'manufacturing',
    filePrefix: 'STD-MFG',
    strategies: [standardCbmStrategy, standardDocumentStrategy],
  }),
  {
    id: 'inputnovus',
    label: 'InputNovus',
    filePrefix: 'NOVUS',
    strategies: [inputNovusStrategy],
    recognize: (workbook) => (isInputNovusWorkbook(workbook) ? 'yes' : 'no'),
  },
]

const INPUT_NOVUS = TEMPLATES.find((template) => template.id === 'inputnovus')

function hasPrefix(fileName, prefix) {
  const name = String(fileName ?? '').trim().toUpperCase()
  return name.startsWith(prefix.toUpperCase()) && /^[\s_\-.]/.test(name.slice(prefix.length))
}

/**
 * Which template a workbook is. Content first; the file name prefix
 * (e.g. "STD-MFG_plant.xlsx") only decides between templates the content
 * cannot tell apart. A file no template recognizes goes to InputNovus, whose
 * "Missing sheet" errors say what is wrong.
 * @returns {{ template: object | null, warnings: string[], errors: string[] }}
 */
export function detectTemplate(workbook, fileName) {
  const answers = TEMPLATES.map((template) => ({ template, answer: template.recognize(workbook) }))
  const yes = answers.filter((item) => item.answer === 'yes').map((item) => item.template)
  const maybe = answers.filter((item) => item.answer === 'maybe').map((item) => item.template)
  const candidates = yes.length ? yes : maybe
  const byName = candidates.find((template) => hasPrefix(fileName, template.filePrefix))

  if (candidates.length === 1 || byName) {
    const template = byName ?? candidates[0]
    const warnings = yes.length ? [] : [`General: "Business family" is empty; the file is read as ${template.label}`]
    return { template, warnings, errors: [] }
  }
  if (candidates.length > 1) {
    const prefixes = candidates.map((template) => `"${template.filePrefix}_"`).join(' or ')
    return { template: null, warnings: [], errors: [`The file matches more than one template; start its name with ${prefixes}`] }
  }
  if (isStandardWorkbook(workbook)) {
    const families = TEMPLATES.filter((template) => template.family).map((template) => template.label).join(', ')
    return {
      template: null,
      warnings: [],
      errors: [`General: business family "${standardFamily(workbook)}" has no reader yet (supported: ${families})`],
    }
  }
  return { template: INPUT_NOVUS, warnings: [], errors: [] }
}

/**
 * Read a workbook with its template: the first strategy that can represent
 * the file. When one is skipped, the result says why in a warning.
 */
export function readWithTemplate(workbook, options = {}) {
  const detected = detectTemplate(workbook, options.fileName)
  if (!detected.template) {
    return { project: null, validation: { valid: false, errors: detected.errors, warnings: [] }, yearZero: null }
  }
  const { template } = detected
  const skipped = []
  let fallback = null

  for (const strategy of template.strategies) {
    const result = strategy.read(workbook, options)
    const tagged = {
      ...result,
      template: { id: template.id, label: template.label },
      strategy: { id: strategy.id, label: strategy.label },
    }
    if (!result.unsupported?.length) return withNotes(tagged, detected.warnings, skipped, strategy)
    skipped.push({ strategy, reasons: result.unsupported })
    fallback ??= tagged
  }
  // No strategy can represent the file: show the preferred one's errors.
  return withNotes(fallback, detected.warnings, [], null)
}

function withNotes(result, detectionWarnings, skipped, used) {
  const notes = skipped.map(({ strategy, reasons }) =>
    `Read as "${used.label}" instead of "${strategy.label}": ${reasons.join('; ')}`)
  if (!result.validation) return result
  return {
    ...result,
    validation: {
      ...result.validation,
      warnings: [...detectionWarnings, ...notes, ...(result.validation.warnings ?? [])],
    },
  }
}
