import { feasibilityModelFor } from '../domain/model.js'

/**
 * Initial investment: each asset's one-time acquisition cost by category
 * (buildings, transport, compute, machines), civil works and a year of
 * services + salaries (Working Capital). Thin wrapper over
 * FeasibilityModel.initialInvestment().
 *
 * @param {Object} project - the CBM
 * @returns {{ investment: Object<string, number>, total: number }}
 */
export default function computeInvestment(project) {
  return feasibilityModelFor(project).initialInvestment()
}
