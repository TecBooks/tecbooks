import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { HORIZON_YEARS } from '../../constants.js'
import { computeFixedAssetsByCategory } from '../../balance/computeFixedAssets.js'
import { cbmToCostTableInputs } from '../../costTable/cbmToCostTableInputs.js'
import { parseNovusProject } from '../parseNovusProject.js'

function readWorkbook(relativePath) {
  return fs.readFileSync(path.join(process.cwd(), relativePath))
}

function parse(relativePath) {
  return parseNovusProject(readWorkbook(relativePath), { fileName: path.basename(relativePath) })
}

describe('InputNovus upload is unchanged', () => {
  const { project, validation } = parse('work/InputNovus_last.xlsx')

  it('keeps the novus source and does not grow a standard capture', () => {
    expect(project.metadata.source).toBe('novus-excel')
    expect(project.standard).toBeUndefined()
    expect(project.metadata.name).toBe('NombreProducto')
    expect(project.bom.productName).toBe('NombreProducto')
    expect(project.premises.fxClose[0]).toBe(16.66)
    expect(project.demand.monthShares[0]).toBe(0.08)
    expect(project.capacity.machines[0].code).toBe('M-001')
    expect(validation.errors).not.toContain('Capacity must have at least one machine')
  })

  it('still feeds the existing dashboard calculators', () => {
    const { production } = cbmToCostTableInputs(project)
    expect(production.purchaseOrders).toBeTypeOf('object')
    expect(Object.keys(production.purchaseOrders).length).toBeGreaterThan(0)
    const fixedAssets = computeFixedAssetsByCategory(project, HORIZON_YEARS)
    expect(Object.keys(fixedAssets).length).toBeGreaterThan(0)
  })
})

describe('Standard 1.0 reads into the standard CBM', () => {
  const transformative = parse('work/templates/ProcesosTransformativos_Estandarizado.xlsx').project
  const realEstate = parse('work/templates/Template_Financiero_RealEstate_Estandarizado.xlsx').project
  const humanCapital = parse('work/templates/Template_TECBooks_Human_Capital_EN (1).xlsx').project

  it('keeps the original CBM fields off the standard project', () => {
    expect(transformative.standard).toBeUndefined()
    expect(transformative.derivedBase).toBeUndefined()
    expect(transformative.bom).toBeUndefined()
    expect(transformative.general.business_family).toBe('Transformative Processes')
    expect(transformative.general.initial_cash_balance).toBe(1000000)
    expect(transformative.metadata.standard_version).toBeTruthy()
  })

  it('reads transformative products, payroll inputs, and the loan', () => {
    const product = transformative.products_and_services[0]
    expect(product.key).toBe('military_drone')
    expect(product.sales_volume.volume_by_unit[0]).toBe(16000)
    expect(product.sales_price.price_by_unit[0]).toBe(7700)
    expect(product.bom.length).toBeGreaterThan(1)
    expect(product.bom[0].cost).toEqual(expect.any(Number))
    expect(product.bom[0].cost_per_unit).toBeUndefined()

    expect(transformative.demand.monthly_sales[9]).toBe(2000)
    expect(transformative.demand.monthly_sales[10]).toBe(6000)
    expect(transformative.demand.monthly_sales[11]).toBe(8000)
    expect(transformative.demand.seasonality).toHaveLength(12)

    const plate = transformative.capacity.processes.find((row) => row.key === 'op_001')
    expect(plate).toMatchObject({ process_time: 60, operators: 6 })
    expect(plate.cycle_time).toBeUndefined()
    expect(plate.efficiency[0]).toBeCloseTo(0.0952380952380952, 8)

    const operator = transformative.employees.positions.find((row) => row.key === 'production_operator')
    expect(operator.base_salary).toBe(12000)
    expect(operator.christmas_bonus).toBeCloseTo(3.461532, 5)
    expect(operator.total_monthly_cost).toBeUndefined()
    const headcount = transformative.employees.headcounts.find((row) => row.key === 'headcount_production_operator')
    expect(headcount.amount[0]).toBe(23)

    expect(transformative.direct_cost_params).toEqual([])
    expect(transformative.other_income).toEqual([])
    expect(transformative.financing.loans[0]).toMatchObject({
      percent_invested: 1,
      base_rate: '',
      fixed_rate: 0.16,
      term: 60,
      principal_grace_period: 0,
      fixed_amount: 0,
    })
  })

  it('keeps the real-estate budget that comes from Industry and drops the bill-of-materials sum', () => {
    expect(realEstate.direct_cost_params).toEqual([
      expect.objectContaining({
        key: 'total_works_budget',
        value: 436990000,
        unit: 'pesos',
      }),
    ])
    expect(realEstate.direct_cost_params.some((row) => row.key === 'development_cost_per_saleable_m2')).toBe(false)
    expect(realEstate.financing.loans[0]).toMatchObject({
      base_rate: 'central_bank_policy_rate',
      percent_invested: 0.5,
      term: 120,
      principal_grace_period: 36,
    })
    expect(realEstate.products_and_services.length).toBeGreaterThan(1)
  })

  it('reads human-capital other income and enrollment as the volume series', () => {
    expect(humanCapital.other_income).toHaveLength(4)
    expect(humanCapital.other_income[0]).toMatchObject({
      key: 'continuing_education_and_certificate_programs',
      category: 'Other income',
      unit: 'pesos per year',
    })
    expect(humanCapital.other_income[0].amount[0]).toBe(60000000)
    expect(humanCapital.direct_cost_params).toEqual([])

    const school = humanCapital.products_and_services.find((row) => row.key === 'high_school')
    expect(school.sales_volume.key).toBe('enrollment_high_school')
    expect(school.sales_volume.volume_by_unit[0]).toBeCloseTo(1403.33333333333, 4)
    expect(school.sales_price.price_by_unit[0]).toBe(133000)
  })
})
