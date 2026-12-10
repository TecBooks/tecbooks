import { describe, expect, it } from 'vitest'
import { computeInflows, integratedMonthlyCost } from './inflows.js'

const operator = {
  key: 'production_operator',
  description: 'Production operator',
  classification: 'Direct labor',
  base_salary: 12000,
  social_security: 0.03,
  housing_fund: 0.2,
  grocery_vouchers: 0.13,
  savings_fund: 0.07,
  cafeteria: 0.02,
  christmas_bonus: 3.461532,
}

describe('standard inflows', () => {
  it('uses the employees-sheet monthly cost formula', () => {
    expect(integratedMonthlyCost(operator)).toBeCloseTo(17515.3844, 3)
  })

  it('builds sales, other income, and capital contributions without mixing them', () => {
    const { years, sections } = computeInflows({
      general: { first_projection_year: 2025, projection_horizon: 2, currency: 'MXN' },
      premises: { operating_policies: { annual_salary_increase: [0, 0.1] } },
      products_and_services: [
        {
          key: 'military_drone',
          name: 'Military Drone',
          sales_volume: { volume_by_unit: [100, 200] },
          sales_price: { price_by_unit: [10, 12] },
          bom: [{ quantity: 2, cost: 3, yield: 1 }],
        },
      ],
      other_income: [{ key: 'donations', item: 'Donations', amount: [50, 80] }],
      employees: {
        positions: [operator],
        headcounts: [{ key: 'headcount_production_operator', amount: [1, 1] }],
      },
      services: [{ key: 'rent', description: 'Rent', category: 'Property', unit: 'pesos per month', amount: [5, 5] }],
      financing: {
        capital_contributions: [{ key: 'equity', description: 'Owners', amount: [1000, 0] }],
      },
      capacity: { installed: [{ key: 'quality_yield', amount: [0.5, 1] }] },
    })

    const sales = sections.find((section) => section.id === 'sales').rows
    expect(years).toEqual([2025, 2026])
    expect(sales.find((row) => row.concept === 'Military Drone — sales')).toMatchObject({ 2025: 1000, 2026: 2400 })
    expect(sales.find((row) => row.concept === 'Total income')).toMatchObject({ 2025: 1050, 2026: 2480 })
    expect(sales.find((row) => row.concept === 'Capital contribution — Owners')).toMatchObject({ 2025: 1000, 2026: 0 })
    expect(sales.find((row) => row.concept === 'Total inflows')).toMatchObject({ 2025: 2050, 2026: 2480 })

    const costs = sections.find((section) => section.id === 'unit-costs').rows
    expect(costs.find((row) => row.concept === 'Material')[2025]).toBeCloseTo(12, 6)
    const labor = costs.find((row) => row.concept === 'Direct labor')
    expect(labor[2025]).toBeCloseTo((17515.3844 * 12) / 100, 2)
    expect(labor[2026]).toBeCloseTo((17515.3844 * 1.1 * 12) / 200, 2)
    expect(costs.find((row) => row.concept === 'Operating expenses')[2025]).toBeCloseTo(60 / 100, 6)
  })
})
