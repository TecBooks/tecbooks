import { normalizeLabel } from '../../parse/cells.js'
import { standardModelOf } from '../readers/standard/standardModel.js'
import { StandardInputs, num } from '../components/standard/StandardInputs.js'
import { PLANT_CALENDAR, calendarRow, processRouting } from '../components/standard/processRouting.js'
import { Statement } from '../statements/Statement.js'
import { YearSeries } from '../YearSeries.js'
import { BusinessFamily } from '../Project.js'
import { FeasibilityModel } from './FeasibilityModel.js'
import { ManufacturingModel } from './ManufacturingModel.js'

/** Overhead allocation base text (Industry › Overhead allocation bases) → routing driver. */
const ALLOCATION_BASES = [
  [/machine/, 'machineHours', 'Machine hours'],
  [/labou?r/, 'directLaborHours', 'Direct labor hours'],
  [/unit/, 'workOrders', 'Units produced'],
]

const positive = (value) => (num(value) > 0 ? value : undefined)

/**
 * Transformative Processes (calculo_poo.mmd: ManufacturingModel <|--
 * TransformativeModel). Same statements as Manufacturing (Novus tabs); only
 * the hooks change, read from the Standard tables (`cbm.standard.sheets`)
 * following the template's Operaciones sheet:
 *
 * - `production()`: units = Σ Demand volumes, price = per-year Demand price
 *   (volume-weighted), quality yield = Capacity row, material cost per unit =
 *   Σ quantity × unit cost ÷ yield (op_07) × cumulative inflation (op_08).
 * - `civilWorksRate`: Industry `civil_works_and_installation` (op_20).
 * - `indirectMaterials()`: manufacturing overhead absorbed (op_11/op_12) when
 *   Industry › Manufacturing overhead has amounts; else the Novus % rule.
 *
 * Its own operations, shown in the "Production Operations" tab:
 * `routing()` (op_02..op_06, op_09, op_10), `overhead()` (op_11/op_12) and
 * `operationsStatements()` (+ unit production cost, op_18).
 *
 * Monetary Standard values are × `general.currencyRate`, like the Novus fields.
 * `warnings` lists the inputs these operations could not use.
 */
export class TransformativeModel extends ManufacturingModel {
  #warnings = []

  get warnings() {
    this.routing()
    this.overhead()
    return [...new Set(this.#warnings)]
  }

  /** StandardInputs over the saved tables, or null (a Transformative CBM without them). */
  standardInputs() {
    return this.memo('standardInputs', () => {
      const model = standardModelOf(this.project.cbm)
      return model ? new StandardInputs(model, this.years) : null
    })
  }

  get #currencyRate() {
    return this.project.general.currencyRate ?? 1
  }

  // --- hooks -----------------------------------------------------------------

  get civilWorksRate() {
    const inputs = this.standardInputs()
    return inputs?.industryAt('civil_works_and_installation', this.years[0]) ?? super.civilWorksRate
  }

  production() {
    return this.memo('transformative:production', () => {
      const base = super.production()
      const inputs = this.standardInputs()
      if (!inputs) return base
      const products = this.#products(inputs)
      if (products.length === 0) return base

      const rate = this.#currencyRate
      const inflation = inputs.inflationIndex()
      const qualityRow = inputs.model.capacity.installed.quality_yield?.byYear ?? {}
      const purchaseOrders = {}
      const qualityYield = {}
      const salesPricePerUnit = {}
      const materialCostPerUnit = {}
      for (const year of Object.keys(base.purchaseOrders).map(Number)) {
        const volumes = products.map((product) => num(product.volume[year]))
        const given = volumes.some((volume) => volume !== undefined)
        const units = given ? volumes.reduce((sum, volume) => sum + (volume ?? 0), 0) : base.purchaseOrders[year]
        // Weights: each product's share of the units (the first product when none sold).
        const weights = units > 0 && given ? volumes.map((volume) => (volume ?? 0) / units) : products.map((_, i) => (i === 0 ? 1 : 0))
        const weighted = (valueOf) => products.reduce((sum, product, i) => sum + weights[i] * valueOf(product), 0)
        purchaseOrders[year] = units
        qualityYield[year] = num(qualityRow[year]) ?? base.qualityYield[year]
        salesPricePerUnit[year] = weighted((product) => product.price.at(year)) * rate
        materialCostPerUnit[year] = weighted((product) => product.materialPerUnit) * inflation.at(year) * rate
      }
      return { purchaseOrders, qualityYield, salesPricePerUnit, materialCostPerUnit }
    })
  }

  indirectMaterials(premises, netSales) {
    const overhead = this.overhead()
    if (!overhead?.entered) return super.indirectMaterials(premises, netSales)
    return Object.fromEntries(Object.keys(netSales).map((year) => [year, overhead.total.at(Number(year))]))
  }

  /** Demand products with their price series and BOM material cost per unit (op_07). */
  #products(inputs) {
    const { demand, bom } = inputs.model
    const products = demand.products.filter((product) => Object.values(product.volume).some((value) => num(value) !== undefined))
    return products.map((product) => {
      const name = normalizeLabel(product.name)
      const own = bom.items.filter((item) => normalizeLabel(item.product) === name)
      // One product: rows with no (or another) product name still belong to it.
      const items = own.length > 0 || products.length > 1 ? own : bom.items
      const materialPerUnit = items.reduce((sum, item) => {
        const quantity = num(item.quantityPerUnit) ?? 0
        const cost = num(item.unitCost) ?? 0
        const itemYield = positive(item.yield) ?? 1
        return sum + (quantity * cost) / itemYield
      }, 0)
      if (items.length === 0) this.#warnings.push(`Bill of Materials: no components for "${product.name}" - material cost 0`)
      return { ...product, price: inputs.carriedForward(product.price), materialPerUnit }
    })
  }

