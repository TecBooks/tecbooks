import { hasNovusSheets, parseNovusProject } from '../../parse/parseNovusProject.js'
import { WorkbookReader } from './WorkbookReader.js'

/**
 * The official Novus input template (Premisas, COs, Capacidad, BOM, Inversion,
 * Empleados_2, Servicios - Spanish or English sheet names, see SHEET_ALIASES).
 * The sheet readers live in parse/; this class is their entry in the registry.
 */
export class NovusReader extends WorkbookReader {
  get id() {
    return 'novus'
  }

  canRead(workbook) {
    return hasNovusSheets(workbook)
  }

  read(input, options) {
    return parseNovusProject(input, options)
  }
}
