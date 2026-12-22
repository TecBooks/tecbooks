import { computeTrema, computeNPV, computeIRR, decideProject } from '@/utils/dashboard/financialEvaluation.js'

/**
 * MARR (TREMA), NPV (VPN) and IRR (TIR) the template's way: over the
 * year-end cash balance of every projection year (loan included as an
 * inflow), not over a free cash flow. The methodology is fixed - this class
 * only names it (`irrTemplate`, `npvTemplate`) so a second, project-flow
 * method can be added next to it later without replacing it.
 */
export class Evaluation {
  #flows

  /** @param {Object<number, number>} endingBalanceByYear computeCashBalanceByYear().endingBalanceByYear */
  constructor(endingBalanceByYear) {
    this.#flows = Object.values(endingBalanceByYear ?? {})
  }

  /** market (leading) rate + inflation + risk premium (the teacher's input). */
  static trema(marketRate, inflation, riskPremium) {
    return computeTrema(marketRate, inflation, riskPremium)
  }

  get flows() {
    return [...this.#flows]
  }

  npvTemplate(trema) {
    return computeNPV(this.#flows, trema)
  }

  /** null when the flow never changes sign. */
  irrTemplate() {
    return computeIRR(this.#flows)
  }

  /** `{ accepted, reason }`: NPV > 0 and IRR > TREMA. */
  decision(trema) {
    return decideProject(this.npvTemplate(trema), this.irrTemplate(), trema)
  }
}
