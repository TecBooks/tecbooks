import { normalizeLabel } from '../../../parse/cells.js'
import { YearSeries } from '../../YearSeries.js'
import { num } from './StandardInputs.js'

/** Employees › Positions columns that are NOT a % of the base salary. */
const NOT_A_RATE = [
  'area',
  'classification',
  'christmas bonus',
  'vacation days',
  'vacation premium',
  'income tax',
  'total monthly cost',
  'monthly base salary',
  'monthly salary',
]

const isRateColumn = (id) => !NOT_A_RATE.some((fragment) => id.startsWith(fragment))

/**
 * Payroll the Standard way (Operaciones op_13 - op_16):
 *
 * - Total monthly cost = base × (1 + Σ benefit %) + base / 30 × Christmas
 *   bonus days / 12 + base / 30 × vacation days × vacation premium / 12.
 *   Every % column a user adds to Positions counts as a benefit; income tax
 *   is withheld, never added.
 * - Payroll(position, t) = total monthly cost × headcount(t) × 12 ×
 *   salary index(t) × operating factor(t).
 * - Grouped by the position's Classification text (Academic, Direct labor,
 *   Administrative...), so a family maps its own classes.
 */
export class StandardPayroll {
  #inputs
  #positions

  /** @param {import('./StandardInputs.js').StandardInputs} inputs */
  constructor(inputs, { headcountOf } = {}) {
    this.#inputs = inputs
    const years = inputs.years
    this.#positions = inputs.model.positions.map((position) => {
      const headcount = headcountOf
        ? headcountOf(position)
        : YearSeries.of(years, (year) => num(position.headcount?.[year]) ?? 0)
      return { ...position, totalMonthlyCost: StandardPayroll.totalMonthlyCost(position), headcount }
    })
  }

  static totalMonthlyCost(position) {
    const base = num(position.monthlySalary) ?? 0
    const benefits = position.benefits ?? {}
    const value = (fragment) => num(Object.entries(benefits).find(([id]) => id.startsWith(fragment))?.[1]) ?? 0
    const rates = Object.entries(benefits)
      .filter(([id, cell]) => isRateColumn(id) && typeof cell === 'number')
      .reduce((sum, [, cell]) => sum + cell, 0)
    const daily = base / 30
    return (
      base * (1 + rates) +
      (daily * value('christmas bonus')) / 12 +
      (daily * value('vacation days') * value('vacation premium')) / 12
    )
  }

  get positions() {
    return this.#positions
  }

  /** Annual payroll of one position. */
  annual(position) {
    const salaryIndex = this.#inputs.salaryIndex()
    const factor = this.#inputs.operatingFactor()
    return position.headcount.map(
      (count, year) => position.totalMonthlyCost * count * 12 * salaryIndex.at(year) * factor.at(year),
    )
  }

  /** Σ annual payroll of the positions `keep(position)` accepts. */
  total(keep = () => true) {
    const years = this.#inputs.years
    const selected = this.#positions.filter(keep)
    const series = selected.map((position) => this.annual(position))
    return YearSeries.of(years, (year) => series.reduce((sum, item) => sum + item.at(year), 0))
  }

  /** Σ annual payroll of the positions whose Classification starts with `fragment`. */
  byClassification(fragment) {
    const wanted = normalizeLabel(fragment)
    return this.total((position) => normalizeLabel(position.classification).startsWith(wanted))
  }

  headcount(keep = () => true) {
    const selected = this.#positions.filter(keep)
    return YearSeries.of(this.#inputs.years, (year) => selected.reduce((sum, p) => sum + p.headcount.at(year), 0))
  }

  /** Σ total monthly cost × headcount ÷ Σ base × headcount (first year). */
  burdenFactor(year) {
    let cost = 0
    let base = 0
    for (const position of this.#positions) {
      const count = position.headcount.at(year)
      cost += position.totalMonthlyCost * count
      base += (num(position.monthlySalary) ?? 0) * count
    }
    return base ? cost / base : 0
  }
}
