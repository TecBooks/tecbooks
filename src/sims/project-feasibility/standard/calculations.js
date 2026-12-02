// Empty results for the standard dashboard. Each function is the calculation
// the matching standard component imports. They read the standard CBM and
// return the sections that component renders.

function sections(list) {
  return { sections: list.map(([id, title]) => ({ id, title, rows: [] })) }
}

export function computeInflows() {
  return sections([
    ["sales", "Sales"],
    ["unit-profit", "Unit Profit Margin"],
    ["unit-costs", "Unit Costs"],
    ["unit-price", "Unit Price"],
  ])
}

export function computeOutflows() {
  return sections([
    ["administrative-expenses", "Administrative Expenses"],
    ["investment", "Investment"],
    ["services", "Services"],
    ["amortization-interest", "Amortization & Interest"],
    ["financial-expenses", "Financial Expenses"],
  ])
}

export function computeIncomeStatement() {
  return sections([
    ["cost-table", "Cost Table"],
    ["profit-summary", "Profit Summary"],
    ["break-even", "Break-even Point"],
  ])
}

export function computeCashFlow() {
  return sections([
    ["cash-inflows", "Cash Inflows"],
    ["cash-outflows", "Cash Outflows"],
    ["net-flow", "Net Flow Graph"],
    ["evaluation", "TREMA / TIR / VNA"],
  ])
}

export function computeBalance() {
  return sections([
    ["current-actives", "Current Actives"],
    ["fixed-assets", "Fixed Assets"],
    ["defered-actives", "Defered Actives"],
    ["passives", "Passives"],
    ["equity", "Shareholder's equity"],
  ])
}

export function computeRatios() {
  return sections([["financial-ratios", "Financial Ratios"]])
}
