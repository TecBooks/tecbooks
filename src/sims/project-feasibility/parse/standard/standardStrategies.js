// The two ways to read a TECBooks Standard workbook. Both are kept: the
// template registry (parse/templates.js) runs them in order and picks one,
// so the user never chooses.
//
// 1. cbm: Standard → the same CBM as InputNovus → every calculator (Cost
//    Table, IRR, statements). Preferred.
// 2. standard-document: the template kept as its own document
//    (buildStandardProject) → standard_models → the Standard views
//    (multi-product Inflows). Used when the CBM cannot represent the file.

import { finishProject } from '../finishProject.js'
import { createYearReport } from '../yearReport.js'
import { buildStandardProject } from './buildStandardProject.js'
import { readStandardWorkbook } from './readStandardWorkbook.js'
import { checkYearColumns, standardTimeline, standardToCbm } from './standardToCbm.js'

// One read per workbook, shared by detection and both strategies.
const capturedByWorkbook = new WeakMap()
export function capturedOf(workbook) {
  if (!capturedByWorkbook.has(workbook)) capturedByWorkbook.set(workbook, readStandardWorkbook(workbook))
  return capturedByWorkbook.get(workbook)
}

export const standardCbmStrategy = {
  id: 'cbm',
  label: 'Full model (cost table, IRR and statements)',
  read(workbook, { fileName, yearZero, projectionYears } = {}) {
    const result = standardToCbm(capturedOf(workbook), { fileName, yearZero, projectionYears })
    const parsed = finishProject(result.project, result.report, {
      fileName,
      problems: result.problems,
      yearZero: result.yearZero,
    })
    return { ...parsed, unsupported: result.unsupported }
  },
}

export const standardDocumentStrategy = {
  id: 'standard-document',
  label: 'Standard view (multi-product inflows)',
  read(workbook, { fileName, yearZero, projectionYears } = {}) {
    const captured = capturedOf(workbook)
    const document = buildStandardProject(captured)
    const timeline = standardTimeline(document.general ?? {})
    const report = createYearReport(timeline.years)
    checkYearColumns(captured.tables ?? {}, report)

    const products = document.products_and_services ?? []
    if (!products.length) report.error('Demand: "Products and services" has no product')
    for (const product of products) {
      if (!product.name) report.error(`Demand › "Products and services" row ${product.key} has no product name`)
    }
    const picked = (Number.isInteger(yearZero) && yearZero !== timeline.yearZero)
      || (Number.isInteger(projectionYears) && projectionYears !== timeline.projectionYears)
    if (picked) {
      report.warning(`General: this view uses the file's own horizon (${timeline.years[0]}-${timeline.years.at(-1)})`)
    }

    document.metadata = { ...document.metadata, fileName, source: 'standard-excel' }
    document.timeline = { years: timeline.years }

    const errors = [...timeline.problems, ...report.errors]
    return {
      project: document,
      validation: { valid: errors.length === 0, errors, warnings: [...report.warnings], coherence: [] },
      yearZero: {
        selected: timeline.yearZero,
        suggested: timeline.yearZero,
        candidates: [{ sheet: 'General', firstYear: timeline.yearZero }],
        projectionYears: timeline.projectionYears,
      },
    }
  },
}
