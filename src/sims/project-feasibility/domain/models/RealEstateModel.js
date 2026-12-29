import { normalizeLabel } from '../../parse/cells.js'
import { BusinessFamily } from '../Project.js'
import { YearSeries } from '../YearSeries.js'
import { Statement } from '../statements/Statement.js'
import { Evaluation } from '../components/Evaluation.js'
import { StandardExpenses } from '../components/standard/StandardExpenses.js'
import { StandardDepreciation } from '../components/standard/StandardDepreciation.js'
import { StandardLoan } from '../components/standard/StandardLoan.js'
import { num } from '../components/standard/StandardInputs.js'
import { FeasibilityModel } from './FeasibilityModel.js'
import { StandardFamilyModel } from './StandardFamilyModel.js'

export const RealEstateBusinessModel = Object.freeze({ RENT: 'rent', SALE: 'sale', HOSPITALITY: 'hospitality' })

const ratio = (a, b) => (b ? a / b : null)
const change = (series) => series.map((value, _year, index) => value - (index === 0 ? 0 : series.atIndex(index - 1)))
const cumulative = (series) => {
  let total = 0
  return series.map((value) => (total += value))
}
const average = (values) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0)

const isClass = (assetClass, fragment) => normalizeLabel(assetClass).includes(fragment)
/** Land and buildings: Sale model inventory instead of fixed assets. */
const isLandOrBuilding = (assetClass) => isClass(assetClass, 'land') || isClass(assetClass, 'building')

/**
 * Real Estate family, the way the Real Estate template's Operaciones sheet
 * calculates it (Industry › business_model: Rent, Sale or Hospitality):
 *
 * - Revenue = Σ Demand volume × price (only the selected model has volume).
 * - Costs: cost of real estate sold (Sale), direct / indirect operating staff,
 *   engineering, indirect and direct operating costs (% of revenue), property
 *   fixed costs (Expenses rows of the "Property fixed cost" group).
 * - Operating expenses: admin payroll + admin expenses, depreciation by
 *   class (buildings and building equipment from the operation start year),
 *   leasing / sales commissions (% of revenue).
 * - Construction loan: drawn each year at % × that year's investment (+ the
 *   initial working capital in year 1), monthly schedule (StandardLoan).
 * - Taxes: tax losses carried forward; profit sharing = rate × taxable
 *   base; income tax = rate × (base − profit sharing).
 * - Cash: automatic equity contributions keep the minimum cash balance.
 * - Evaluation: project and equity free cash flows (residual value = last
 *   NOI ÷ exit cap rate in Rent / Hospitality), TREMA, payback, ratios,
 *   break-even.
 *
 * Verified row by row against the template's Operaciones sheet in the Rent,
 * Sale and Hospitality models (standardFamilies.test.js). Step-by-step math
 * and causal graph: docs/modelos/real-estate/.
 */
export class RealEstateModel extends StandardFamilyModel {
  get businessModel() {
    const value = normalizeLabel(this.inputs().industryValue('business_model'))
    return Object.values(RealEstateBusinessModel).find((model) => value.startsWith(model)) ?? RealEstateBusinessModel.RENT
  }

  get isSale() {
    return this.businessModel === RealEstateBusinessModel.SALE
  }

  get operationStartYear() {
    return num(this.inputs().industryValue('building_operation_start_year')) ?? this.inputs().firstOperatingYear
  }

  /** Industry › sales_close_year: the Sale project ends after it (no close year = never). */
  get salesCloseYear() {
    return num(this.inputs().industryValue('sales_close_year')) ?? Infinity
  }

  /**
   * Capacity › building_operating_flag, the template's way: operating from the
   * operation start year; in Sale only until the sales close year.
   */
  isBuildingOperating(year) {
    return year >= this.operationStartYear && (!this.isSale || year <= this.salesCloseYear)
  }

