import {
  areCostsNumeric,
  computeNetSales,
  computeRawMaterialCost,
  computeIndirectMaterialCosts,
  buildCostOfSalesTable,
  computeOperatingExpenses,
  computeOperatingProfit,
  computeIncomeBeforeTaxes,
  computeTaxes,
  computeNetIncome,
  computeCumulativeInvestment,
  computeFinancingAmount,
  sumSalariesByCategory,
  computeAdminExpenses as computeMonthlyServicesExpense,
} from '@/utils/dashboard/costCalculations'
import { computeAdminExpenses as computeAnnualServicesExpense } from '@/utils/dashboard/computeAdminExpenses.js'
import { assetsCapexInYear, sumAssetsAcquisitionCost } from '@/utils/dashboard/assetSchedule.js'
import { Payroll } from '../components/Payroll.js'
import { DepreciationSchedule } from '../components/DepreciationSchedule.js'
import { Amortization } from '../components/Amortization.js'
import { Evaluation } from '../components/Evaluation.js'
import {
  ENTRADA_ROWS,
  baseEntradaValue,
  extraAssetCategories,
  outflowRows,
  outflowBaseValue,
} from '../statements/cashFlowRows.js'
import { projectPurchaseOrders } from '../../demand/projectPurchaseOrders.js'
import { BusinessFamily } from '../Project.js'
import { FeasibilityModel, zeros } from './FeasibilityModel.js'
import { Logger } from '../../utils/logger.js'

const logger = new Logger('ManufacturingModel')

/** Civil works (machinery installation) = 35% of the machinery bought (Egresos). */
const CIVIL_WORKS_RATE = 0.35

/**
 * Manufacturing (the Novus template): one product, sold per purchase order
 * (CO), built from a BOM, at a quality yield. Income Statement, Cash Flow,
 * Balance Sheet and Evaluation from the Novus CBM fields.
 *
 * - Volume: the COs sheet's yearly totals where given, else the year-zero
 *   base grown by Premisas "Demanda anual" (demand/projectPurchaseOrders.js).
 * - Price and material cost per unit: year-zero values compounded by each
 *   year's national inflation (Ingresos!C23 = B23 * (1 + Premisas!C12)).
 * - Quality yield: Capacidad's own per-year row.
 *
 * What a subclass (TransformativeModel) changes is a hook:
 *
 * - `production()`: units, quality yield, price and material cost per year.
 * - `civilWorksRate`: civil works as a share of the machinery bought.
 * - `indirectMaterials(premises, netSales)`: the cost of sales overhead line.
 *
 * Results keep the exact legacy shapes (`{ [year]: value }` maps, row arrays)
 * because the React tables and the worker read them as is. They are not
 * `Statement`s yet (technical-debt.md "Manufacturing statements").
 */
export class ManufacturingModel extends FeasibilityModel {
  // --- hooks (business family) ---------------------------------------------

  get civilWorksRate() {
    return CIVIL_WORKS_RATE
  }

  /** Cost of sales "Indirect materials" per year: Premisas indirect cost % × net sales. */
  indirectMaterials(premises, netSales) {
    return computeIndirectMaterialCosts(premises, netSales)
  }

  /** @returns {{ purchaseOrders, qualityYield, materialCostPerUnit, salesPricePerUnit }} */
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

  // --- components -------------------------------------------------------------

  payroll() {
    return this.memo('payroll', () => new Payroll(this.project))
  }

  depreciation(years = this.years) {
    return this.memo(`depreciation:${years}`, () => new DepreciationSchedule(this.project, years))
  }

  operatingInputs(years = this.years) {
    return this.memo(`operatingInputs:${years}`, () => this.project.operatingInputs(years))
  }

