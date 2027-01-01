import { normalizeLabel } from '../../parse/cells.js'
import { BusinessFamily } from '../Project.js'
import { YearSeries } from '../YearSeries.js'
import { Statement } from '../statements/Statement.js'
import { StandardExpenses } from '../components/standard/StandardExpenses.js'
import { Evaluation } from '../components/Evaluation.js'
import { num } from '../components/standard/StandardInputs.js'
import { FeasibilityModel } from './FeasibilityModel.js'
import { StandardFamilyModel } from './StandardFamilyModel.js'

/** Classification that is the "cost of sales" of a school (Employees › Classification). */
const ACADEMIC = 'academic'

/**
 * Human Capital family (a university / school campus), the way the Human
 * Capital template's Operaciones sheet calculates it:
 *
 * - Revenue = Σ enrollment × net tuition (Demand) + other income.
 * - Cost of service = direct cost (% of revenue) + academic payroll.
 * - EBITDA = academic margin − administrative payroll − operating expenses
 *   − other % of revenue costs (indirect, selling, administrative).
 * - Depreciation = existing assets (Industry › Supporting series) + new
 *   investment (StandardDepreciation).
 * - Profit sharing = rate × positive EBIT; income tax = rate × positive
 *   surplus before tax (no tax losses).
 * - Cash flow = surplus + depreciation − Δ receivables + Δ payables − capex,
 *   from General › initial cash. Receivables = revenue × collection days ÷
 *   365; payables = (direct cost + operating expenses + other % costs)
 *   × payment days ÷ 365.
 *
 * No loans: the template has none (Financing is empty). It has no balance
 * sheet or IRR either; both are built here from the same flows with the
 * other families' methodology (tests check them against each other).
 */
export class EducationModel extends StandardFamilyModel {
  /** Students enrolled per year (Σ Demand › Sales volume). */
  enrollment() {
    return this.productRevenue().volume
  }

  isAcademic(position) {
    return normalizeLabel(position.classification).startsWith(ACADEMIC)
  }

  /**
   * Scholarships and discounts granted = gross − net tuition, with gross =
   * net ÷ (1 − average scholarship) of its program (Industry › Academic programs).
   */
  scholarships() {
    return this.memo('scholarships', () => {
      const programs = this.inputs().industryList('academic programs')
      const scholarshipOf = (line) => {
        const program =
          programs.find((candidate) => normalizeLabel(candidate.product) === normalizeLabel(line.name)) ??
          programs.find((candidate) => line.key && candidate.key?.endsWith(`_${line.key}`))
        return num(program?.['average scholarship or discount']) ?? 0
      }
      const lines = this.productRevenue().lines.map((line) => ({ ...line, scholarship: scholarshipOf(line) }))
      const granted = YearSeries.of(this.years, (year) =>
        lines.reduce((sum, line) => {
          const net = line.revenue.at(year)
          return sum + (line.scholarship < 1 ? net / (1 - line.scholarship) - net : 0)
        }, 0),
      )
      return { granted, netTuition: this.productRevenue().revenue }
    })
  }

  expenses(revenue) {
    return this.memo('expenses', () =>
      new StandardExpenses(
        this.inputs(),
        { volume: this.enrollment(), headcount: this.payroll().headcount(), revenue },
        this.warnings,
      ),
    )
  }

