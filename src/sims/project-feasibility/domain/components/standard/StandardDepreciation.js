import { normalizeLabel } from '../../../parse/cells.js'
import { YearSeries } from '../../YearSeries.js'
import { num } from './StandardInputs.js'

/**
 * Straight-line depreciation the Standard way (op_19):
 *
 * - Purchases = Investment › Capital expenditure plan (amount per year) +
 *   Investment › Fixed assets (quantity × unit cost in its purchase year), by
 *   asset class.
 * - Each purchase keeps the rate of its class in its purchase year
 *   (PREMISES › Depreciation rates), a full year from its first year, and
 *   stops when the accumulated depreciation reaches its cost.
 * - `startYearOf(assetClass, purchaseYear)` lets a family delay the first
 *   year (Real Estate: buildings from the operation start).
 * - `depreciatesIn(assetClass, year)` lets a family pause a class in some
 *   years (Real Estate Sale: buildings and equipment stop after the close).
 */
export class StandardDepreciation {
  #inputs
  #purchases
  #rates

  /** @param {import('./StandardInputs.js').StandardInputs} inputs */
  constructor(
    inputs,
    {
      startYearOf = (_, purchaseYear) => purchaseYear,
      depreciatesIn = () => true,
      keep = () => true,
      extraPurchases = [],
      warnings = [],
    } = {},
  ) {
    this.#inputs = inputs
    const years = inputs.years
    const model = inputs.model
    this.#rates = Object.fromEntries(
      Object.entries(model.premises.depreciationRates ?? {}).map(([label, byYear]) => [normalizeLabel(label), byYear]),
    )

    const purchases = []
    for (const line of model.capex ?? []) {
      for (const year of years) {
        const amount = num(line.byYear?.[year])
        if (amount) purchases.push({ item: line.item, assetClass: line.assetClass, year, amount })
      }
    }
    for (const asset of model.fixedAssets ?? []) {
      const amount = num(asset.totalAmount) ?? (num(asset.quantity) ?? 1) * (num(asset.unitCost) ?? 0)
      if (!amount || !asset.purchaseYear) continue
      purchases.push({ item: asset.description, assetClass: asset.assetClass, year: asset.purchaseYear, amount })
    }
    purchases.push(...extraPurchases)

    this.#purchases = purchases.filter((purchase) => keep(purchase.assetClass)).map((purchase) => {
      const rates = this.#rates[normalizeLabel(purchase.assetClass)]
      if (!rates && purchase.amount) {
        warnings.push(`Investment › ${purchase.item}: asset class "${purchase.assetClass ?? ''}" has no depreciation rate; it is not depreciated`)
      }
      const rate = num(rates?.[purchase.year]) ?? 0
      const start = startYearOf(purchase.assetClass, purchase.year)
      let accumulated = 0
      const depreciation = YearSeries.of(years, (year) => {
        if (year < start || !depreciatesIn(purchase.assetClass, year)) return 0
        const value = Math.min(purchase.amount * rate, purchase.amount - accumulated)
        accumulated += value
        return value
      })
      return { ...purchase, rate, depreciation }
    })
  }

  get purchases() {
    return this.#purchases
  }

  #sum(selected, pick) {
    return YearSeries.of(this.#inputs.years, (year) => selected.reduce((sum, purchase) => sum + pick(purchase, year), 0))
  }

  #select(assetClass) {
    if (assetClass === undefined) return this.#purchases
    const wanted = normalizeLabel(assetClass)
    return this.#purchases.filter((purchase) => normalizeLabel(purchase.assetClass) === wanted)
  }

  /** Annual depreciation (one asset class, or all). */
  annual(assetClass) {
    return this.#sum(this.#select(assetClass), (purchase, year) => purchase.depreciation.at(year))
  }

  /** Cash spent on assets in each year (one asset class, or all). */
  capex(assetClass) {
    return this.#sum(this.#select(assetClass), (purchase, year) => (purchase.year === year ? purchase.amount : 0))
  }

  /** Gross fixed assets at year end. */
  gross(assetClass) {
    return this.#sum(this.#select(assetClass), (purchase, year) => (purchase.year <= year ? purchase.amount : 0))
  }

  accumulated(assetClass) {
    let total = 0
    return this.annual(assetClass).map((value) => (total += value))
  }

  assetClasses() {
    return [...new Set(this.#purchases.map((purchase) => purchase.assetClass))]
  }
}
