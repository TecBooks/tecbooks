import { computeAmortizationSchedule } from '@/utils/dashboard/costCalculations'

/**
 * Straight-line loan schedules, monthly, grouped into 12-month blocks.
 *
 * Two schedules exist today and both are kept as they are (unifying them
 * changes numbers - a business decision, not part of the refactor):
 *
 * - `Amortization.fixedRate()` (RF-56): the loan the Income Statement, Cash
 *   Flow and Balance Sheet use. Principal = financing amount, rate = the
 *   year-zero leading rate for the whole life of the loan, blocks mapped onto
 *   the projection years.
 * - `Amortization.yearlyRates()`: the Outflows "Amortization / Interests"
 *   table. Principal = initial investment total, month m uses the leading rate
 *   of year floor(m / 12), blocks are plain arrays (last one may be partial).
 */
export class Amortization {
  /**
   * @returns {{ financialExpensesByYear, creditPaymentByYear, pendingPrincipalByYear }}
   *   pendingPrincipalByYear[year] = principal still owed after that year (null if negative).
   */
  static fixedRate(amount, periods, annualRate, years) {
    const { financialExpensesByYear, creditPaymentByYear } = computeAmortizationSchedule(
      amount,
      periods,
      annualRate,
      years,
    )
    let paid = 0
    const pendingPrincipalByYear = {}
    years.forEach((year) => {
      paid += creditPaymentByYear[year] || 0
      const pending = amount - paid
      pendingPrincipalByYear[year] = pending >= 0 ? pending : null
    })
    return { financialExpensesByYear, creditPaymentByYear, pendingPrincipalByYear }
  }

  /**
   * @param {number} totalInvestment principal
   * @param {number} periods months
   * @param {number[]} interestRate annual rate per projection year (index 0 = year zero)
   * @returns {{ amortization: number, interest: number[], yearAmortization: number[], yearInterest: number[] }}
   */
  static yearlyRates(totalInvestment, periods, interestRate) {
    const amortization = totalInvestment / periods
    let balance = totalInvestment
    const interest = new Array(periods).fill(0).map((_, month) => {
      const year = Math.floor(month / 12)
      const monthInterest = ((interestRate[year] ?? interestRate.at(-1)) / 12) * balance
      balance -= amortization
      return monthInterest
    })

    const fullYears = Math.floor(periods / 12)
    const remainder = periods - fullYears * 12

    const yearAmortization = new Array(fullYears).fill(0).map(() => amortization * 12)
    if (remainder > 0) yearAmortization.push(amortization * remainder)

    const yearInterest = new Array(fullYears)
      .fill(0)
      .map((_, index) => interest.slice(index * 12, 12 * (index + 1)).reduce((a, c) => a + c, 0))
    if (remainder > 0) yearInterest.push(interest.slice(fullYears * 12).reduce((a, c) => a + c, 0))

    return { amortization, interest, yearAmortization, yearInterest }
  }
}
