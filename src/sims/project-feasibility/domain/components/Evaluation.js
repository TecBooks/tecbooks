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

  /**
   * The project-flow method (Standard templates' Operaciones "Project
   * evaluation flows"): IRR and NPV over a free cash flow - project
   * (unlevered) or equity - instead of the year-end cash balance.
   *
   * NPV here = Σ flow[t] ÷ (1 + rate)^t from t = 0 (the first year is not
   * discounted), the Standard workbooks' convention. The Novus method
   * (`npvTemplate`, computeNPV) discounts from t + 1 and is left as is.
   * @param {Object<number, number>} freeCashFlowByYear
   */
  static ofFreeCashFlow(freeCashFlowByYear) {
    return new Evaluation(freeCashFlowByYear)
  }

  npvProject(rate) {
    return this.#flows.reduce((sum, flow, t) => sum + flow / (1 + rate) ** t, 0)
  }

  irrProject() {
    return computeIRR(this.#flows)
  }
}
