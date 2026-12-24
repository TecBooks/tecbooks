import { normalizeLabel } from '../../../parse/cells.js'
import { YearSeries } from '../../YearSeries.js'

/**
 * Unit of an Expenses row → how its annual amount is calculated (the
 * Expenses sheet note):
 * - pesos per month × 12
 * - pesos per employee per month × headcount × 12
 * - pesos per unit sold per month × Demand volume × 12 (per unit sold: × volume)
 * - % of revenue × revenue
 * - pesos per year as is
 */
export function expenseBasis(unit) {
  const text = normalizeLabel(unit)
  if (text.includes('%') || text.includes('of revenue') || text.includes('of sales')) return 'revenue'
  const monthly = text.includes('month')
  if (text.includes('employee')) return monthly ? 'employee-month' : 'employee'
  if (text.includes('unit')) return monthly ? 'unit-month' : 'unit'
  if (monthly) return 'month'
  if (text.includes('year') || text.includes('annual')) return 'year'
  return null
}

/**
 * Annual operating expenses by item (op_25). Blank years carry the previous
 * amount forward with inflation. The operating factor prorates every basis
 * except % of revenue (revenue is prorated already).
 */
export class StandardExpenses {
  #inputs
  #items

  /**
   * @param {import('./StandardInputs.js').StandardInputs} inputs
   * @param {{ volume: YearSeries, headcount: YearSeries, revenue: YearSeries }} drivers
   * @param {string[]} [warnings]
   */
  constructor(inputs, drivers, warnings = []) {
    this.#inputs = inputs
    const factor = inputs.operatingFactor()
    this.#items = inputs.model.expenses.map((expense) => {
      const basis = expenseBasis(expense.unit)
      const amount = inputs.carriedForward(expense.byYear)
      if (!basis && amount.sum() !== 0) {
        warnings.push(`Expenses › ${expense.item}: unit "${expense.unit ?? ''}" is not known; the row is not calculated`)
      }
      const annual = amount.map((value, year) => {
        switch (basis) {
          case 'month': return value * 12 * factor.at(year)
          case 'year': return value * factor.at(year)
          case 'employee-month': return value * drivers.headcount.at(year) * 12 * factor.at(year)
          case 'employee': return value * drivers.headcount.at(year) * factor.at(year)
          case 'unit-month': return value * drivers.volume.at(year) * 12 * factor.at(year)
          case 'unit': return value * drivers.volume.at(year) * factor.at(year)
          case 'revenue': return value * drivers.revenue.at(year)
          default: return 0
        }
      })
      return { ...expense, basis, annual }
    })
  }

  get items() {
    return this.#items
  }

  /** Σ annual amount of the items `keep(item)` accepts. */
  total(keep = () => true) {
    const selected = this.#items.filter(keep)
    return YearSeries.of(this.#inputs.years, (year) => selected.reduce((sum, item) => sum + item.annual.at(year), 0))
  }
}
