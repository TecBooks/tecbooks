import { feasibilityModelFor } from '../domain/model.js'

/**
 * RF-56 loan financing, shared by the Income Statement and the Balance Sheet
 * long-term passives so both read the same principal and schedule. Thin
 * wrapper over FeasibilityModel.financing() (see there for the formula).
 *
 * @param {Object} cbm - canonical business model
 * @param {number[]} years - projection years, in order
 * @returns {{
 *   financingAmount: number,
 *   financialExpensesByYear: Object<number, number>,
 *   creditPaymentByYear: Object<number, number>,
 *   pendingPrincipalByYear: Object<number, number|null>,
 *   machineryPurchase: Object<number, number>,
 *   civilWorks: Object<number, number>,
 * }}
 */
function computeFinancing(cbm, years) {
  return feasibilityModelFor(cbm).financing(years)
}

export default computeFinancing
