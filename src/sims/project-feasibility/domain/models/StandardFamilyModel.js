import { standardModelOf } from '../readers/standard/standardModel.js'
import { StandardInputs } from '../components/standard/StandardInputs.js'
import { StandardPayroll } from '../components/standard/StandardPayroll.js'
import { StandardDepreciation } from '../components/standard/StandardDepreciation.js'
import { YearSeries } from '../YearSeries.js'
import { FeasibilityModel } from './FeasibilityModel.js'

/**
 * Base of the families that exist only in the Standard 1.0 templates
 * (Human Capital, Real Estate, Agribusiness): they calculate from the
 * Standard tables saved in the CBM (`cbm.standard.sheets`), never from the
 * Novus fields, the way each template's Operaciones sheet does.
 *
 * Shared pieces: StandardInputs (calendar, lookups), StandardPayroll,
 * StandardDepreciation. A subclass implements `statements()`.
 * `warnings` lists the inputs a calculation could not use.
 */
export class StandardFamilyModel extends FeasibilityModel {
  #warnings = []

  constructor(project) {
    super(project)
    if (new.target === StandardFamilyModel) throw new Error('StandardFamilyModel is abstract')
  }

  get warnings() {
    return this.#warnings
  }

  inputs() {
    return this.memo('inputs', () => {
      const model = standardModelOf(this.project.cbm)
      if (!model) throw new Error(`${this.constructor.name} needs a Standard 1.0 file (cbm.standard is missing)`)
      return new StandardInputs(model, this.years)
    })
  }

  payroll() {
    return this.memo('payroll', () => new StandardPayroll(this.inputs()))
  }

  depreciation() {
    return this.memo('depreciation', () => new StandardDepreciation(this.inputs(), { warnings: this.#warnings }))
  }

  /** Σ volume × price × revenue factor of every Demand product (prices carried forward with inflation). */
  productRevenue() {
    return this.memo('productRevenue', () => {
      const inputs = this.inputs()
      const factor = inputs.revenueFactor()
      const lines = inputs.model.demand.products.map((product) => {
        const price = inputs.carriedForward(product.price)
        return {
          key: product.key,
          name: product.name,
          price: price.map((value, year) => value * factor.at(year)),
          volume: YearSeries.of(this.years, (year) => product.volume?.[year] ?? 0),
          revenue: price.map((value, year) => value * (product.volume?.[year] ?? 0) * factor.at(year)),
        }
      })
      return {
        lines,
        volume: YearSeries.of(this.years, (year) => lines.reduce((sum, line) => sum + line.volume.at(year), 0)),
        revenue: YearSeries.of(this.years, (year) => lines.reduce((sum, line) => sum + line.revenue.at(year), 0)),
      }
    })
  }

  /** Demand › Other income rows (pesos per year, prorated). */
  otherIncome() {
    return this.memo('otherIncome', () => {
      const inputs = this.inputs()
      const factor = inputs.operatingFactor()
      const rows = inputs.model.demand.otherIncome
      return YearSeries.of(this.years, (year) =>
        rows.reduce((sum, row) => sum + (row.byYear?.[year] ?? 0), 0) * factor.at(year),
      )
    })
  }

  /** `rate(t) × max(base(t), 0)` - a loss year pays nothing. */
  static positivePart(base, rate) {
    return base.map((value, year) => Math.max(value, 0) * (rate(year) ?? 0))
  }
}