  /** `cbmToCostTableInputs()`: employees, production and the premises the Cost Table reads. */
  costTableInputs() {
    return this.memo('costTableInputs', () => {
      const raw = this.project.premises.raw
      const indirectProductPercentage = {}
      this.years.forEach((year, index) => {
        indirectProductPercentage[year] = raw.indirectProductCostPct?.[index]
      })
      return {
        employees: this.payroll().employees,
        production: this.production(),
        premises: {
          startingMoney: typeof raw.startingMoney === 'number' ? raw.startingMoney : 0,
          indirectProductPercentage,
        },
      }
    })
  }

  /** Services (Servicios) per year: monthly sum × 12, compounded by inflation. */
  servicesExpense() {
    return this.memo('servicesExpense', () => computeAnnualServicesExpense(this.project.cbm))
  }

  /**
   * Services the Outflows/Investment way: MONTHLY sum × (1 + inflation[t])^t
   * (see technical-debt.md - never annualized). Kept as is.
   */
  monthlyServicesExpense() {
    return this.memo('monthlyServicesExpense', () => computeMonthlyServicesExpense(this.project.cbm))
  }

  // --- financing -----------------------------------------------------------

  /**
   * RF-56: one loan at year zero = year-zero assets + machinery + civil works +
   * a year of salaries and services, amortized straight-line over
   * `financingPeriods` months at the year-zero leading rate.
   */
  financing(years = this.years) {
    return this.memo(`financing:${years}`, () => {
      const opex = this.operatingInputs(years)
      const salariesTotal = this.payroll().annualBaseTotal()
      const administrativeExpenses = this.servicesExpense()
      const investment = computeCumulativeInvestment(
        [opex.assets.buildings, opex.assets.transport, opex.assets.compute],
        years,
      )

      const machineAcquisition = opex.machines.reduce(
        (sum, machine) => sum + (machine.acquisitionByYear[years[0]] || 0),
        0,
      )
      const machineryPurchase = {}
      years.forEach((year, index) => {
        machineryPurchase[year] = index === 0 ? machineAcquisition : 0
      })
      const civilWorks = {}
      Object.entries(machineryPurchase).forEach(([year, value]) => {
        civilWorks[year] = value * this.civilWorksRate
      })

      const financingAmount = computeFinancingAmount(
        investment,
        salariesTotal,
        administrativeExpenses,
        machineryPurchase,
        civilWorks,
        years[0],
      )
      const { financialExpensesByYear, creditPaymentByYear, pendingPrincipalByYear } = Amortization.fixedRate(
        financingAmount,
        opex.financingPeriods,
        opex.nationalLeadingRate[years[0]],
        years,
      )
      return {
        financingAmount,
        financialExpensesByYear,
        creditPaymentByYear,
        pendingPrincipalByYear,
        machineryPurchase,
        civilWorks,
      }
    })
  }

  /**
   * Initial investment (Outflows "Investment" table, Working Capital, the
   * Outflows loan): each asset's one-time cost in its acquisition year, by
   * category, + civil works + a year of services and salaries.
   */
  initialInvestment() {
    return this.memo('initialInvestment', () => {
      const { employees, production } = this.costTableInputs()
      const years = Object.keys(production.purchaseOrders ?? {}).map(Number)
      const { assets, machines } = this.operatingInputs(years)

      const assetCosts = {}
      Object.entries(assets).forEach(([category, items]) => {
        assetCosts[category] = sumAssetsAcquisitionCost(items, years)
      })
      if (machines) assetCosts.machines = sumAssetsAcquisitionCost(machines, years)

      const civilWork = assetCosts.machines * this.civilWorksRate
      const totalAssetCosts = Object.values(assetCosts).reduce((sum, value) => sum + value, 0)
      const employeeExpenses =
        Object.values(this.monthlyServicesExpense())[0] * 12 +
        Object.values(sumSalariesByCategory(employees)).reduce((sum, value) => sum + value, 0)

      return {
        investment: { ...assetCosts, employeeExpenses, civilWork },
        total: civilWork + totalAssetCosts + employeeExpenses,
      }
    })
  }

