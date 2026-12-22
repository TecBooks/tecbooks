import { projectPurchaseOrders } from '../../demand/projectPurchaseOrders.js'
import { BusinessFamily } from '../Project.js'
import { FeasibilityModel } from './FeasibilityModel.js'

/** Civil works (machinery installation) = 35% of the machinery bought (Egresos). */
const CIVIL_WORKS_RATE = 0.35

/**
 * Manufacturing (the Novus template): one product, sold per purchase order
 * (CO), built from a BOM, at a quality yield.
 *
 * - Volume: the COs sheet's yearly totals where given, else the year-zero
 *   base grown by Premisas "Demanda anual" (demand/projectPurchaseOrders.js).
 * - Price and material cost per unit: year-zero values compounded by each
 *   year's national inflation (Ingresos!C23 = B23 * (1 + Premisas!C12)).
 * - Quality yield: Capacidad's own per-year row.
 *
 * TransformativeModel (future) extends this class.
 */
export class ManufacturingModel extends FeasibilityModel {
  get civilWorksRate() {
    return CIVIL_WORKS_RATE
  }

  production() {
    return this.memo('production', () => {
      const project = this.project
      const years = this.years
      const demand = project.demand
      const yearZeroYear = demand.yearZeroYear
      if (yearZeroYear === undefined) {
        return {
          purchaseOrders: {},
          qualityYield: {},
          materialCostPerUnit: project.derivedBase.bomMaterialCost ?? 0,
          salesPricePerUnit: {},
        }
      }

      const purchaseOrders = projectPurchaseOrders({
        years,
        yearZeroYear,
        yearZeroTotal: demand.yearZeroTotal,
        yearZeroOrders: demand.yearZeroOrders,
        monthShares: demand.monthShares,
        history: demand.history,
        demandGrowth: project.premises.demandGrowth,
      })
      // A total the COs sheet gives for a year wins over the projection. Only
      // years inside the horizon (a total past it would add a year with no
      // premises behind it).
      for (const { year, total } of demand.yearlyTotals ?? []) {
        if (years.includes(year) && total !== undefined) purchaseOrders[year] = total
      }

      const inflation = project.premises.raw.nationalInflation ?? []
      return {
        purchaseOrders,
        qualityYield: this.#qualityYield(yearZeroYear),
        materialCostPerUnit: this.#inflated(yearZeroYear, project.derivedBase.bomMaterialCost, inflation),
        salesPricePerUnit: this.#inflated(yearZeroYear, project.bom.salePrice, inflation),
      }
    })
  }

  #qualityYield(yearZeroYear) {
    const series = this.project.capacity.line?.qualityYield
    const qualityYield = {}
    this.years.forEach((year, index) => {
      if (year < yearZeroYear) return
      qualityYield[year] = series?.[index]
    })
    return qualityYield
  }

  /** Year-zero value, then value[y] = value[y-1] * (1 + inflation[y]). */
  #inflated(yearZeroYear, yearZeroValue, inflationByIndex) {
    const byYear = {}
    let previous = yearZeroValue
    this.years.forEach((year, index) => {
      if (year < yearZeroYear) return
      if (year === yearZeroYear) {
        byYear[year] = yearZeroValue
        return
      }
      previous = previous * (1 + (inflationByIndex[index] ?? 0))
      byYear[year] = previous
    })
    return byYear
  }
}

FeasibilityModel.register(BusinessFamily.MANUFACTURING, ManufacturingModel)
