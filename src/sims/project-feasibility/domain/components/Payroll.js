import {
  sumSalariesByCategory,
  sumSalariesByCategoryPerYear,
  findUnclassifiedEmployees,
  computeWorkforceAnualSalaries,
} from '@/utils/dashboard/costCalculations'
import { sumAnnualSalariesByTitle } from '../../income/sumAnnualSalariesByTitle.js'

/**
 * Salaries of every Empleados_2 position, by labor class and year.
 *
 * The formulas stay in the shared `costCalculations.js` (the standalone Cost
 * Table uses them too); this class is the one place the feasibility pipeline
 * asks for payroll, so the three variants that exist today are side by side:
 *
 * - `byYear()`: Cost Table / Income Statement. Annual 12 × integrated salary ×
 *   headcount per class, inflated by `(1 + inflation[t])^t` (getInflation).
 *   Known discrepancy: price and material compound year by year instead - see
 *   the `it.fails` in cbmGolden.test.js. Not changed by the refactor.
 * - `byTitle()`: Inflows Costs per Unit, buckets by title (MOD/MOID/IM...),
 *   unknown titles → administrative.
 * - `perPurchaseOrder()`: Outflows production costs (annual ÷ CO).
 */
export class Payroll {
  #project
  #employees

  /** @param {import('../Project.js').Project} project */
  constructor(project) {
    this.#project = project
    this.#employees = project.positions.map((position, index) => position.toCostTableEmployee(index))
  }

  /** `cbmToCostTableInputs().employees` shape. */
  get employees() {
    return this.#employees
  }

  /** Year-zero annual totals `{ MOD, MOIndirecta, Ingenieria, Administrative }`. */
  annualBase() {
    return sumSalariesByCategory(this.#employees)
  }

  /** `{ [year]: { MOD, MOIndirecta, Ingenieria, Administrative } }`. */
  byYear(years) {
    return sumSalariesByCategoryPerYear(this.#employees, years, this.#project.premises.raw)
  }

  /** Total of the year-zero annual totals, every class. */
  annualBaseTotal() {
    const { MOD, MOIndirecta, Ingenieria, Administrative } = this.annualBase()
    return MOD + MOIndirecta + Ingenieria + Administrative
  }

  /** Names of positions with no labor class (left out of every total). */
  unclassified() {
    return findUnclassifiedEmployees(this.#employees)
  }

  byTitle() {
    return sumAnnualSalariesByTitle(this.#employees)
  }

  perPurchaseOrder(production) {
    return computeWorkforceAnualSalaries(this.#project.cbm, { employees: this.#employees, production })
  }
}
