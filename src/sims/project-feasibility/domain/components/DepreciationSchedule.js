import { computeAssetDepreciation, computeCumulativeInvestment } from '@/utils/dashboard/costCalculations'
import { assetValueInYear } from '@/utils/dashboard/assetSchedule.js'
import { AssetClass, assetClassOf, normalizeCategoryLabel } from '../Project.js'
import { YearSeries } from '../YearSeries.js'

/** Premisas depreciation field of each known asset class. */
const RATE_FIELD_BY_CLASS = {
  [AssetClass.TRANSPORT]: 'depreciationTransport',
  [AssetClass.BUILDINGS]: 'depreciationBuildings',
  [AssetClass.COMPUTE]: 'depreciationCompute',
  [AssetClass.MACHINERY]: 'depreciationMachinery',
}

function rateFieldForCategory(category) {
  return RATE_FIELD_BY_CLASS[assetClassOf(category)] ?? null
}

/**
 * Balance Sheet > Fixed Assets and the Income Statement's depreciation: gross
 * value, annual and accumulated depreciation per asset, per category and total.
 *
 * Every Inversion category is included (dynamic, not just the 4 known ones),
 * plus machinery resolved once by `Project.machinery()`. Depreciation is per
 * ITEM: the item's own Premisas rate ("Porcentaje Depreciacion Vaca") wins,
 * else its category's fixed field, else a generic row named like the category,
 * else 0%.
 */
export class DepreciationSchedule {
  #project
  #years
  #byCategory

  /** @param {import('../Project.js').Project} project */
  constructor(project, years = project.years) {
    this.#project = project
    this.#years = years
  }

  /** Premisas `depreciationByCategory` row matching a label (exact first, then substring). */
  #genericRateSeries(label) {
    const depreciationByCategory = this.#project.premises.depreciationByCategory
    const normalizedLabel = normalizeCategoryLabel(label)
    const keys = Object.keys(depreciationByCategory)
    const matchKey = keys.find((key) => normalizeCategoryLabel(key) === normalizedLabel)
      ?? keys.find((key) => (
        normalizedLabel.includes(normalizeCategoryLabel(key)) || normalizeCategoryLabel(key).includes(normalizedLabel)
      ))
    return matchKey ? depreciationByCategory[matchKey] : null
  }

  #rateSeriesForCategory(category) {
    const field = rateFieldForCategory(category)
    return field ? this.#project.premises.raw[field] : this.#genericRateSeries(category)
  }

  #rateSeriesForItem(category, itemName) {
    return this.#genericRateSeries(itemName) ?? this.#rateSeriesForCategory(category)
  }

  #categories() {
    const categories = { ...this.#project.assetCategories }
    const machinery = this.#project.machinery()
    if (machinery) categories[machinery.label] = machinery.assets
    return categories
  }

  #item(category, asset) {
    const years = this.#years
    const rateSeries = this.#rateSeriesForItem(category, asset.name)
    const rateByYear = rateSeries
      ? YearSeries.fromIndexed(rateSeries, years, this.#project.startYear, 0).toMap()
      : Object.fromEntries(years.map((year) => [year, 0]))

    const cumulativeByYear = {}
    for (const year of years) cumulativeByYear[year] = assetValueInYear(asset, year)

    const annualDepreciationByYear = computeAssetDepreciation([asset], rateByYear, years)

    let accumulated = 0
    const accumulatedDepreciationByYear = {}
    for (const year of years) {
      accumulated += annualDepreciationByYear[year] || 0
      accumulatedDepreciationByYear[year] = accumulated
    }
    return { name: asset.name, cumulativeByYear, annualDepreciationByYear, accumulatedDepreciationByYear }
  }

  /** `{ [category]: { rows: [{ year, grossValue, annualDepreciation, accumulatedDepreciation, netValue }], items } }`. */
  byCategory() {
    if (this.#byCategory) return this.#byCategory
    const years = this.#years
    const result = {}
    for (const [category, rawAssets] of Object.entries(this.#categories())) {
      const assets = this.#project.mapAssets(rawAssets, years)
      const items = assets.map((asset) => this.#item(category, asset))
      const grossByYear = computeCumulativeInvestment([assets], years)

      let accumulatedDepreciation = 0
      const rows = years.map((year) => {
        const annualDepreciation = items.reduce((sum, item) => sum + (item.annualDepreciationByYear[year] || 0), 0)
        accumulatedDepreciation += annualDepreciation
        const grossValue = grossByYear[year] || 0
        return {
          year,
          grossValue,
          annualDepreciation,
          accumulatedDepreciation,
          netValue: grossValue - accumulatedDepreciation,
        }
      })
      result[category] = { rows, items }
    }
    this.#byCategory = result
    return result
  }

  /** Annual depreciation of every category, `{ [year]: amount }`. */
  annualTotal() {
    const byCategory = this.byCategory()
    const total = {}
    this.#years.forEach((year) => {
      total[year] = Object.values(byCategory).reduce((sum, { rows }) => {
        const row = rows.find((candidate) => candidate.year === year)
        return sum + (row?.annualDepreciation || 0)
      }, 0)
    })
    return total
  }

  /** Gross / accumulated / net across every category, one row per year. */
  totals() {
    return DepreciationSchedule.totalsOf(this.byCategory(), this.#years)
  }

  /** Same totals for any `byCategory()`-shaped input (Balance Sheet). */
  static totalsOf(byCategory, years) {
    return years.map((year) => {
      let grossValue = 0
      let accumulatedDepreciation = 0
      for (const { rows } of Object.values(byCategory)) {
        const row = rows.find((candidate) => candidate.year === year)
        grossValue += row?.grossValue || 0
        accumulatedDepreciation += row?.accumulatedDepreciation || 0
      }
      return { year, grossValue, accumulatedDepreciation, netValue: grossValue - accumulatedDepreciation }
    })
  }
}
