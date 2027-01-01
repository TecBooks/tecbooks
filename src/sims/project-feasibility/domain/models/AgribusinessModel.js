import { normalizeLabel } from '../../parse/cells.js'
import { BusinessFamily } from '../Project.js'
import { YearSeries } from '../YearSeries.js'
import { Statement } from '../statements/Statement.js'
import { Evaluation } from '../components/Evaluation.js'
import { StandardDepreciation } from '../components/standard/StandardDepreciation.js'
import { StandardExpenses } from '../components/standard/StandardExpenses.js'
import { StandardLoan } from '../components/standard/StandardLoan.js'
import { num } from '../components/standard/StandardInputs.js'
import { FeasibilityModel } from './FeasibilityModel.js'
import { StandardFamilyModel } from './StandardFamilyModel.js'

const isBearerPlants = (assetClass) => normalizeLabel(assetClass).includes('bearer')
const change = (series) => series.map((value, _year, index) => value - (index === 0 ? 0 : series.atIndex(index - 1)))
const cumulative = (series) => {
  let total = 0
  return series.map((value) => (total += value))
}
const average = (values) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0)

/**
 * Agribusiness family (an orchard), from the Agribusiness template:
 *
 * Its Operaciones sheet defines the family's own operations, and the model
 * reproduces them row by row:
 * - Investment summary: year-1 fixed and biological assets, working capital
 *   (months of year-1 payroll + expenses + farm inputs), loan.
 * - Biological assets: bearer plants at cost (IAS 16; plantation in
 *   development capitalized, transferred when the new planting bears fruit)
 *   and fruit on the trees at fair value less costs to sell (IAS 41).
 * - AGAPES income tax: exempt income, reduced-rate band, effective rate.
 * - Farm inputs: input package per hectare × hectares in production.
 *
 * The template has no income statement, cash flow or balance sheet. The ones here follow
 * the Standard operations (op_01 - op_26) with these family rules: farm
 * inputs are the direct cost, the change in fair value is a non-cash gain
 * (out of taxable profit and of the cash flow), income tax = AGAPES
 * effective rate. There is no workbook result to check them against: the
 * tests check them against each other instead (the balance sheet balances,
 * its cash is the cash flow's, its equity grows by the net income).
 */
