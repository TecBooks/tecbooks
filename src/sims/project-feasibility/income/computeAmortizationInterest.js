import { Amortization } from '../domain/components/Amortization.js'

/**
 * Outflows "Amortization / Interests": monthly straight-line schedule of
 * `totalInvestment` over `timeline.financingPeriods` months, each month at its
 * year's leading rate, grouped by year. Thin wrapper over Amortization.yearlyRates().
 *
 * @param {number} totalInvestment
 * @param {Object} project - the CBM
 * @returns {{ amortization: number, interest: number[], yearAmortization: number[], yearInterest: number[] }}
 */
export default function computeAmortizationInterest(totalInvestment, project) {
  return Amortization.yearlyRates(
    totalInvestment,
    project.timeline.financingPeriods,
    project.premises.nationalLeadingRate,
  )
}