  // --- own operations ---------------------------------------------------------

  /**
   * Routing per year: effective time per process (op_03/op_04), the
   * bottleneck and the annual capacity it sets (op_05), utilization (op_06),
   * machine hours (op_09) and direct labor hours (op_10). One routing shared
   * by every product (Capacity › Processes).
   */
  routing() {
    return this.memo('routing', () => {
      const inputs = this.standardInputs()
      if (!inputs) return null
      const years = this.years
      const { installed } = inputs.model.capacity
      const production = this.production()
      const workOrders = YearSeries.of(years, (year) => {
        const orders = production.purchaseOrders[year] ?? 0
        const qualityYield = positive(production.qualityYield[year])
        return qualityYield ? orders / qualityYield : orders
      })

      const calendar = YearSeries.of(years, (year) =>
        PLANT_CALENDAR.reduce((product, [, label, pattern]) => {
          const value = num(calendarRow(installed, pattern)?.byYear?.[year])
          if (value === undefined) {
            this.#warnings.push(`Capacity › Installed capacity: ${label} is empty - annual capacity is not calculated`)
            return 0
          }
          return product * value
        }, 1),
      )

      const series = (values) => YearSeries.of(years, (_, index) => values[index])
      const processes = processRouting(inputs.model.capacity, years).map((process) => ({
        ...process,
        efficiency: series(process.efficiency),
        effective: series(process.effective),
        labor: series(process.labor),
      }))
      if (processes.length === 0) this.#warnings.push('Capacity › Processes: no process times - capacity and hours are not calculated')
      const byProduct = inputs.industryList('routing by product').filter((row) => row.key || row.process)
      if (byProduct.length > 0) {
        this.#warnings.push('Industry › Production routing by product: not calculated yet - every product uses Capacity › Processes')
      }

      const bottleneckTime = YearSeries.of(years, (year) => Math.max(0, ...processes.map((process) => process.effective.at(year))))
      const bottleneck = Object.fromEntries(
        years.map((year) => [year, processes.find((process) => process.effective.at(year) === bottleneckTime.at(year))?.description]),
      )
      const capacity = bottleneckTime.zip(calendar, (time, hours) => (time > 0 ? (3600 / time) * hours : 0))
      const sumOf = (field) => YearSeries.of(years, (year) => processes.reduce((sum, process) => sum + process[field].at(year), 0))
      const perUnitEffective = sumOf('effective')
      const perUnitLabor = sumOf('labor')
      return {
        processes,
        workOrders,
        calendarHours: calendar,
        bottleneckTime,
        bottleneck,
        capacity,
        utilization: workOrders.zip(capacity, (orders, units) => (units > 0 ? orders / units : 0)),
        machineHours: workOrders.zip(perUnitEffective, (orders, seconds) => (orders * seconds) / 3600),
        directLaborHours: workOrders.zip(perUnitLabor, (orders, seconds) => (orders * seconds) / 3600),
      }
    })
  }

