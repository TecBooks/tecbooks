import { BusinessFamily } from '../Project.js'
import { normalizeLabel } from '../../parse/cells.js'

/**
 * What a game room plays with, by the project's business family.
 *
 * - Novus families (Manufacturing, Transformative Processes): the teacher edits
 *   the Novus premises and the room's risk premium; each team decides its
 *   payroll, its BOM suppliers and (Manufacturing only) its production lines.
 * - Standard families (Human Capital, Real Estate, Agribusiness): their model
 *   reads the Standard workbook, so decisions are edits of its input cells
 *   (standard/standardEdits.js): the teacher edits the PREMISES sheet for the
 *   whole room (its risk premium row included), each team edits every other
 *   input sheet except General (the project's identity).
 */
export class GameRules {
  /** Sheets nobody edits in a game (normalized names). */
  static LOCKED_SHEETS = Object.freeze(['general'])
  /** The teacher's sheet in Standard games (normalized name). */
  static ROOM_SHEET = 'premises'

  static #NOVUS = Object.freeze({
    kind: 'novus',
    payroll: true,
    suppliers: true,
    productionLines: true,
    standardInputs: false,
    roomRiskPremium: true,
  })

  static #STANDARD = Object.freeze({
    kind: 'standard',
    payroll: false,
    suppliers: false,
    productionLines: false,
    standardInputs: true,
    roomRiskPremium: false,
  })

  static #STANDARD_FAMILIES = new Set([
    BusinessFamily.HUMAN_CAPITAL,
    BusinessFamily.REAL_ESTATE,
    BusinessFamily.AGRIBUSINESS,
  ])

  static #PLAYABLE = new Set([
    BusinessFamily.MANUFACTURING,
    BusinessFamily.TRANSFORMATIVE,
    ...GameRules.#STANDARD_FAMILIES,
  ])

  /** A family's rules (unknown / missing family = Novus Manufacturing, like Project.fromCbm). */
  static forFamily(family) {
    const resolved = family ?? BusinessFamily.MANUFACTURING
    if (!GameRules.#PLAYABLE.has(resolved)) {
      throw new Error(`${resolved} projects cannot be played yet`)
    }
    const base = GameRules.#STANDARD_FAMILIES.has(resolved) ? GameRules.#STANDARD : GameRules.#NOVUS
    // Transformative production comes from its Standard Demand / Capacity
    // sheets (TransformativeModel.production): production lines would be ignored.
    const productionLines = base.productionLines && resolved !== BusinessFamily.TRANSFORMATIVE
    return Object.freeze({ ...base, productionLines, family: resolved })
  }

  static forCbm(cbm) {
    return GameRules.forFamily(cbm?.metadata?.family)
  }

  static isPlayable(family) {
    return GameRules.#PLAYABLE.has(family ?? BusinessFamily.MANUFACTURING)
  }

  /** Can this side edit this Standard sheet? side: 'room' (teacher) | 'team'. */
  static canEditSheet(side, sheetName) {
    const sheet = normalizeLabel(sheetName)
    if (GameRules.LOCKED_SHEETS.includes(sheet)) return false
    return side === 'room' ? sheet === GameRules.ROOM_SHEET : sheet !== GameRules.ROOM_SHEET
  }

  /** The sheet of a standardEdits key (JSON [sheet, table, row, column]); null if malformed. */
  static sheetOfEditKey(key) {
    try {
      const parts = JSON.parse(key)
      return Array.isArray(parts) && parts.length === 4 && typeof parts[0] === 'string' ? parts[0] : null
    } catch {
      return null
    }
  }
}