  /** Outflows "Amortization / Interests": the initial investment at each year's leading rate. */
  outflowsLoan() {
    return this.memo('outflowsLoan', () => {
      const cbm = this.project.cbm
      return Amortization.yearlyRates(
        this.initialInvestment().total,
        cbm.timeline.financingPeriods,
        cbm.premises.nationalLeadingRate,
      )
    })
  }

  /**
   * Outflows "Production costs": raw material, payroll per CO and the
   * (monthly) services, per year. `total` = their sum.
   */
  productionCosts() {
    return this.memo('productionCosts', () => {
      const inputs = this.costTableInputs()
      const costRawMaterials = computeRawMaterialCost(inputs.production)
      const workForce = this.payroll().perPurchaseOrder(inputs.production)
      const adminExpenses = this.monthlyServicesExpense()
      const total = {}
      Object.keys(costRawMaterials).forEach((year) => {
        total[year] =
          costRawMaterials[year] +
          adminExpenses[year] +
          Object.values(workForce[year]).reduce((sum, value) => sum + value, 0)
      })
      return { costRawMaterials, workForce, adminExpenses, total }
    })
  }

  /**
   * Legacy `computeSales`: CO × the year's raw-material COST (not the sale
   * price). Only the unused legacy computeFlow reads it; kept for parity.
   */
  salesAtMaterialCost() {
    return this.memo('salesAtMaterialCost', () => {
      const { production } = this.costTableInputs()
      const { costRawMaterials } = this.productionCosts()
      const saleIncome = {}
      Object.entries(production.purchaseOrders).forEach(([year, orders]) => {
        saleIncome[year] = orders * costRawMaterials[year]
      })
      return saleIncome
    })
  }

  // --- income statement -------------------------------------------------------

  /**
   * RF-50..57: cost of sales, operating expenses, financing and taxes per
   * year. `{ costOfSalesByYear: rows[], unclassifiedEmployees }`, or `{ error }`.
   */
  incomeStatement() {
    return this.memo('incomeStatement', () => {
      const { employees, production, premises } = this.costTableInputs()
      if (employees.length === 0) {
        logger.warn('incomeStatement: no registered employees')
        return { error: 'This project has no registered employees.' }
      }
      if (!areCostsNumeric(employees, production)) {
        logger.warn('incomeStatement: non-numeric data in employees or production', { employees, production })
        return { error: 'This project has non-numeric data in employees or production.' }
      }
      const years = Object.keys(production.purchaseOrders).map(Number)
      if (years.length === 0) {
        logger.warn('incomeStatement: no year-zero record')
        return { error: 'This project has no year-zero record.' }
      }

      const payroll = this.payroll()
      const salariesByYear = payroll.byYear(years)
      const byClass = (key) => Object.fromEntries(years.map((year) => [year, salariesByYear[year][key]]))
      const MODByYear = byClass('MOD')
      const MOIndirectaByYear = byClass('MOIndirecta')
      const IngenieriaByYear = byClass('Ingenieria')
      const AdministrativeByYear = byClass('Administrative')

      const MP = computeRawMaterialCost(production)
      const netSales = computeNetSales(production)
      const indirectMaterials = this.indirectMaterials(premises, netSales)
      const costOfSalesByYear = buildCostOfSalesTable(years, {
        MP,
        MOD: MODByYear,
        MOIndirecta: MOIndirectaByYear,
        Ingenieria: IngenieriaByYear,
        indirectMaterials,
        netSales,
      })

      const opex = this.operatingInputs(years)
      const depreciationTotal = this.depreciation(years).annualTotal()
      // Sales Expenses are manual (Operating Expenses / Cash Outflows tables).
      const administrativeExpenses = this.servicesExpense()
      const operatingExpenses = computeOperatingExpenses(
        administrativeExpenses,
        AdministrativeByYear,
        depreciationTotal,
        {},
        years,
      )

      const {
        financingAmount,
        financialExpensesByYear: financialExpenses,
        creditPaymentByYear: creditPayment,
        machineryPurchase,
        civilWorks,
      } = this.financing(years)

      const incomeBeforeTaxes = {}
      costOfSalesByYear.forEach((row) => {
        const operatingProfit = computeOperatingProfit(row.grossProfit, operatingExpenses[row.year])
        // "Financial Income" has no source field: base 0, override only.
        incomeBeforeTaxes[row.year] = computeIncomeBeforeTaxes(
          operatingProfit,
          financialExpenses[row.year],
          creditPayment[row.year],
          0,
        )
      })
      const taxes = this.taxes(incomeBeforeTaxes, opex, years)

      const rows = costOfSalesByYear.map((row) => ({
        ...row,
        administrativeExpenses: administrativeExpenses[row.year],
        civilWorks: civilWorks[row.year],
        administrativeSalary: AdministrativeByYear[row.year],
        // The loan principal comes in once, at origination (years[0]).
        financingAmount: row.year === years[0] ? financingAmount : 0,
        depreciation: depreciationTotal[row.year],
        machineryPurchase: machineryPurchase[row.year],
        salesExpenses: 0,
        operatingExpenses: operatingExpenses[row.year],
        operatingProfit: computeOperatingProfit(row.grossProfit, operatingExpenses[row.year]),
        financialExpenses: financialExpenses[row.year],
        creditPayment: creditPayment[row.year],
        financialIncome: 0,
        incomeBeforeTaxes: incomeBeforeTaxes[row.year],
        isr: taxes[row.year].isr,
        ptu: taxes[row.year].ptu,
        netIncome: computeNetIncome(incomeBeforeTaxes[row.year], taxes[row.year].total),
      }))

      return { costOfSalesByYear: rows, unclassifiedEmployees: payroll.unclassified() }
    })
  }

