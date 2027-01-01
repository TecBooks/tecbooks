import { applyDerivedBase } from '../../model/applyDerivedBase.js'
import { cbmToCostTableInputs, cbmToOperatingExpenseInputs } from '../../costTable/cbmToCostTableInputs.js'
import { applyTeamProduction } from '../../game/productionLines.js'
import { cbmWithEdits, editKey } from '../../standard/standardEdits.js'
import { normalizeLabel } from '../../parse/cells.js'
import { columnId } from '../readers/standard/standardTables.js'
import { BusinessFamily } from '../Project.js'
import { feasibilityModelFor } from '../model.js'
import { computeIRR, computeNPV, computeTrema } from '@/utils/dashboard/financialEvaluation'
import { DEFAULT_RISK_PREMIUM } from '../../../../utils/constants/game.js'
import { GameRules } from './GameRules.js'

const BOM_SHEET = normalizeLabel('Bill of Materials')

/**
 * One team's version of the room's project: the project (CBM of the room's
 * project) with the room's and the team's decisions applied, calculated with
 * the project family's own FeasibilityModel. The single calculation of the
 * game: the dashboards, the Overview and the worker's round close all use it,
 * so a team sees exactly what a closed round adds to its balance.
 *
 * decisions (room amounts are MXN, see `rate`):
 * - Novus families (GameRules kind 'novus'):
 *   - premises:  the teacher's live premises (CBM premises shape)
 *   - employees: the team's payroll (CBM employee shape)
 *   - partCosts: { [requiredMaterialId]: unit cost } from the team's suppliers
 *   - lines:     the team's production lines (see game/productionLines.js)
 * - Standard families (kind 'standard'):
 *   - roomEdits: the teacher's PREMISES edits  } standardEdits keys → value,
 *   - teamEdits: the team's input edits        } workbook units (no rate)
 *
 * `rate` converts the room's MXN amounts into the currency the CBM is in
 * (1 = MXN). The base CBM is never mutated.
 */
export class TeamScenario {
  #base
  #decisions
  #rate
  #rules
  #cbm
  #cashBalance

  constructor(baseCbm, decisions = {}, { rate = 1 } = {}) {
    if (!baseCbm) throw new Error('TeamScenario needs the room project')
    this.#base = baseCbm
    this.#decisions = decisions ?? {}
    this.#rate = rate
    this.#rules = GameRules.forCbm(baseCbm)
  }

  get rules() {
    return this.#rules
  }

  /** The decided CBM (what the dashboards render). */
  cbm() {
    if (!this.#cbm) {
      this.#cbm =
        this.#rules.kind === 'standard'
          ? TeamScenario.#applyStandard(this.#base, this.#decisions)
          : TeamScenario.#applyNovus(this.#base, this.#decisions, this.#rate)
    }
    return this.#cbm
  }

  model() {
    return feasibilityModelFor(this.cbm())
  }

