import { normalizeLabel } from '../../../parse/cells.js'
import { YearSeries } from '../../YearSeries.js'
import { num } from './StandardInputs.js'

/**
 * One Financing › Loans row, scheduled month by month (op_24 and the Real
 * Estate "Construction loan schedule"):
 *
 * - Drawdowns: given per year by the family (each one on the first month of
 *   its year).
 * - Rate: fixed for the whole loan = base rate (a PREMISES key, first
 *   projection year) + spread; no base rate = the spread is the fixed rate.
 * - Equal monthly principal after the grace period: loan total ÷ (term −
 *   grace), from month grace + 1, until the balance is 0.
 * - Monthly interest = (opening balance + that month's drawdown) × rate ÷ 12.
 *   Interest goes to the income statement; principal only to the cash flow.
 */
export class StandardLoan {
  #years
  #months = []

  /**
   * @param {import('./StandardInputs.js').StandardInputs} inputs
   * @param {object} loan Financing › Loans row (standardSections readFinancing)
   * @param {YearSeries} drawdowns
   * @param {string[]} [warnings]
   */
  constructor(inputs, loan, drawdowns, warnings = []) {
    this.#years = inputs.years
    this.loan = loan
    this.drawdowns = drawdowns
    const baseKey = loan.baseRate ? normalizeLabel(loan.baseRate).replace(/\s+/g, '_') : null
    const base = baseKey ? inputs.premiseAt(baseKey, this.#years[0]) : 0
    if (baseKey && base === undefined) {
      warnings.push(`Financing › ${loan.item}: base rate "${loan.baseRate}" has no year-1 value in PREMISES; 0 is used`)
    }
    this.rate = (base ?? 0) + (num(loan.spread) ?? 0)
    this.termMonths = num(loan.termMonths) ?? 0
    this.graceMonths = num(loan.graceMonths) ?? 0
    const method = normalizeLabel(loan.repaymentMethod)
    if (method && !(method.includes('equal') && method.includes('principal'))) {
      warnings.push(`Financing › ${loan.item}: repayment method "${loan.repaymentMethod}" is calculated as equal monthly principal after grace`)
    }

    this.total = drawdowns.sum()
    const amortizingMonths = this.termMonths - this.graceMonths
    this.monthlyPrincipal = amortizingMonths > 0 ? this.total / amortizingMonths : this.total
    const monthlyRate = this.rate / 12
    let balance = 0
    let month = 0
    for (const year of this.#years) {
      for (let m = 1; m <= 12; m += 1) {
        month += 1
        const opening = balance
        const drawdown = m === 1 ? drawdowns.at(year) ?? 0 : 0
        const interest = (opening + drawdown) * monthlyRate
        const principal = month > this.graceMonths ? Math.min(this.monthlyPrincipal, opening + drawdown) : 0
        balance = opening + drawdown - principal
        this.#months.push({ month, year, opening, drawdown, principal, interest, closing: balance })
      }
    }
  }

  get months() {
    return this.#months
  }

  #byYear(field) {
    return YearSeries.of(this.#years, (year) =>
      this.#months.filter((month) => month.year === year).reduce((sum, month) => sum + month[field], 0),
    )
  }

  interest() {
    return this.#byYear('interest')
  }

  principal() {
    return this.#byYear('principal')
  }

  /** Balance at year end. */
  balance() {
    return YearSeries.of(this.#years, (year) => this.#months.findLast((month) => month.year === year)?.closing ?? 0)
  }
}