  /** RF-57: ISR + PTU on income before taxes; a loss year pays nothing. */
  taxes(incomeBeforeTaxes, opex, years) {
    return computeTaxes(incomeBeforeTaxes, opex.isr, opex.ptu, years)
  }

  // --- cash flow ---------------------------------------------------------

  /**
   * RF-63: cash spent on assets in each year - only in an asset's acquisition
   * year, never its repeated book value.
   */
  capex(years = this.years) {
    return this.memo(`capex:${years}`, () => {
      const opex = this.operatingInputs(years)
      const categories = this.project.assetCategories
      const extraCategories = extraAssetCategories(categories)
      const extraAssetsByCategory = Object.fromEntries(
        extraCategories.map((category) => [category, this.project.mapAssets(categories[category], years)]),
      )
      const capexByYear = {}
      years.forEach((year) => {
        const extra = {}
        extraCategories.forEach((category) => {
          extra[category] = assetsCapexInYear(extraAssetsByCategory[category], year, years)
        })
        capexByYear[year] = {
          machinery: assetsCapexInYear(opex.machines, year, years),
          buildings: assetsCapexInYear(opex.assets.buildings, year, years),
          compute: assetsCapexInYear(opex.assets.compute, year, years),
          transport: assetsCapexInYear(opex.assets.transport, year, years),
          extra,
        }
      })
      return capexByYear
    })
  }

  outflowRows() {
    return outflowRows(this.project.assetCategories)
  }