  /**
   * Buildings and building equipment depreciate only while the building
   * operates (template: rate × building_operating_flag); Sale: land and
   * building are inventory. Other classes depreciate every year, even after a
   * Sale close (as the template does).
   */
  depreciation() {
    return this.memo('depreciation', () => {
      const isBuildingClass = (assetClass) => isClass(assetClass, 'building') || isClass(assetClass, 'machinery')
      return new StandardDepreciation(this.inputs(), {
        warnings: this.warnings,
        keep: (assetClass) => !(this.isSale && isLandOrBuilding(assetClass)),
        depreciatesIn: (assetClass, year) => !isBuildingClass(assetClass) || this.isBuildingOperating(year),
      })
    })
  }

  /** Every investment (capex plan + fixed assets list) by year, inventory classes included. */
  investment() {
    return this.memo('investment', () =>
      new StandardDepreciation(this.inputs(), { warnings: [] }).capex(),
    )
  }

  #expenseGroup(expense) {
    const base = this.inputs().industryList('operating expense base')
    const row = base.find((candidate) => candidate.key === `base_${expense.key}` || candidate.key === expense.key)
    const group = normalizeLabel(row?.group ?? expense.category)
    return group.includes('property') || group.includes('utilit') ? 'property' : 'administrative'
  }

  statements() {
    return this.memo('statements', () => {
      const inputs = this.inputs()
      const years = this.years
      const lastYear = years.at(-1)
      const pct = (name) => (year) => inputs.premiseAt(name, year) ?? 0
      const series = (fn) => YearSeries.of(years, fn)
      const capacityRow = (key) => inputs.model.capacity.installed[key]?.byYear ?? {}

      const { revenue: productRevenue, volume } = this.productRevenue()
      const revenue = productRevenue.zip(this.otherIncome(), (a, b) => a + b)
      const payroll = this.payroll()
      const directLabor = payroll.byClassification('direct')
      const indirectLabor = payroll.byClassification('indirect')
      const engineering = payroll.byClassification('engineering')
      const adminPayroll = payroll.total((position) => {
        const text = normalizeLabel(position.classification)
        return !['direct', 'indirect', 'engineering'].some((fragment) => text.startsWith(fragment))
      })
      const expenses = new StandardExpenses(inputs, { volume, headcount: payroll.headcount(), revenue }, this.warnings)
      const propertyCosts = expenses.total((expense) => this.#expenseGroup(expense) === 'property')
      const adminExpenses = expenses.total((expense) => this.#expenseGroup(expense) === 'administrative')

      // --- operating drivers ---
      const operations = new Statement('Operating drivers', years)
      operations.add('ops_revenue', 'Revenue (volume × price, selected model)', revenue)
      const unitsServed = operations.add('ops_units_served', 'Units served (volume ÷ service yield)', (year) =>
        volume.at(year) / (num(capacityRow('quality_yield')[year]) || 1),
      )
      operations.add('ops_capacity_utilization', 'Capacity utilization', (year) =>
        ratio(unitsServed.at(year), num(capacityRow('annual_capacity')[year]) ?? 0) ?? 0,
      )
      operations.add('salary_index', 'Salary index (year 1 = 1)', inputs.salaryIndex())
      operations.add('ops_property_fixed_costs', 'Property fixed costs (annual)', propertyCosts)
      operations.add('ops_admin_expenses', 'Administrative expenses (annual)', adminExpenses)
      operations.add('pay_direct_labor', 'Direct operating staff', directLabor)
      operations.add('pay_indirect_labor', 'Indirect operating staff', indirectLabor)
      operations.add('pay_engineering', 'Engineering and project', engineering)
      operations.add('pay_administrative', 'Administrative staff', adminPayroll)
      operations.add('pay_total', 'Total payroll', payroll.total())

      // --- fixed assets and inventory ---
      const depreciation = this.depreciation()
      const capexTotal = this.investment()
      const developmentSpend = series((year) =>
        this.isSale ? capexTotal.at(year) - depreciation.capex().at(year) : 0,
      )
      const developmentCostPerUnit =
        num(inputs.model.bom.parameters?.development_cost_per_saleable_m2?.value) ??
        inputs.model.bom.items.reduce((sum, item) => sum + (num(item.excelCostPerUnit) ?? 0), 0)
      const costOfRealEstateSold = series((year) => (this.isSale ? developmentCostPerUnit * volume.at(year) : 0))
      const inventoryBalance = cumulative(developmentSpend).zip(cumulative(costOfRealEstateSold), (a, b) => a - b)
      operations.add('inv_development_cost', 'Accumulated development cost (land + building)', cumulative(developmentSpend))
      operations.add('inv_cost_of_sales', 'Cost of real estate sold', costOfRealEstateSold)
      operations.add('inv_real_estate_inventory', 'Real estate inventory (year end)', inventoryBalance)

      const depreciationOf = (fragment) =>
        series((year) =>
          depreciation
            .assetClasses()
            .filter((assetClass) => isClass(assetClass, fragment))
            .reduce((sum, assetClass) => sum + depreciation.annual(assetClass).at(year), 0),
        )
      const depBuildings = depreciationOf('building')
      const depVehicles = depreciationOf('vehicle')
      const depMachinery = depreciationOf('machinery')
      const depComputer = depreciationOf('computer')
      const depTotal = depreciation.annual()
      const depOther = series((year) =>
        depTotal.at(year) - depBuildings.at(year) - depVehicles.at(year) - depMachinery.at(year) - depComputer.at(year),
      )

      // --- loan ---
      const loanRow = inputs.model.loans.find((loan) => num(loan.pctOfInvestment) || num(loan.fixedAmount))
      const initialWorkingCapital = num(inputs.industryValue('initial_working_capital')) ?? 0
      const financingBase = series((year, index) => capexTotal.at(year) + (index === 0 ? initialWorkingCapital : 0))
      const drawdowns = series((year, index) => {
        if (!loanRow || (loanRow.drawdownYear && year < loanRow.drawdownYear)) return 0
        return (num(loanRow.pctOfInvestment) ?? 0) * financingBase.at(year) + (index === 0 ? num(loanRow.fixedAmount) ?? 0 : 0)
      })
      const loan = loanRow ? new StandardLoan(inputs, loanRow, drawdowns, this.warnings) : null
      const interest = loan ? loan.interest() : YearSeries.constant(years, 0)
      const principal = loan ? loan.principal() : YearSeries.constant(years, 0)
      const loanBalance = loan ? loan.balance() : YearSeries.constant(years, 0)
      if (inputs.model.loans.filter((row) => num(row.pctOfInvestment) || num(row.fixedAmount)).length > 1) {
        this.warnings.push('Financing › Loans: only the first loan is calculated in the Real Estate model')
      }

      // --- income statement ---
      const income = new Statement('Income statement', years)
      income.add('is_revenue', 'Net revenue', revenue)
      income.add('is_cost_real_estate_sold', 'Cost of real estate sold', costOfRealEstateSold)
      income.add('is_direct_labor', 'Direct operating staff', directLabor)
      income.add('is_indirect_labor', 'Indirect operating staff', indirectLabor)
      income.add('is_engineering', 'Engineering and project salaries', engineering)
      const indirectCosts = income.add('is_indirect_operating_costs', 'Indirect operating costs (% of revenue)', revenue.map((v, y) => v * pct('indirectCostPct')(y)))
      income.add('is_property_fixed_costs', 'Property fixed costs', propertyCosts)
      const directCosts = income.add('is_direct_operating_costs', 'Direct operating costs (% of revenue)', revenue.map((v, y) => v * pct('directCostPct')(y)))
      const totalCosts = income.add('is_total_costs', 'Total costs', (year) =>
        costOfRealEstateSold.at(year) + directLabor.at(year) + indirectLabor.at(year) + engineering.at(year) +
        indirectCosts.at(year) + propertyCosts.at(year) + directCosts.at(year),
      )
      const grossProfit = income.add('is_gross_profit', 'Gross profit', revenue.zip(totalCosts, (a, b) => a - b))
      const administrative = income.add('is_administrative', 'Administrative expenses (admin payroll + admin expenses)', adminPayroll.zip(adminExpenses, (a, b) => a + b))
      income.add('is_dep_buildings', 'Depreciation · buildings', depBuildings)
      income.add('is_dep_vehicles', 'Depreciation · vehicles', depVehicles)
      income.add('is_dep_machinery', 'Depreciation · building equipment and furniture', depMachinery)
      income.add('is_dep_computer', 'Depreciation · computer equipment', depComputer)
      income.add('is_dep_other', 'Depreciation · other classes', depOther)
      const selling = income.add('is_selling', 'Leasing / sales commissions', revenue.map((v, y) => v * pct('sellingExpensesPct')(y)))
      const operatingExpenses = income.add('is_operating_expenses', 'Total operating expenses', (year) =>
        administrative.at(year) + depTotal.at(year) + selling.at(year),
      )
      const operatingIncome = income.add('is_operating_income', 'Operating income', grossProfit.zip(operatingExpenses, (a, b) => a - b))
      income.add('is_interest', 'Interest expense', interest)
      const beforeTaxes = income.add('is_income_before_taxes', 'Income before taxes', operatingIncome.zip(interest, (a, b) => a - b))

      // Tax losses carried forward.
      const lossStart = []
      const lossYear = []
      const lossUsed = []
      const lossEnd = []
      const taxBase = []
      years.forEach((year, index) => {
        const start = index === 0 ? 0 : lossEnd[index - 1]
        const ibt = beforeTaxes.at(year)
        const used = Math.min(start, Math.max(ibt, 0))
        lossStart.push(start)
        lossYear.push(Math.max(-ibt, 0))
        lossUsed.push(used)
        lossEnd.push(start + Math.max(-ibt, 0) - used)
        taxBase.push(Math.max(ibt, 0) - used)
      })
      income.add('tax_loss_start', 'Tax losses to carry forward (start)', new YearSeries(years, lossStart))
      income.add('tax_loss_year', '(+) Tax loss of the year', new YearSeries(years, lossYear))
      income.add('tax_loss_used', '(−) Tax loss used in the year', new YearSeries(years, lossUsed))
      income.add('tax_loss_end', 'Tax losses to carry forward (end)', new YearSeries(years, lossEnd))
      const base = income.add('tax_base', 'Taxable base', new YearSeries(years, taxBase))
      const profitSharing = income.add('is_profit_sharing', 'Employee profit sharing', base.map((v, y) => v * pct('ptu')(y)))
      const incomeTax = income.add('is_income_tax', 'Income tax (on base less profit sharing)', (year) =>
        (base.at(year) - profitSharing.at(year)) * pct('isr')(year),
      )
      const taxes = income.add('is_taxes', 'Total taxes', profitSharing.zip(incomeTax, (a, b) => a + b))
      const netIncome = income.add('is_net_income', 'Net income', beforeTaxes.zip(taxes, (a, b) => a - b))
      income.add('is_memo_principal', 'Memo: loan principal paid (not an expense)', principal)

      // --- debt summary ---
      const debt = new Statement('Debt summary', years)
      debt.add('debt_financing_base', 'Investment base for the loan (+ initial working capital in year 1)', financingBase)
      debt.add('debt_drawdowns', 'Loan drawdowns', drawdowns)
      debt.add('debt_principal', 'Principal paid', principal)
      debt.add('debt_interest', 'Interest paid', interest)
      debt.add('debt_closing_balance', 'Loan balance (year end)', loanBalance)

      // --- working capital ---
      const days = (name, year) => (inputs.premiseAt(name, year) ?? 0) / 365
      const receivables = revenue.map((value, year) => value * days('collection_days', year))
      // Payables: the year's cash costs and expenses (the cost of real estate sold is not a cash cost).
      const cashCosts = series((year) => totalCosts.at(year) - costOfRealEstateSold.at(year) + administrative.at(year) + selling.at(year))
      const payables = cashCosts.map((value, year) => value * days('payment_days', year))

      // --- cash flow (automatic equity contributions keep the minimum cash) ---
      const minimumCash = num(inputs.industryValue('minimum_cash_balance')) ?? 0
      const planned = this.#plannedContributions()
      const cash = new Statement('Cash flow statement', years)
      const collections = receivables.map((value, year, index) => revenue.at(year) - (value - (index === 0 ? 0 : receivables.atIndex(index - 1))))
      const increasePayables = change(payables)
      const outflows = series((year) =>
        directLabor.at(year) + indirectLabor.at(year) + engineering.at(year) + indirectCosts.at(year) +
        adminPayroll.at(year) + adminExpenses.at(year) + selling.at(year) + capexTotal.at(year) +
        principal.at(year) + interest.at(year) + taxes.at(year) + propertyCosts.at(year) + directCosts.at(year),
      )
      const beginning = []
      const contributions = []
      const ending = []
      years.forEach((year, index) => {
        const opening = index === 0 ? inputs.general.initialCash ?? 0 : ending[index - 1]
        const before = opening + collections.at(year) + drawdowns.at(year) + increasePayables.at(year) + planned.at(year) - outflows.at(year)
        const automatic = Math.max(minimumCash - before, 0)
        beginning.push(opening)
        contributions.push(planned.at(year) + automatic)
        ending.push(before + automatic)
      })
      const equity = new YearSeries(years, contributions)
      cash.add('cf_beginning_cash', 'Beginning cash', new YearSeries(years, beginning))
      cash.add('cf_collections', 'Collections (revenue − Δ receivables)', collections)
      cash.add('cf_loan_drawdowns', 'Loan drawdowns', drawdowns)
      cash.add('cf_increase_payables', 'Increase in accounts payable', increasePayables)
      cash.add('cf_equity_contributions', 'Equity contributions (automatic)', equity)
      cash.add('cf_total_inflows', 'Total inflows', (year, index) =>
        beginning[index] + collections.at(year) + drawdowns.at(year) + increasePayables.at(year) + equity.at(year),
      )
      cash.add('cf_direct_labor', 'Direct operating staff', directLabor)
      cash.add('cf_indirect_labor', 'Indirect operating staff', indirectLabor)
      cash.add('cf_engineering', 'Engineering and project salaries', engineering)
      cash.add('cf_indirect_operating_costs', 'Indirect operating costs', indirectCosts)
      cash.add('cf_admin_salaries', 'Administrative salaries', adminPayroll)
      cash.add('cf_admin_expenses', 'Administrative expenses', adminExpenses)
      cash.add('cf_selling', 'Leasing / sales commissions', selling)
      cash.add('cf_investment', 'Investment (land, construction, equipment, vehicles, computers)', capexTotal)
      cash.add('cf_principal', 'Loan principal', principal)
      cash.add('cf_interest', 'Loan interest', interest)
      cash.add('cf_taxes', 'Taxes', taxes)
      cash.add('cf_property_and_direct_costs', 'Property fixed costs and direct operating costs', propertyCosts.zip(directCosts, (a, b) => a + b))
      cash.add('cf_total_outflows', 'Total outflows', outflows)
      const endingCash = cash.add('cf_ending_cash', 'Ending cash', new YearSeries(years, ending))

      // --- balance sheet ---
      const balance = new Statement('Balance sheet', years)
      balance.add('bs_cash', 'Cash and banks', endingCash)
      balance.add('bs_accounts_receivable', 'Accounts receivable', receivables)
      balance.add('bs_inventory', 'Real estate inventory (Sale model)', inventoryBalance)
      const currentAssets = balance.add('bs_current_assets', 'Total current assets', (year) =>
        endingCash.at(year) + receivables.at(year) + inventoryBalance.at(year),
      )
      const gross = balance.add('bs_gross_fixed_assets', 'Gross fixed assets', depreciation.gross())
      const accumulated = balance.add('bs_accumulated_depreciation', 'Accumulated depreciation', depreciation.accumulated().map((v) => -v))
      const netFixed = balance.add('bs_net_fixed_assets', 'Net fixed assets', gross.zip(accumulated, (a, b) => a + b))
      const totalAssets = balance.add('bs_total_assets', 'Total assets', currentAssets.zip(netFixed, (a, b) => a + b))
      const currentDebt = balance.add('bs_current_debt', 'Current portion of the loan', (year, index) =>
        year === lastYear ? 0 : principal.atIndex(index + 1),
      )
      balance.add('bs_accounts_payable', 'Accounts payable', payables)
      const currentLiabilities = balance.add('bs_current_liabilities', 'Total current liabilities', currentDebt.zip(payables, (a, b) => a + b))
      const longTermDebt = balance.add('bs_long_term_debt', 'Long-term loan', loanBalance.zip(currentDebt, (a, b) => a - b))
      const liabilities = balance.add('bs_total_liabilities', 'Total liabilities', currentLiabilities.zip(longTermDebt, (a, b) => a + b))
      balance.add('bs_paid_in_capital', 'Paid-in capital (initial cash + contributions)', cumulative(equity).map((v) => v + (inputs.general.initialCash ?? 0)))
      balance.add('bs_net_income', 'Net income of the year', netIncome)
      const retained = balance.add('bs_retained_earnings', 'Retained earnings (prior years)', cumulative(netIncome).zip(netIncome, (a, b) => a - b))
      const totalEquity = balance.add('bs_total_equity', 'Total equity', (year) =>
        balance.at('bs_paid_in_capital', year) + netIncome.at(year) + retained.at(year),
      )
      balance.add('bs_check', 'Assets − (liabilities + equity)', (year) => totalAssets.at(year) - liabilities.at(year) - totalEquity.at(year))

      // --- evaluation ---
      const exitCapRate = num(inputs.industryValue('exit_cap_rate')) ?? 0
      const evaluationFlows = new Statement('Project evaluation flows', years)
      const noi = evaluationFlows.add('ev_noi', 'NOI (revenue − costs − commissions)', (year) => grossProfit.at(year) - selling.at(year))
      const ebitda = evaluationFlows.add('ev_ebitda', 'EBITDA (operating income + depreciation)', operatingIncome.zip(depTotal, (a, b) => a + b))
      evaluationFlows.add('ev_cost_of_sales_addback', '(+) Cost of real estate sold (non-cash)', costOfRealEstateSold)
      evaluationFlows.add('ev_investment', '(−) Investment', capexTotal.map((v) => -v))
      const workingCapital = evaluationFlows.add('ev_working_capital', '(−) Change in working capital', (year, index) =>
        increasePayables.at(year) - (receivables.at(year) - (index === 0 ? 0 : receivables.atIndex(index - 1))),
      )
      evaluationFlows.add('ev_taxes', '(−) Taxes', taxes.map((v) => -v))
      const residual = evaluationFlows.add('ev_residual_value', '(+) Residual value (last year: NOI ÷ exit cap rate; 0 in Sale)', (year) =>
        year === lastYear && !this.isSale && exitCapRate ? noi.at(year) / exitCapRate : 0,
      )
      const freeCashFlow = evaluationFlows.add('ev_free_cash_flow', 'Project free cash flow (unlevered)', (year) =>
        ebitda.at(year) + costOfRealEstateSold.at(year) - capexTotal.at(year) + workingCapital.at(year) - taxes.at(year) + residual.at(year),
      )
      const cumulativeFcf = evaluationFlows.add('ev_cumulative_fcf', 'Cumulative free cash flow', cumulative(freeCashFlow))
      evaluationFlows.add('ev_payback_flag', 'Recovered (1 = yes)', cumulativeFcf.map((v) => (v >= 0 ? 1 : 0)))
      const equityCashFlow = evaluationFlows.add('ev_equity_cash_flow', 'Equity cash flow (after debt; repays the balance in the last year)', (year) =>
        freeCashFlow.at(year) + drawdowns.at(year) - interest.at(year) - principal.at(year) - (year === lastYear ? loanBalance.at(year) : 0),
      )

      const trema =
        average(years.map((year) => inputs.premiseAt('minimumMarketRate', year) ?? 0)) +
        average(years.map((year) => inputs.inflation(year))) +
        average(years.map((year) => inputs.premiseAt('riskPremium', year) ?? 0))
      const project = Evaluation.ofFreeCashFlow(freeCashFlow.toMap())
      const equityFlows = Evaluation.ofFreeCashFlow(equityCashFlow.toMap())
      const paybackIndex = cumulativeFcf.toArray().findIndex((value) => value >= 0)
      const projectIrr = project.irrProject()
      const evaluation = {
        trema,
        projectIrr,
        projectNpv: project.npvProject(trema),
        paybackYears: paybackIndex === -1 ? null : paybackIndex,
        accepted: projectIrr !== null && projectIrr >= trema,
        equityIrr: equityFlows.irrProject(),
        equityNpv: equityFlows.npvProject(trema),
        breakEven: this.#breakEven({
          unitsServed, developmentCostPerUnit, pct, adminExpenses, propertyCosts, indirectLabor, engineering,
          adminPayroll, principal, interest, directLabor,
        }),
      }

      // --- ratios ---
      const ratios = new Statement('Financial ratios', years)
      ratios.add('rt_current_ratio', 'Current ratio', (y) => ratio(currentAssets.at(y), currentLiabilities.at(y)))
      ratios.add('rt_quick_ratio', 'Quick ratio', (y) => ratio(currentAssets.at(y) - inventoryBalance.at(y), currentLiabilities.at(y)))
      ratios.add('rt_working_capital', 'Working capital', (y) => currentAssets.at(y) - currentLiabilities.at(y))
      ratios.add('rt_debt_ratio', 'Debt ratio (liabilities ÷ assets)', (y) => ratio(liabilities.at(y), totalAssets.at(y)))
      ratios.add('rt_equity_ratio', 'Equity ratio (equity ÷ assets)', (y) => ratio(totalEquity.at(y), totalAssets.at(y)))
      ratios.add('rt_asset_turnover', 'Asset turnover (revenue ÷ assets)', (y) => ratio(revenue.at(y), totalAssets.at(y)))
      ratios.add('rt_payables_days', 'Payables days (payables ÷ costs × 365)', (y) => ratio(payables.at(y) * 365, totalCosts.at(y)))
      ratios.add('rt_collection_days', 'Collection days', (y) => ratio(receivables.at(y) * 365, revenue.at(y)))
      ratios.add('rt_net_margin', 'Net margin', (y) => ratio(netIncome.at(y), revenue.at(y)))
      ratios.add('rt_operating_margin', 'Operating margin', (y) => ratio(operatingIncome.at(y), revenue.at(y)))
      ratios.add('rt_roa', 'Return on assets', (y) => ratio(netIncome.at(y), totalAssets.at(y)))
      ratios.add('rt_roe', 'Return on equity', (y) => ratio(netIncome.at(y), totalEquity.at(y)))
      ratios.add('rt_ebitda_margin', 'EBITDA margin', (y) => ratio(ebitda.at(y), revenue.at(y)))
      ratios.add('rt_noi_margin', 'NOI margin', (y) => ratio(noi.at(y), revenue.at(y)))
      const projectCost = ratios.add('rt_project_cost', 'Cumulative project cost (land + works + equipment)', cumulative(this.#capexPlan()))
      ratios.add('rt_yield_on_cost', 'Yield on cost (NOI ÷ project cost)', (y) => ratio(noi.at(y), projectCost.at(y)))
      const propertyValue = ratios.add('rt_property_value', 'Property value (NOI ÷ exit cap rate)', (y) => (exitCapRate ? noi.at(y) / exitCapRate : null))
      ratios.add('rt_ltv', 'LTV (loan balance ÷ value)', (y) => (propertyValue.at(y) > 0 ? loanBalance.at(y) / propertyValue.at(y) : null))
      ratios.add('rt_dscr', 'DSCR (NOI ÷ debt service)', (y) => ratio(noi.at(y), principal.at(y) + interest.at(y)))
      ratios.add('rt_interest_coverage', 'Interest coverage (EBITDA ÷ interest)', (y) => ratio(ebitda.at(y), interest.at(y)))
      ratios.add('rt_debt_yield', 'Debt yield (NOI ÷ loan balance)', (y) => ratio(noi.at(y), loanBalance.at(y)))

      return {
        incomeStatement: income,
        cashFlow: cash,
        balanceSheet: balance,
        indicators: ratios,
        operations,
        debt,
        loan,
        evaluationFlows,
        evaluation,
        warnings: this.warnings,
      }
    })
  }

  /** Investment › Capital expenditure plan only (the works budget), every year. */
  #capexPlan() {
    const inputs = this.inputs()
    return YearSeries.of(this.years, (year) =>
      inputs.model.capex.reduce((sum, line) => sum + (num(line.byYear?.[year]) ?? 0), 0),
    )
  }

  /**
   * Financing › Capital contributions entered by the user. The template's own
   * row is the automatic contribution (calculated, cached): never added twice.
   */
  #plannedContributions() {
    const rows = Object.entries(this.inputs().model.capitalContributions ?? {})
      .filter(([key, entry]) => !/automatic/.test(normalizeLabel(entry.label)) && key !== 'equity_contributions')
    return YearSeries.of(this.years, (year) => rows.reduce((sum, [, entry]) => sum + (num(entry.byYear?.[year]) ?? 0), 0))
  }

  /**
   * The Demand product of the selected business model: Demand lists one
   * product per model in the selector's order (Rent, Sale, Hospitality), as
   * the template's CHOOSE does. A file with other products falls back to the
   * first one with volume.
   */
  #selectedProduct() {
    const lines = this.productRevenue().lines
    const index = Object.values(RealEstateBusinessModel).indexOf(this.businessModel)
    if (lines.length === Object.values(RealEstateBusinessModel).length) return lines[index]
    return lines.find((line) => line.volume.toArray().some(Boolean)) ?? lines[0]
  }

  /**
   * Operaciones › Break-even analysis (analysis year):
   * - price = the selected model's Demand price;
   * - fixed costs = admin + property costs + indirect / engineering / admin
   *   payroll + debt service;
   * - variable cost per unit = development cost per m² (Sale) + direct
   *   staff ÷ units served + price × (direct + indirect + commission %).
   */
  #breakEven(parts) {
    const inputs = this.inputs()
    const year = num(inputs.industryValue('breakeven_analysis_year'))
    if (!year || !this.years.includes(year)) return null
    const target = num(inputs.industryValue('breakeven_target_profit')) ?? 0
    const price = this.#selectedProduct()?.price.at(year) ?? 0
    const fixedCosts =
      parts.adminExpenses.at(year) + parts.propertyCosts.at(year) + parts.indirectLabor.at(year) +
      parts.engineering.at(year) + parts.adminPayroll.at(year) + parts.principal.at(year) + parts.interest.at(year)
    const unitsServed = parts.unitsServed.at(year)
    const variableUnitCost =
      (this.isSale ? parts.developmentCostPerUnit : 0) +
      (unitsServed ? parts.directLabor.at(year) / unitsServed : 0) +
      price * (parts.pct('directCostPct')(year) + parts.pct('indirectCostPct')(year) + parts.pct('sellingExpensesPct')(year))
    const margin = price - variableUnitCost
    const breakEvenUnits = margin > 0 ? fixedCosts / margin : null
    const targetUnits = margin > 0 ? (fixedCosts + target) / margin : null
    return {
      year,
      price,
      fixedCosts,
      variableUnitCost,
      units: breakEvenUnits,
      revenue: breakEvenUnits === null ? null : breakEvenUnits * price,
      targetUnits,
      targetRevenue: targetUnits === null ? null : targetUnits * price,
    }
  }
}

FeasibilityModel.register(BusinessFamily.REAL_ESTATE, RealEstateModel)