  statements() {
    return this.memo('statements', () => {
      const inputs = this.inputs()
      const years = this.years
      const pct = (name) => (year) => inputs.premiseAt(name, year) ?? 0

      // --- income statement ---
      const income = new Statement('Income statement', years)
      const netTuition = this.productRevenue().revenue
      const revenue = income.add('is_revenue', 'Total revenue', netTuition.zip(this.otherIncome(), (a, b) => a + b))
      const directCost = income.add('is_direct_cost', '(−) Direct academic cost', revenue.map((value, year) => value * pct('directCostPct')(year)))
      const payroll = this.payroll()
      const academicPayroll = income.add('is_academic_payroll', '(−) Academic payroll', payroll.total((p) => this.isAcademic(p)))
      const costOfService = income.add('is_cost_of_service', 'Cost of service', directCost.zip(academicPayroll, (a, b) => a + b))
      const margin = income.add('is_academic_margin', 'Academic margin', revenue.zip(costOfService, (a, b) => a - b))
      const adminPayroll = income.add('is_administrative_payroll', '(−) Administrative payroll', payroll.total((p) => !this.isAcademic(p)))
      const expenses = income.add('is_operating_expenses', '(−) Operating expenses', this.expenses(revenue).total())
      const otherPct = income.add(
        'is_other_percentage_costs',
        '(−) Other costs as % of revenue',
        revenue.map((value, year) =>
          value * (pct('indirectCostPct')(year) + pct('sellingExpensesPct')(year) + pct('administrativeExpensesPct')(year)),
        ),
      )
      const ebitda = income.add('is_ebitda', 'EBITDA', (year) =>
        margin.at(year) - adminPayroll.at(year) - expenses.at(year) - otherPct.at(year),
      )
      const existingDepreciation = YearSeries.of(years, (year) => inputs.industryAt('existing_assets_depreciation', year) ?? 0)
      const depreciation = this.depreciation()
      const newDepreciation = depreciation.annual()
      const totalDepreciation = income.add('is_depreciation', '(−) Depreciation', existingDepreciation.zip(newDepreciation, (a, b) => a + b))
      const ebit = income.add('is_ebit', 'Operating surplus (EBIT)', ebitda.zip(totalDepreciation, (a, b) => a - b))
      const profitSharing = income.add('is_profit_sharing', '(−) Employee profit sharing', StandardFamilyModel.positivePart(ebit, pct('ptu')))
      const beforeTax = income.add('is_surplus_before_tax', 'Surplus before income tax', ebit.zip(profitSharing, (a, b) => a - b))
      const incomeTax = income.add('is_income_tax', '(−) Income tax', StandardFamilyModel.positivePart(beforeTax, pct('isr')))
      const surplus = income.add('is_surplus', 'Surplus for the year', beforeTax.zip(incomeTax, (a, b) => a - b))

      // --- cash flow ---
      const cashFlow = new Statement('Cash flow', years)
      cashFlow.add('cf_surplus', 'Surplus for the year', surplus)
      cashFlow.add('cf_depreciation', '(+) Depreciation', totalDepreciation)
      const days = (name, year) => (inputs.premiseAt(name, year) ?? 0) / 365
      const receivables = cashFlow.add('cf_accounts_receivable', 'Accounts receivable balance', revenue.map((value, year) => value * days('collection_days', year)))
      // Operaciones: (direct cost + operating expenses + other % costs) × payment days.
      const payables = cashFlow.add('cf_accounts_payable', 'Accounts payable balance', (year) =>
        (directCost.at(year) + expenses.at(year) + otherPct.at(year)) * days('payment_days', year),
      )
      const change = (series) => series.map((value, _year, index) => value - (index === 0 ? 0 : series.atIndex(index - 1)))
      const changeReceivables = cashFlow.add('cf_change_receivables', '(−) Increase in accounts receivable', change(receivables))
      const changePayables = cashFlow.add('cf_change_payables', '(+) Increase in accounts payable', change(payables))
      const capex = cashFlow.add('cf_capex', '(−) Capital expenditure', depreciation.capex())
      const freeCashFlow = cashFlow.add('cf_free_cash_flow', 'Free cash flow', (year) =>
        surplus.at(year) + totalDepreciation.at(year) - changeReceivables.at(year) + changePayables.at(year) - capex.at(year),
      )
      let cash = inputs.general.initialCash ?? 0
      const beginning = cashFlow.add('cf_beginning_cash', 'Beginning cash', YearSeries.of(years, (year) => {
        const opening = cash
        cash += freeCashFlow.at(year)
        return opening
      }))
      const endingCash = cashFlow.add('cf_ending_cash', 'Ending cash', beginning.zip(freeCashFlow, (a, b) => a + b))

      // --- indicators ---
      const indicators = new Statement('Key indicators', years)
      const ratio = (a, b) => (b ? a / b : 0)
      const students = this.enrollment()
      const academicHeadcount = payroll.headcount((p) => this.isAcademic(p))
      const totalPayroll = academicPayroll.zip(adminPayroll, (a, b) => a + b)
      const { granted } = this.scholarships()
      indicators.add('kpi_ebitda_margin', 'EBITDA margin', (year) => ratio(ebitda.at(year), revenue.at(year)))
      indicators.add('kpi_surplus_margin', 'Surplus margin', (year) => ratio(surplus.at(year), revenue.at(year)))
      indicators.add('kpi_payroll_to_revenue', 'Total payroll ÷ revenue', (year) => ratio(totalPayroll.at(year), revenue.at(year)))
      indicators.add('kpi_scholarship_rate', 'Scholarships ÷ gross tuition', (year) =>
        ratio(granted.at(year), granted.at(year) + netTuition.at(year)),
      )
      indicators.add('kpi_students_per_academic', 'Students per academic staff member', (year) =>
        ratio(students.at(year), academicHeadcount.at(year)),
      )
      indicators.add('kpi_revenue_per_student', 'Revenue per student', (year) => ratio(revenue.at(year), students.at(year)))
      indicators.add('kpi_cost_per_student', 'Cost per student (before depreciation)', (year) =>
        ratio(costOfService.at(year) + adminPayroll.at(year) + expenses.at(year) + otherPct.at(year), students.at(year)),
      )
      indicators.add('kpi_burden_factor', 'Average burden factor (total cost ÷ base salary)', (year) => payroll.burdenFactor(year))
      const existingAssets = num(inputs.industryValue('existing_fixed_assets')) ?? 0
      const grossNew = depreciation.gross()
      let accumulated = 0
      const netFixedAssets = indicators.add('kpi_net_fixed_assets', 'Net fixed assets', (year) => {
        accumulated += totalDepreciation.at(year)
        return existingAssets + grossNew.at(year) - accumulated
      })

      if (inputs.model.loans.some((loan) => loan.fixedAmount || loan.pctOfInvestment)) {
        this.warnings.push('Financing › Loans: the Human Capital model has no loans; they are not calculated')
      }

      // --- balance sheet (the template has none; built from the same flows,
      // so bs_check must be 0). Opening equity = initial cash + the existing
      // campus + assets bought before the horizon. No loans in this family.
      const first = years[0]
      const openingFixed = depreciation.purchases
        .filter((purchase) => purchase.year < first)
        .reduce((sum, purchase) => sum + purchase.amount, 0)
      const openingEquity = (inputs.general.initialCash ?? 0) + existingAssets + openingFixed
      const cumulative = (series) => {
        let total = 0
        return series.map((value) => (total += value))
      }
      const balance = new Statement('Balance sheet', years)
      balance.add('bs_cash', 'Cash and banks', endingCash)
      balance.add('bs_accounts_receivable', 'Accounts receivable', receivables)
      const currentAssets = balance.add('bs_current_assets', 'Total current assets', endingCash.zip(receivables, (a, b) => a + b))
      balance.add('bs_net_fixed_assets', 'Net fixed assets (existing campus + new investment)', netFixedAssets)
      const totalAssets = balance.add('bs_total_assets', 'Total assets', currentAssets.zip(netFixedAssets, (a, b) => a + b))
      const liabilities = balance.add('bs_accounts_payable', 'Accounts payable (total liabilities)', payables)
      balance.add('bs_opening_equity', 'Opening equity (initial cash + existing assets)', YearSeries.constant(years, openingEquity))
      balance.add('bs_surplus', 'Surplus of the year', surplus)
      const retained = balance.add('bs_retained_surplus', 'Retained surplus (prior years)', cumulative(surplus).zip(surplus, (a, b) => a - b))
      const totalEquity = balance.add('bs_total_equity', 'Total equity', (year) => openingEquity + surplus.at(year) + retained.at(year))
      balance.add('bs_total_liabilities_equity', 'Total liabilities and equity', liabilities.zip(totalEquity, (a, b) => a + b))
      balance.add('bs_check', 'Assets − (liabilities + equity)', (year) => totalAssets.at(year) - liabilities.at(year) - totalEquity.at(year))

      // --- evaluation: the same methodology as the other Standard families
      // (unlevered free cash flow, TREMA = market rate + inflation + risk).
      const evaluationFlows = new Statement('Project evaluation flows', years)
      evaluationFlows.add('ev_free_cash_flow', 'Project free cash flow (no debt)', freeCashFlow)
      const cumulativeFcf = evaluationFlows.add('ev_cumulative_fcf', 'Cumulative free cash flow', cumulative(freeCashFlow))
      const average = (values) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0)
      const trema =
        average(years.map((year) => inputs.premiseAt('minimumMarketRate', year) ?? 0)) +
        average(years.map((year) => inputs.inflation(year))) +
        average(years.map((year) => inputs.premiseAt('riskPremium', year) ?? 0))
      const project = Evaluation.ofFreeCashFlow(freeCashFlow.toMap())
      const projectIrr = project.irrProject()
      const projectNpv = project.npvProject(trema)
      const paybackIndex = cumulativeFcf.toArray().findIndex((value) => value >= 0)

      return {
        incomeStatement: income,
        cashFlow,
        balanceSheet: balance,
        indicators,
        evaluationFlows,
        evaluation: {
          trema,
          projectIrr,
          projectNpv,
          paybackYears: paybackIndex === -1 ? null : paybackIndex,
          // No sign change in the flows, so no IRR. Never-negative flows (an
          // existing campus, no big investment): nothing to recover, no
          // decision. Never-positive flows (NPV < 0): rejected.
          accepted: projectIrr === null ? (projectNpv < 0 ? false : null) : projectIrr >= trema,
        },
        warnings: this.warnings,
      }
    })
  }
}

FeasibilityModel.register(BusinessFamily.HUMAN_CAPITAL, EducationModel)