  /**
   * Running cash balance: beginning[y] = previous year's (inflows - outflows),
   * chained from Premisas' opening cash. Base values only (no user overrides).
   */
  cashBalance() {
    return this.memo('cashBalance', () => {
      const result = this.incomeStatement()
      if (result.error) {
        logger.warn('cashBalance: income statement errored', { error: result.error })
        return { saldoInicialByYear: {}, endingBalanceByYear: {}, years: [] }
      }
      const rowByYear = Object.fromEntries(result.costOfSalesByYear.map((row) => [row.year, row]))
      const years = result.costOfSalesByYear.map((row) => row.year)
      const capexByYear = this.capex(years)
      const rows = this.outflowRows()
      const openingCash = this.project.premises.startingMoney

      const net = (year, saldoInicial) => {
        const totalEntradas = ENTRADA_ROWS.reduce(
          (sum, row) => sum + (row.key === 'saldoInicial' ? saldoInicial : baseEntradaValue(row.key, year, rowByYear)),
          0,
        )
        const totalSalidas = rows.reduce(
          (sum, row) => sum + outflowBaseValue(row.key, year, rowByYear, capexByYear),
          0,
        )
        return totalEntradas - totalSalidas
      }

      const saldoInicialByYear = {}
      years.forEach((year, index) => {
        saldoInicialByYear[year] = index === 0
          ? openingCash
          : net(years[index - 1], saldoInicialByYear[years[index - 1]])
      })
      const endingBalanceByYear = {}
      years.forEach((year) => {
        endingBalanceByYear[year] = net(year, saldoInicialByYear[year])
      })
      return { saldoInicialByYear, endingBalanceByYear, years }
    })
  }

  // --- balance sheet -------------------------------------------------------

  /**
   * Current actives: cash = year-end balance. Inventory, deposits and stocks
   * have no Excel source - zeros, plus the 2,000,000 stocks placeholder at
   * year zero (× currencyRate, so a currency switch keeps it consistent).
   */
  currentActives() {
    return this.memo('currentActives', () => {
      const years = this.project.cbm.timeline.years
      const { endingBalanceByYear } = this.cashBalance()
      const cashAndBank = Object.fromEntries(years.map((year) => [year, endingBalanceByYear[year] ?? 0]))
      const inventary = zeros(years)
      const deposits = zeros(years)
      const stocks = zeros(years)
      stocks[years[0]] = 2000000 * this.project.general.currencyRate
      const total = Object.fromEntries(years.map((year) => [
        year,
        cashAndBank[year] + inventary[year] + deposits[year] + stocks[year],
      ]))
      return { cashAndBank, inventary, deposits, stocks, total }
    })
  }

  /** Deferred actives (insurance) have no source field: zeros, override only. */
  deferredActives() {
    const years = this.project.cbm.timeline.years
    const seguros = zeros(years)
    const pagoSeguros = zeros(years)
    const total = Object.fromEntries(years.map((year) => [year, seguros[year] + pagoSeguros[year]]))
    return { seguros, pagoSeguros, total }
  }

  actives() {
    return this.memo('actives', () => {
      const years = this.project.cbm.timeline.years
      const schedule = this.depreciation(years)
      return {
        currentActives: this.currentActives(),
        investment: this.initialInvestment().investment,
        fixedAssetsByCategory: schedule.byCategory(),
        fixedAssets: schedule.totals(),
        deferedActives: this.deferredActives(),
      }
    })
  }

  /** Long-term passives = the RF-56 loan's pending principal + that year's interest. */
  passives() {
    return this.memo('passives', () => {
      const years = this.project.cbm.timeline.years
      const { financialExpensesByYear, pendingPrincipalByYear } = this.financing(years)

      const longTermPassives = {}
      years.forEach((year) => {
        const pending = pendingPrincipalByYear[year]
        const interestsPayment = financialExpensesByYear[year] || 0
        longTermPassives[year] = pending !== null && pending >= 0
          ? { currentCapital: pending, interestsPayment }
          : { currentCapital: null, interestsPayment: null }
      })
      const currentPassives = Object.fromEntries(years.map((year) => [year, {}]))
      const totalPassives = {}
      Object.entries(longTermPassives).forEach(([year, object]) => {
        totalPassives[year] =
          Object.values(object).reduce((a, c) => a + c, 0) +
          Object.values(currentPassives[year]).reduce((a, c) => a + c, 0)
      })
      return { longTermPassives, currentPassives, totalPassives }
    })
  }

  // --- evaluation ----------------------------------------------------------

  evaluation() {
    return this.memo('evaluation', () => new Evaluation(this.cashBalance().endingBalanceByYear))
  }
}

FeasibilityModel.register(BusinessFamily.MANUFACTURING, ManufacturingModel)