  /**
   * Manufacturing overhead (op_11/op_12): rate = amount ÷ the year's total
   * allocation base; absorbed = rate × the base consumed. One shared routing,
   * so the products together absorb the whole amount.
   */
  overhead() {
    return this.memo('overhead', () => {
      const inputs = this.standardInputs()
      const routing = this.routing()
      if (!inputs || !routing) return null
      const years = this.years
      const rate = this.#currencyRate
      const bases = inputs.industryList('allocation base')
      const items = Object.entries(inputs.industry.series)
        .filter(([, entry]) => /overhead/.test(normalizeLabel(entry.table)) && !/allocation/.test(normalizeLabel(entry.table)))
        .map(([key, entry]) => {
          const label = entry.label ?? key
          const baseRow = bases.find(
            (row) => (row.key && row.key === key) || normalizeLabel(row['overhead item']) === normalizeLabel(label),
          )
          const baseText = normalizeLabel(baseRow?.['allocation base'])
          let base = ALLOCATION_BASES.find(([pattern]) => pattern.test(baseText))
          if (!base) {
            base = ALLOCATION_BASES[2]
            this.#warnings.push(`Industry › Overhead allocation bases: "${label}" has no known base - units produced is used`)
          }
          const [, driver, baseLabel] = base
          const amount = YearSeries.of(years, (year) => (num(entry.byYear?.[year]) ?? 0) * rate)
          const driverSeries = routing[driver]
          return {
            key,
            label,
            baseLabel,
            amount,
            rate: amount.zip(driverSeries, (value, total) => (total > 0 ? value / total : 0)),
            absorbed: amount.zip(driverSeries, (value, total) => (total > 0 ? value : 0)),
          }
        })
      const total = YearSeries.of(years, (year) => items.reduce((sum, item) => sum + item.absorbed.at(year), 0))
      return { items, total, entered: items.some((item) => item.amount.toArray().some((value) => value !== 0)) }
    })
  }

  /** Statements of the "Production Operations" tab; null without Standard tables. */
  operationsStatements() {
    return this.memo('operationsStatements', () => {
      const routing = this.routing()
      if (!routing) return null
      const years = this.years

      const capacity = new Statement('Production capacity', years)
      capacity.add('tp_work_orders', 'Work orders (sales ÷ quality yield)', routing.workOrders, { unit: 'units' })
      capacity.add('tp_calendar_hours', 'Plant hours per year', routing.calendarHours, { unit: 'hours' })
      capacity.add('tp_bottleneck_time', 'Bottleneck effective time', routing.bottleneckTime, { unit: 'seconds' })
      capacity.add('tp_capacity', 'Annual capacity', routing.capacity, { unit: 'units', isSubtotal: true })
      capacity.add('tp_utilization', 'Plant utilization', routing.utilization, { unit: '%' })
      capacity.add('tp_machine_hours', 'Machine hours', routing.machineHours, { unit: 'hours' })
      capacity.add('tp_direct_labor_hours', 'Direct labor hours', routing.directLaborHours, { unit: 'hours' })

      const effectiveTimes = new Statement('Effective time by process', years)
      for (const process of routing.processes) {
        effectiveTimes.add(`tp_effective_${process.key}`, process.description, process.effective, { unit: 'seconds' })
      }

      const overhead = this.overhead()
      const overheadStatement = new Statement('Manufacturing overhead', years)
      for (const item of overhead.items) {
        overheadStatement.add(`tp_moh_${item.key}`, item.label, item.amount, { unit: 'pesos' })
        overheadStatement.add(`tp_rate_${item.key}`, `${item.label} rate (per ${item.baseLabel.toLowerCase()})`, item.rate, {
          unit: 'pesos per base unit',
        })
      }
      overheadStatement.add('tp_overhead_absorbed', 'Overhead absorbed', overhead.total, { unit: 'pesos', isSubtotal: true })

      const unitCost = new Statement('Unit production cost', years)
      const result = this.incomeStatement()
      const rows = new Map((result.costOfSalesByYear ?? []).map((row) => [row.year, row]))
      const field = (name) => YearSeries.of(years, (year) => rows.get(year)?.[name] ?? 0)
      unitCost.add('tp_material_cost', 'Material cost', field('rawMaterial'), { unit: 'pesos' })
      unitCost.add('tp_direct_labor', 'Direct labor', field('directLabour'), { unit: 'pesos' })
      unitCost.add('tp_indirect_labor', 'Indirect labor', field('indirectManufacturing'), { unit: 'pesos' })
      unitCost.add('tp_engineering', 'Engineering', field('engineeringSalaries'), { unit: 'pesos' })
      unitCost.add('tp_overhead', overhead.entered ? 'Manufacturing overhead absorbed' : 'Indirect materials (% of sales)', field('indirectMaterials'), {
        unit: 'pesos',
      })
      const costOfSales = unitCost.add('tp_cost_of_sales', 'Cost of sales', field('totalCostOfSales'), { unit: 'pesos', isSubtotal: true })
      unitCost.add('tp_unit_cost', 'Unit production cost', costOfSales.zip(routing.workOrders, (cost, orders) => (orders > 0 ? cost / orders : 0)), {
        unit: 'pesos per unit',
        isSubtotal: true,
      })

      return { capacity, effectiveTimes, overhead: overheadStatement, unitCost, bottleneck: routing.bottleneck }
    })
  }
}

FeasibilityModel.register(BusinessFamily.TRANSFORMATIVE, TransformativeModel)
