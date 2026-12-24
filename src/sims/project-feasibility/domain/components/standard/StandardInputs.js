import { normalizeLabel, toNumberOrUndefined } from '../../../parse/cells.js'
import { PREMISE_KEYS } from '../../readers/standard/standardSections.js'
import { YearSeries } from '../../YearSeries.js'

const num = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : undefined)

/**
 * Calculation view over the sections of a Standard 1.0 file
 * (`standardModel(sheets)`): the years, the calendar (operating factor,
 * inflation and salary indexes) and lookups by key. Every family model of the
 * Standard engine reads its inputs through this class, never the raw tables.
 *
 * A blank yearly cell is `null` in the sections; here it reads as
 * `undefined`, so each caller decides its own fallback explicitly.
 */
export class StandardInputs {
  #model
  #years

  /** @param {ReturnType<import('../../readers/standard/standardModel.js').standardModel>} model */
  constructor(model, years) {
    this.#model = model
    this.#years = [...years]
  }

  get model() {
    return this.#model
  }

  get years() {
    return [...this.#years]
  }

  get general() {
    return this.#model.general
  }

  get industry() {
    return this.#model.industry
  }

  // --- lookups -------------------------------------------------------------

  /** PREMISES row by semantic name (PREMISE_KEYS) or by its Standard key. */
  premise(name) {
    const key = PREMISE_KEYS[name] ?? name
    return this.#model.premises.series[key]?.byYear ?? {}
  }

  premiseAt(name, year) {
    return num(this.premise(name)[year])
  }

  industrySeries(key) {
    return this.#model.industry.series[key]?.byYear ?? {}
  }

  industryAt(key, year) {
    return num(this.industrySeries(key)[year])
  }

  industryValue(key) {
    const value = this.#model.industry.parameters[key]?.value
    return toNumberOrUndefined(value) ?? value ?? undefined
  }

  /** An Industry list table by (a fragment of) its title. */
  industryList(fragment) {
    const wanted = normalizeLabel(fragment)
    const title = Object.keys(this.#model.industry.lists).find((candidate) => normalizeLabel(candidate).includes(wanted))
    return title ? this.#model.industry.lists[title] : []
  }

  // --- calendar ------------------------------------------------------------

  get firstOperatingYear() {
    return this.general.firstOperatingYear ?? this.#years[0]
  }

  /**
   * Share of each year in operation: 0 before General › first_operating_year,
   * (13 - start month) / 12 in it, 1 after (Operaciones "operating_factor").
   */
  operatingFactor() {
    const first = this.firstOperatingYear
    const startMonth = this.general.operationsStartMonth ?? 1
    return YearSeries.of(this.#years, (year) => {
      if (year < first) return 0
      if (year === first) return (13 - startMonth) / 12
      return 1
    })
  }

  /**
   * Share of each year's VOLUME sold: like operatingFactor, but the first
   * operating year sums Demand › Monthly seasonality from the start month
   * (Agribusiness: "year 1 is prorated from October with the monthly
   * seasonality"). No seasonality entered = operatingFactor.
   */
  revenueFactor() {
    const shares = this.#model.demand.seasonality.map((month) => num(month.share) ?? 0)
    const total = shares.reduce((sum, share) => sum + share, 0)
    if (shares.length !== 12 || total <= 0) return this.operatingFactor()
    const first = this.firstOperatingYear
    const startMonth = this.general.operationsStartMonth ?? 1
    const firstYearShare = shares.slice(startMonth - 1).reduce((sum, share) => sum + share, 0) / total
    return YearSeries.of(this.#years, (year) => {
      if (year < first) return 0
      if (year === first) return firstYearShare
      return 1
    })
  }

  inflation(year) {
    return this.premiseAt('inflationMx', year) ?? 0
  }

  /** Cumulative inflation index, year 1 = 1. */
  inflationIndex() {
    let index = 1
    return YearSeries.of(this.#years, (year, i) => {
      if (i > 0) index *= 1 + this.inflation(year)
      return index
    })
  }

  /**
   * Salary index, year 1 = 1, then × (1 + annual salary increase) from year
   * 2 (op_14). A blank increase = that year's inflation + real increase.
   */
  salaryIndex() {
    let index = 1
    return YearSeries.of(this.#years, (year, i) => {
      if (i > 0) {
        const increase =
          this.premiseAt('salaryIncrease', year) ??
          this.inflation(year) + (this.premiseAt('real_salary_increase', year) ?? 0)
        index *= 1 + increase
      }
      return index
    })
  }

  /**
   * A yearly input where a blank year = previous year × (1 + inflation)
   * (the rule Expenses and price tables state). Blank first year = 0.
   */
  carriedForward(byYear) {
    let previous = 0
    return YearSeries.of(this.#years, (year, i) => {
      const given = num(byYear?.[year])
      previous = given ?? (i === 0 ? 0 : previous * (1 + this.inflation(year)))
      return previous
    })
  }
}

export { num }