  /** `{ years, saldoInicialByYear, endingBalanceByYear }` of the decided project. */
  cashBalance() {
    if (!this.#cashBalance) this.#cashBalance = TeamScenario.cashBalanceOf(this.cbm())
    return this.#cashBalance
  }

  /** What timeline year `yearIndex` adds to cash; null outside the horizon. */
  yearNetCashFlow(yearIndex) {
    return TeamScenario.netFlowOf(this.cashBalance(), yearIndex)
  }

  /** The money a team starts the game with: the project's opening cash. */
  startingBalance() {
    if (this.#rules.kind === 'standard') {
      const { years, saldoInicialByYear } = this.cashBalance()
      return Math.max(0, Number(saldoInicialByYear[years[0]]) || 0)
    }
    return Math.max(0, Number(this.#base?.premises?.startingMoney) || 0)
  }

  /** Overview numbers: `{ years, netFlowByYear, irr, npv, marr }` (null without years). */
  overview(riskPremium) {
    return TeamScenario.metricsOf(this.cbm(), riskPremium)
  }

  // --- static helpers (also used through the legacy game/*.js wrappers) ---

  /**
   * Cash balance of any family's CBM. Novus families: the Cash Flows tab's own
   * `cashBalance()`. Standard families: their Cash flow statement's beginning
   * and ending cash rows.
   */
  static cashBalanceOf(cbm) {
    if (!cbm) return { saldoInicialByYear: {}, endingBalanceByYear: {}, years: [] }
    const model = feasibilityModelFor(cbm)
    if (typeof model.cashBalance === 'function') return model.cashBalance()
    const { cashFlow } = model.statements()
    const years = cashFlow.years
    return {
      years,
      saldoInicialByYear: cashFlow.row('cf_beginning_cash').toMap(),
      endingBalanceByYear: cashFlow.row('cf_ending_cash').toMap(),
    }
  }

  static netFlowOf({ years, saldoInicialByYear, endingBalanceByYear }, yearIndex) {
    const year = years[yearIndex]
    if (year === undefined) return null
    const netFlow = endingBalanceByYear[year] - saldoInicialByYear[year]
    return Number.isFinite(netFlow) ? { year, netFlow } : null
  }

  /**
   * Overview numbers of an already decided CBM, each family with its own
   * methodology (never mixed):
   * - Novus: the Cash Flows tab's MARR / IRR / NPV over the ending balance
   *   (computeIRR / computeNPV), MARR with the room's risk premium.
   * - Standard: the family model's own evaluation (project free cash flow,
   *   TREMA from its PREMISES sheet - the teacher edits it there).
   */
  static metricsOf(cbm, riskPremium = DEFAULT_RISK_PREMIUM) {
    const balance = TeamScenario.cashBalanceOf(cbm)
    const { years, saldoInicialByYear, endingBalanceByYear } = balance
    if (years.length === 0) return null
    const netFlowByYear = years.map((year) => ({
      year,
      netFlow: endingBalanceByYear[year] - saldoInicialByYear[year],
    }))

    if (GameRules.forCbm(cbm).kind === 'standard') {
      const { evaluation } = feasibilityModelFor(cbm).statements()
      return { years, netFlowByYear, irr: evaluation.projectIrr, npv: evaluation.projectNpv, marr: evaluation.trema }
    }

    const opex = cbmToOperatingExpenseInputs(cbm, years)
    const marr = computeTrema(
      opex.nationalLeadingRate[years[0]] || 0,
      opex.nationalInflation[years[0]] || 0,
      Number.isFinite(riskPremium) ? riskPremium : DEFAULT_RISK_PREMIUM,
    )
    const series = Object.values(endingBalanceByYear)
    return { years, netFlowByYear, irr: computeIRR(series), npv: computeNPV(series, marr), marr }
  }

  static #applyStandard(cbm, { roomEdits, teamEdits } = {}) {
    return cbmWithEdits(cbm, { ...(roomEdits ?? {}), ...(teamEdits ?? {}) })
  }

  static #applyNovus(cbm, { premises, employees, partCosts, lines } = {}, rate) {
    const money = (value) => (typeof value === 'number' ? value * rate : value)
    // applyDerivedBase rewrites capacity.line and derivedBase: copy what it touches.
    const next = { ...cbm, capacity: { ...cbm.capacity } }

    if (premises) {
      next.premises = { ...premises, startingMoney: money(premises.startingMoney) }
    }
    if (employees) {
      next.employees = employees.map((employee) => ({
        ...employee,
        percepcion: money(employee.percepcion),
      }))
    }
    if (partCosts) {
      next.bom = {
        ...cbm.bom,
        parts: (cbm.bom?.parts ?? []).map((part) => {
          const cost = partCosts[part.requiredMaterialId]
          return typeof cost === 'number' && Number.isFinite(cost) ? { ...part, cost: money(cost) } : part
        }),
      }
      // Transformative reads its material cost from the Standard BOM sheet:
      // the supplier's price becomes that row's unit cost too.
      if (GameRules.forCbm(cbm).family === BusinessFamily.TRANSFORMATIVE) {
        Object.assign(next, cbmWithEdits(next, TeamScenario.#bomCostEdits(cbm, partCosts, money)))
      }
    }
    if (lines && GameRules.forCbm(cbm).productionLines) {
      const { purchaseOrders } = cbmToCostTableInputs(next).production
      applyTeamProduction(next, cbm, lines, purchaseOrders)
    }
    return applyDerivedBase(next)
  }

  /**
   * Supplier costs → standardEdits of the Standard "Bill of Materials" unit
   * cost cells. Part i of `cbm.bom.parts` is BOM row i (novusFields bomOf maps
   * them in order). Sheet values are in workbook currency (the model multiplies
   * them by cbm.currencyRate).
   */
  static #bomCostEdits(cbm, partCosts, money) {
    const sheets = cbm.standard?.sheets
    const sheetName = Object.keys(sheets ?? {}).find((name) => normalizeLabel(name) === BOM_SHEET)
    if (!sheetName) return {}
    const parts = cbm.bom?.parts ?? []
    const currencyRate = Number(cbm.currencyRate) || 1
    const target = columnId('unit cost')
    const edits = {}
    let partIndex = 0
    sheets[sheetName].tables.forEach((table, tableIndex) => {
      if (!normalizeLabel(table.title).includes(BOM_SHEET)) return
      table.rows.forEach((row, rowIndex) => {
        const cost = partCosts[parts[partIndex++]?.requiredMaterialId]
        if (typeof cost !== 'number' || !Number.isFinite(cost)) return
        const column = Object.keys(row.cells).find((id) => id === target) ?? Object.keys(row.cells).find((id) => id.startsWith(target)) ?? target
        edits[editKey(sheetName, tableIndex, rowIndex, `c:${column}`)] = money(cost) / currencyRate
      })
    })
    return edits
  }
}