export class AgribusinessModel extends StandardFamilyModel {
  #capacity(key) {
    const byYear = this.inputs().model.capacity.installed[key]?.byYear ?? {}
    return YearSeries.of(this.years, (year) => num(byYear[year]) ?? 0)
  }

  /** Depreciation of every fixed asset but the bearer plants (bearerPlants() has them). */
  depreciation() {
    return this.memo('depreciation', () =>
      new StandardDepreciation(this.inputs(), { warnings: this.warnings, keep: (assetClass) => !isBearerPlants(assetClass) }),
    )
  }

  /** op: input package per hectare (year 1 × inflation) × hectares in production, prorated by time. */
  farmInputs() {
    return this.memo('farmInputs', () => {
      const inputs = this.inputs()
      const firstYear = num(inputs.model.bom.parameters?.inputs_cost_per_hectare?.value) ?? 0
      const perHectare = inputs.inflationIndex().map((index) => firstYear * index)
      const factor = inputs.operatingFactor()
      const hectares = this.#capacity('hectares_for_input_costing')
      return { perHectare, annual: perHectare.map((value, year) => value * hectares.at(year) * factor.at(year)) }
    })
  }

  /** IAS 16 bearer plants: acquired + plantation in development (transferred when it bears fruit). */
  bearerPlants() {
    return this.memo('bearerPlants', () => {
      const inputs = this.inputs()
      const years = this.years
      const acquiredBy = (included) =>
        inputs.model.fixedAssets
          .filter((asset) => isBearerPlants(asset.assetClass) && asset.purchaseYear && included(asset.purchaseYear))
          .reduce((sum, asset) => sum + (num(asset.totalAmount) ?? (num(asset.quantity) ?? 1) * (num(asset.unitCost) ?? 0)), 0)
      const acquired = YearSeries.of(years, (year) => acquiredBy((purchaseYear) => purchaseYear <= year))
      // Bought before the horizon: on the opening balance, not a horizon capex.
      const openingAcquired = acquiredBy((purchaseYear) => purchaseYear < years[0])
      const developmentCapex = YearSeries.of(years, (year) =>
        inputs.model.capex
          .filter((line) => isBearerPlants(line.assetClass))
          .reduce((sum, line) => sum + (num(line.byYear?.[year]) ?? 0), 0),
      )
      const productiveShare = inputs.industrySeries('new_planting_productive_share')
      const transferYear = years.find((year) => (num(productiveShare[year]) ?? 0) > 0)
      let balance = 0
      const transfer = []
      const developmentBalance = []
      years.forEach((year) => {
        balance += developmentCapex.at(year)
        if (year === transferYear) {
          transfer.push(balance)
          balance = 0
        } else {
          transfer.push(0)
        }
        developmentBalance.push(balance)
      })
      const transferSeries = new YearSeries(years, transfer)
      const cost = acquired.zip(cumulative(transferSeries), (a, b) => a + b)
      const rates = Object.entries(inputs.model.premises.depreciationRates).find(([label]) => isBearerPlants(label))?.[1] ?? {}
      const depreciation = cost.map((value, year) => value * (num(rates[year]) ?? 0))
      const accumulated = cumulative(depreciation)
      return {
        acquired,
        openingAcquired,
        transfer: transferSeries,
        cost,
        depreciation,
        accumulated,
        net: cost.zip(accumulated, (a, b) => a - b),
        developmentCapex,
        developmentBalance: new YearSeries(years, developmentBalance),
      }
    })
  }

  /** IAS 41: fruit on the trees at 31 December, fair value less costs to sell. */
  fruitOnTrees() {
    return this.memo('fruitOnTrees', () => {
      const inputs = this.inputs()
      const years = this.years
      const product = inputs.model.demand.products[0]
      const volume = (year) => num(product?.volume?.[year]) ?? 0
      const price = inputs.carriedForward(product?.price)
      const last = years.at(-1)
      const nextHarvest = YearSeries.of(years, (year) => (year === last ? volume(year) : volume(year + 1)))
      const development = num(inputs.industryValue('fruit_development_degree')) ?? 0
      const shareOnTrees = inputs.industrySeries('share_of_next_harvest_on_trees')
      const tonnes = nextHarvest.map((value, year) => value * development * (num(shareOnTrees[year]) ?? 0))
      const expectedPrice = YearSeries.of(years, (year) =>
        year === last ? price.at(year) * (1 + inputs.inflation(year)) : price.at(year + 1),
      )
      const costsToSell = num(inputs.industryValue('costs_to_sell')) ?? 0
      const fairValue = tonnes.zip(expectedPrice, (t, p) => t * p * (1 - costsToSell))
      const fairValueChange = fairValue.map((value, _year, index) => (index === 0 ? 0 : value - fairValue.atIndex(index - 1)))
      return { nextHarvest, tonnes, expectedPrice, fairValue, fairValueChange }
    })
  }

  /** AGAPES (LISR art. 74): exempt income, tax reduction on the income under the limit. */
  agapes() {
    return this.memo('agapes', () => {
      const inputs = this.inputs()
      const revenue = this.productRevenue().revenue
      const members = num(inputs.industryValue('agapes_members')) ?? 0
      const exemptUma = num(inputs.industryValue('agapes_exempt_uma_per_member')) ?? 0
      const reducedUma = num(inputs.industryValue('agapes_reduced_uma_per_member')) ?? 0
      const reducedCap = num(inputs.industryValue('agapes_reduced_uma_cap')) ?? Infinity
      const reduction = num(inputs.industryValue('agapes_tax_reduction')) ?? 0
      const uma = (year) => inputs.industryAt('uma_annual_value', year) ?? 0
      const exempt = YearSeries.of(this.years, (year) => exemptUma * members * uma(year))
      const limit = YearSeries.of(this.years, (year) => Math.min(reducedUma * members, reducedCap) * uma(year))
      const effectiveRate = YearSeries.of(this.years, (year) => {
        const income = revenue.at(year)
        if (income <= 0) return 0
        // The reduction applies to the share of income under the limit; the
        // exempt income pays nothing (the template's formula).
        const rate = inputs.premiseAt('isr', year) ?? 0
        const reducedShare = Math.min(limit.at(year), income) / income
        const taxableShare = Math.max(income - exempt.at(year), 0) / income
        return rate * (1 - reduction * reducedShare) * taxableShare
      })
      return { revenue, exempt, limit, effectiveRate }
    })
  }

  /** Operaciones › Investment summary. */
  investmentSummary() {
    return this.memo('investmentSummary', () => {
      const inputs = this.inputs()
      const first = this.years[0]
      const model = inputs.model
      const fixedAssets =
        model.fixedAssets
          .filter((asset) => asset.purchaseYear === first)
          .reduce((sum, asset) => sum + (num(asset.totalAmount) ?? (num(asset.quantity) ?? 1) * (num(asset.unitCost) ?? 0)), 0) +
        model.capex.reduce((sum, line) => sum + (num(line.byYear?.[first]) ?? 0), 0)
      const payroll = this.payroll().positions.reduce(
        (sum, position) => sum + position.totalMonthlyCost * position.headcount.at(first) * 12,
        0,
      )
      // Full-year monthly expenses (the template's year-1 operating expenses).
      const expenses = new StandardExpenses(inputs, { volume: YearSeries.constant(this.years, 0), headcount: YearSeries.constant(this.years, 0), revenue: YearSeries.constant(this.years, 0) })
        .items.filter((item) => item.basis === 'month')
        .reduce((sum, item) => sum + (num(item.byYear?.[first]) ?? 0) * 12, 0)
      const farmInputs = this.farmInputs().perHectare.at(first) * this.#capacity('hectares_for_input_costing').at(first)
      const months = num(inputs.industryValue('working_capital_months')) ?? 0
      const workingCapital = ((payroll + expenses + farmInputs) * months) / 12
      const totalInvestment = fixedAssets + workingCapital
      const loanRow = model.loans.find((loan) => num(loan.pctOfInvestment) || num(loan.fixedAmount))
      const loanAmount = loanRow ? (num(loanRow.fixedAmount) ?? 0) + (num(loanRow.pctOfInvestment) ?? 0) * totalInvestment : 0
      return {
        fixed_assets_year1: fixedAssets,
        annual_payroll_year1: payroll,
        annual_expenses_year1: expenses,
        annual_inputs_year1: farmInputs,
        working_capital: workingCapital,
        total_investment: totalInvestment,
        loan_amount: loanAmount,
        loanRow,
      }
    })
  }

  statements() {
    return this.memo('statements', () => {
      const inputs = this.inputs()
      const years = this.years
      const first = years[0]
      const pct = (name) => (year) => inputs.premiseAt(name, year) ?? 0

      // --- the template's own operations ---
      const bearer = this.bearerPlants()
      const fruit = this.fruitOnTrees()
      const agapes = this.agapes()
      const farmInputs = this.farmInputs()
      const biological = new Statement('Biological assets and bearer plants', years)
      biological.add('bearer_plants_acquired_cost', 'Bearer plants acquired (cost)', bearer.acquired)
      biological.add('transfer_to_bearer_plants', 'Transfer from plantation in development', bearer.transfer)
      biological.add('bearer_plants_cost', 'Bearer plants at cost', bearer.cost)
      biological.add('bearer_plants_depreciation', 'Depreciation of bearer plants', bearer.depreciation)
      biological.add('bearer_plants_accumulated_depreciation', 'Accumulated depreciation', bearer.accumulated)
      biological.add('bearer_plants_net', 'Bearer plants, net book value', bearer.net)
      biological.add('development_capitalized_costs', 'Plantation in development: capitalized costs', bearer.developmentCapex)
      biological.add('development_balance', 'Plantation in development: balance', bearer.developmentBalance)
      biological.add('fruit_expected_next_harvest', 'Expected marketable harvest of the next cycle', fruit.nextHarvest)
      biological.add('fruit_tonnes_on_trees', 'Equivalent tonnes on the trees at 31 December', fruit.tonnes)
      biological.add('fruit_expected_price', 'Expected market price', fruit.expectedPrice)
      biological.add('fruit_fair_value', 'Fruit on trees: fair value less costs to sell', fruit.fairValue)
      biological.add('fruit_fair_value_change', 'Change in fair value (income statement)', fruit.fairValueChange)
      const tax = new Statement('Agribusiness income tax', years)
      tax.add('estimated_revenue', 'Revenue (volume × price, year 1 prorated)', agapes.revenue)
      tax.add('agapes_exempt_income', 'Exempt income (UMA per member)', agapes.exempt)
      tax.add('agapes_reduced_income_limit', 'Income limit with tax reduction', agapes.limit)
      tax.add('effective_income_tax_rate', 'Effective income tax rate (AGAPES)', agapes.effectiveRate)
      tax.add('inputs_cost_per_hectare_by_year', 'Input package per hectare', farmInputs.perHectare)
      tax.add('annual_inputs_cost', 'Annual farm inputs (year 1 prorated)', farmInputs.annual)

      // --- income statement (Standard operations; no workbook result) ---
      const revenue = agapes.revenue
      const { volume } = this.productRevenue()
      const payroll = this.payroll()
      const byClass = (fragment) => payroll.byClassification(fragment)
      const directLabor = byClass('direct')
      const indirectLabor = byClass('indirect')
      const engineering = byClass('engineering')
      const operatingPayroll = payroll.total((position) => {
        const text = normalizeLabel(position.classification)
        return !['direct', 'indirect', 'engineering'].some((fragment) => text.startsWith(fragment))
      })
      const expenses = new StandardExpenses(inputs, { volume, headcount: payroll.headcount(), revenue }, this.warnings).total()
      const depreciation = this.depreciation()
      const totalDepreciation = depreciation.annual().zip(bearer.depreciation, (a, b) => a + b)

      const income = new Statement('Income statement', years)
      income.add('is_revenue', 'Revenue', revenue)
      income.add('is_farm_inputs', '(−) Farm inputs', farmInputs.annual)
      income.add('is_direct_labor', '(−) Direct labor', directLabor)
      income.add('is_indirect_labor', '(−) Indirect labor', indirectLabor)
      income.add('is_engineering', '(−) Engineering', engineering)
      const indirectCosts = income.add('is_indirect_costs', '(−) Indirect field costs (% of revenue)', revenue.map((v, y) => v * pct('indirectCostPct')(y)))
      const costOfSales = income.add('is_cost_of_sales', 'Cost of sales', (year) =>
        farmInputs.annual.at(year) + directLabor.at(year) + indirectLabor.at(year) + engineering.at(year) + indirectCosts.at(year),
      )
      const grossProfit = income.add('is_gross_profit', 'Gross profit', revenue.zip(costOfSales, (a, b) => a - b))
      income.add('is_operating_payroll', '(−) Administrative and sales payroll', operatingPayroll)
      income.add('is_operating_expenses', '(−) Operating expenses', expenses)
      const selling = income.add('is_selling', '(−) Selling expenses (% of revenue)', revenue.map((v, y) => v * pct('sellingExpensesPct')(y)))
      const ebitda = income.add('is_ebitda', 'EBITDA', (year) =>
        grossProfit.at(year) - operatingPayroll.at(year) - expenses.at(year) - selling.at(year),
      )
      income.add('is_depreciation', '(−) Depreciation (bearer plants included)', totalDepreciation)
      const ebit = income.add('is_ebit', 'Operating income', ebitda.zip(totalDepreciation, (a, b) => a - b))
      income.add('is_fair_value_change', '(+) Change in fair value of fruit on trees (non-cash)', fruit.fairValueChange)

      const summary = this.investmentSummary()
      const drawdowns = YearSeries.of(years, (year) => (year === (summary.loanRow?.drawdownYear ?? first) ? summary.loan_amount : 0))
      const loan = summary.loanRow ? new StandardLoan(inputs, summary.loanRow, drawdowns, this.warnings) : null
      const interest = loan ? loan.interest() : YearSeries.constant(years, 0)
      const principal = loan ? loan.principal() : YearSeries.constant(years, 0)
      income.add('is_interest', '(−) Interest', interest)
      const beforeTaxes = income.add('is_income_before_taxes', 'Income before taxes', (year) =>
        ebit.at(year) + fruit.fairValueChange.at(year) - interest.at(year),
      )
      const taxable = beforeTaxes.zip(fruit.fairValueChange, (a, b) => Math.max(a - b, 0))
      const profitSharing = income.add('is_profit_sharing', '(−) Employee profit sharing', taxable.map((v, y) => v * pct('ptu')(y)))
      const incomeTax = income.add('is_income_tax', '(−) Income tax (AGAPES effective rate)', taxable.map((v, y) => v * agapes.effectiveRate.at(y)))
      const netIncome = income.add('is_net_income', 'Net income', (year) => beforeTaxes.at(year) - profitSharing.at(year) - incomeTax.at(year))

      // --- cash flow ---
      const days = (name, year) => (inputs.premiseAt(name, year) ?? 0) / 365
      const receivables = revenue.map((v, y) => v * days('collection_days', y))
      const payables = YearSeries.of(years, (y) => (farmInputs.annual.at(y) + expenses.at(y)) * days('payment_days', y))
      // Bearer plants bought in the horizon = change of their acquired cost.
      const bearerPurchases = change(bearer.acquired).map((value, _year, index) => (index === 0 ? value - bearer.openingAcquired : value))
      const capex = depreciation.capex().zip(bearer.developmentCapex, (a, b) => a + b).zip(bearerPurchases, (a, b) => a + b)
      const contributions = YearSeries.of(years, (year) =>
        Object.values(inputs.model.capitalContributions ?? {}).reduce((sum, entry) => sum + (num(entry.byYear?.[year]) ?? 0), 0),
      )
      const cashFlow = new Statement('Cash flow', years)
      cashFlow.add('cf_net_income', 'Net income', netIncome)
      cashFlow.add('cf_depreciation', '(+) Depreciation', totalDepreciation)
      cashFlow.add('cf_fair_value_change', '(−) Change in fair value (non-cash)', fruit.fairValueChange)
      cashFlow.add('cf_change_receivables', '(−) Increase in accounts receivable', change(receivables))
      cashFlow.add('cf_change_payables', '(+) Increase in accounts payable', change(payables))
      cashFlow.add('cf_capex', '(−) Investment', capex)
      cashFlow.add('cf_loan_drawdowns', '(+) Loan drawdowns', drawdowns)
      cashFlow.add('cf_principal', '(−) Loan principal', principal)
      cashFlow.add('cf_contributions', '(+) Capital contributions', contributions)
      const net = cashFlow.add('cf_net_cash_flow', 'Net cash flow', (year) =>
        netIncome.at(year) + totalDepreciation.at(year) - fruit.fairValueChange.at(year) -
        change(receivables).at(year) + change(payables).at(year) - capex.at(year) +
        drawdowns.at(year) - principal.at(year) + contributions.at(year),
      )
      let cash = inputs.general.initialCash ?? 0
      const beginning = cashFlow.add('cf_beginning_cash', 'Beginning cash', YearSeries.of(years, (year) => {
        const opening = cash
        cash += net.at(year)
        return opening
      }))
      const endingCash = cashFlow.add('cf_ending_cash', 'Ending cash', beginning.zip(net, (a, b) => a + b))

      // --- balance sheet (built from the same flows: bs_check must be 0) ---
      // Opening equity = what the farm owns before year 1: initial cash, assets
      // bought before the horizon and the fruit already on the trees (the
      // template's year-1 change in fair value is 0, so it is on the opening).
      const openingFixed = depreciation.purchases
        .filter((purchase) => purchase.year < first)
        .reduce((sum, purchase) => sum + purchase.amount, 0)
      const openingEquity = (inputs.general.initialCash ?? 0) + openingFixed + bearer.openingAcquired + fruit.fairValue.at(first)
      const loanBalance = loan ? loan.balance() : YearSeries.constant(years, 0)
      const balance = new Statement('Balance sheet', years)
      balance.add('bs_cash', 'Cash and banks', endingCash)
      balance.add('bs_accounts_receivable', 'Accounts receivable', receivables)
      balance.add('bs_fruit_on_trees', 'Biological assets: fruit on trees (fair value)', fruit.fairValue)
      const currentAssets = balance.add('bs_current_assets', 'Total current assets', (year) =>
        endingCash.at(year) + receivables.at(year) + fruit.fairValue.at(year),
      )
      const gross = balance.add('bs_gross_fixed_assets', 'Gross fixed assets (bearer plants excluded)', depreciation.gross())
      const accumulated = balance.add('bs_accumulated_depreciation', 'Accumulated depreciation', depreciation.accumulated().map((v) => -v))
      const netFixed = balance.add('bs_net_fixed_assets', 'Net fixed assets', gross.zip(accumulated, (a, b) => a + b))
      balance.add('bs_bearer_plants_net', 'Bearer plants, net book value', bearer.net)
      balance.add('bs_plantation_in_development', 'Plantation in development', bearer.developmentBalance)
      const totalAssets = balance.add('bs_total_assets', 'Total assets', (year) =>
        currentAssets.at(year) + netFixed.at(year) + bearer.net.at(year) + bearer.developmentBalance.at(year),
      )
      const currentDebt = balance.add('bs_current_debt', 'Current portion of the loan', (_year, index) =>
        index === years.length - 1 ? 0 : principal.atIndex(index + 1),
      )
      balance.add('bs_accounts_payable', 'Accounts payable', payables)
      const currentLiabilities = balance.add('bs_current_liabilities', 'Total current liabilities', currentDebt.zip(payables, (a, b) => a + b))
      const longTermDebt = balance.add('bs_long_term_debt', 'Long-term loan', loanBalance.zip(currentDebt, (a, b) => a - b))
      const liabilities = balance.add('bs_total_liabilities', 'Total liabilities', currentLiabilities.zip(longTermDebt, (a, b) => a + b))
      const paidIn = balance.add('bs_paid_in_capital', 'Opening equity + capital contributions', cumulative(contributions).map((v) => v + openingEquity))
      balance.add('bs_net_income', 'Net income of the year', netIncome)
      const retained = balance.add('bs_retained_earnings', 'Retained earnings (prior years)', cumulative(netIncome).zip(netIncome, (a, b) => a - b))
      const totalEquity = balance.add('bs_total_equity', 'Total equity', (year) => paidIn.at(year) + netIncome.at(year) + retained.at(year))
      balance.add('bs_total_liabilities_equity', 'Total liabilities and equity', liabilities.zip(totalEquity, (a, b) => a + b))
      balance.add('bs_check', 'Assets − (liabilities + equity)', (year) => totalAssets.at(year) - liabilities.at(year) - totalEquity.at(year))

      // --- evaluation: project free cash flow (unlevered) ---
      const freeCashFlow = YearSeries.of(years, (year) =>
        ebitda.at(year) - profitSharing.at(year) - incomeTax.at(year) - capex.at(year) -
        change(receivables).at(year) + change(payables).at(year),
      )
      const trema =
        average(years.map((year) => inputs.premiseAt('minimumMarketRate', year) ?? 0)) +
        average(years.map((year) => inputs.inflation(year))) +
        average(years.map((year) => inputs.premiseAt('riskPremium', year) ?? 0))
      const evaluationFlows = new Statement('Project evaluation flows', years)
      evaluationFlows.add('ev_free_cash_flow', 'Project free cash flow (unlevered)', freeCashFlow)
      const cumulativeFcf = evaluationFlows.add('ev_cumulative_fcf', 'Cumulative free cash flow', cumulative(freeCashFlow))
      const paybackIndex = cumulativeFcf.toArray().findIndex((value) => value >= 0)
      const project = Evaluation.ofFreeCashFlow(freeCashFlow.toMap())
      const projectIrr = project.irrProject()

      return {
        incomeStatement: income,
        cashFlow,
        balanceSheet: balance,
        indicators: biological,
        agribusinessTax: tax,
        investmentSummary: summary,
        evaluationFlows,
        evaluation: {
          trema,
          projectIrr,
          projectNpv: project.npvProject(trema),
          paybackYears: paybackIndex === -1 ? null : paybackIndex,
          accepted: projectIrr !== null && projectIrr >= trema,
        },
        verified: ['indicators', 'agribusinessTax', 'investmentSummary'],
        warnings: this.warnings,
      }
    })
  }
}

FeasibilityModel.register(BusinessFamily.AGRIBUSINESS, AgribusinessModel)
