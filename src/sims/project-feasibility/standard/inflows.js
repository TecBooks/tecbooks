// First inflows pass for the standard CBM.
// Prices, volumes, service amounts, and capital contributions are used as stored.
// Shared labor and services are split by each product's share of sales.
// When no product has sales yet, that split is even.

function num(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function at(series, index) {
  const value = series?.[index]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function label(value) {
  return String(value ?? '').trim().toLowerCase()
}

function horizon(cbm) {
  const start = cbm?.general?.first_projection_year
  const lengths = []
  for (const product of cbm?.products_and_services ?? []) {
    lengths.push(product?.sales_volume?.volume_by_unit?.length ?? 0)
    lengths.push(product?.sales_price?.price_by_unit?.length ?? 0)
  }
  for (const row of [
    ...(cbm?.other_income ?? []),
    ...(cbm?.services ?? []),
    ...(cbm?.employees?.headcounts ?? []),
    ...(cbm?.financing?.capital_contributions ?? []),
    ...(cbm?.capacity?.installed ?? []),
  ]) {
    lengths.push(row?.amount?.length ?? 0)
  }
  const count = Math.max(num(cbm?.general?.projection_horizon), ...lengths, 0)
  if (!Number.isInteger(start) || count <= 0) return []
  return Array.from({ length: count }, (_, index) => start + index)
}

export function integratedMonthlyCost(position) {
  const base = num(position?.base_salary)
  const benefitRate = [
    position?.social_security,
    position?.housing_fund,
    position?.state_payroll_tax,
    position?.grocery_vouchers,
    position?.savings_fund,
    position?.cafeteria,
    position?.other,
  ].reduce((sum, rate) => sum + num(rate), 0)
  const christmas = (base / 30) * num(position?.christmas_bonus) / 12
  const vacation = (base / 30) * num(position?.vacation_days) * num(position?.vacation_premium) / 12
  return base * (1 + benefitRate) + christmas + vacation
}

function salaryFactor(increases, index) {
  let factor = 1
  for (let step = 1; step <= index; step += 1) factor *= 1 + num(increases?.[step])
  return factor
}

function headcountFor(position, headcounts) {
  const key = `headcount_${position?.key}`
  return (
    headcounts.find((row) => row.key === key)
    ?? headcounts.find((row) => label(row.description) === label(position?.description))
    ?? null
  )
}

function laborBucket(classification) {
  const text = label(classification)
  if (text.includes('direct')) return 'direct'
  if (text.includes('indirect')) return 'indirect'
  if (text.includes('engineer')) return 'engineering'
  if (text.includes('academic')) return 'academic'
  return 'administrative'
}

function annualLabor(cbm, index) {
  const totals = { direct: 0, indirect: 0, engineering: 0, academic: 0, administrative: 0 }
  const factor = salaryFactor(cbm?.premises?.operating_policies?.annual_salary_increase, index)
  for (const position of cbm?.employees?.positions ?? []) {
    const headcount = at(headcountFor(position, cbm?.employees?.headcounts ?? [])?.amount, index)
    if (headcount === null) continue
    totals[laborBucket(position.classification)] += integratedMonthlyCost(position) * factor * headcount * 12
  }
  return totals
}

function annualServices(cbm, index) {
  const totals = { administrative: 0, operating: 0 }
  for (const service of cbm?.services ?? []) {
    const amount = at(service.amount, index)
    if (amount === null) continue
    const annual = label(service.unit).includes('month') ? amount * 12 : amount
    const bucket = label(service.category).includes('admin') ? 'administrative' : 'operating'
    totals[bucket] += annual
  }
  return totals
}

function qualityYield(cbm, index) {
  const row = (cbm?.capacity?.installed ?? []).find((item) => {
    const text = `${item.key ?? ''} ${item.description ?? ''}`
    return label(text).includes('quality') || label(text).includes('yield')
  })
  const value = at(row?.amount, index)
  return value !== null && value > 0 ? value : 1
}

function materialPerUnit(product, yieldFactor) {
  let total = 0
  let found = false
  for (const part of product?.bom ?? []) {
    if (typeof part?.cost !== 'number' || !Number.isFinite(part.cost)) continue
    found = true
    const partYield = num(part.yield) > 0 ? num(part.yield) : 1
    total += num(part.quantity) * part.cost / partYield
  }
  if (!found) return null
  return total / (yieldFactor > 0 ? yieldFactor : 1)
}

function salesAt(product, index) {
  const volume = at(product?.sales_volume?.volume_by_unit, index)
  const price = at(product?.sales_price?.price_by_unit, index)
  return {
    volume,
    price,
    sales: volume === null || price === null ? null : volume * price,
  }
}

function revenueShares(products, index) {
  const sales = products.map((product) => salesAt(product, index).sales)
  const total = sales.reduce((sum, value) => sum + (value ?? 0), 0)
  if (total > 0) return sales.map((value) => (value ?? 0) / total)
  if (products.length === 1) return [1]
  return products.map(() => 1 / products.length)
}

function put(row, years, values) {
  years.forEach((year, index) => {
    row[String(year)] = values[index]
  })
  return row
}

function sumValues(rows) {
  const length = Math.max(0, ...rows.map((values) => values.length))
  return Array.from({ length }, (_, index) => {
    let any = false
    let total = 0
    for (const values of rows) {
      const value = values[index]
      if (value === null || value === undefined) continue
      any = true
      total += value
    }
    return any ? total : null
  })
}

function perUnit(annual, volume) {
  if (annual === null || volume === null || volume === 0) return null
  return annual / volume
}

export function computeInflows(cbm) {
  const years = horizon(cbm)
  const products = cbm?.products_and_services ?? []
  const count = years.length

  const productFigures = products.map(() => [])
  const otherRows = (cbm?.other_income ?? []).map((item) => ({
    concept: item.item || item.key || 'Other income',
    values: years.map((_, index) => at(item.amount, index)),
  }))
  const contributionRows = (cbm?.financing?.capital_contributions ?? []).map((item) => ({
    concept: `Capital contribution — ${item.description || item.key || 'Equity'}`,
    values: years.map((_, index) => at(item.amount, index)),
  }))

  const unitCostBlocks = []
  const marginRows = []
  const priceRows = []
  const salesRows = []

  for (let index = 0; index < count; index += 1) {
    const shares = revenueShares(products, index)
    const labor = annualLabor(cbm, index)
    const services = annualServices(cbm, index)
    const yieldFactor = qualityYield(cbm, index)

    products.forEach((product, productIndex) => {
      const figure = salesAt(product, index)
      const share = shares[productIndex] ?? 0
      const volume = figure.volume
      const material = materialPerUnit(product, yieldFactor)
      const direct = perUnit(labor.direct * share, volume)
      const indirect = perUnit(labor.indirect * share, volume)
      const engineering = perUnit(labor.engineering * share, volume)
      const academic = perUnit(labor.academic * share, volume)
      const administrativeLabor = perUnit(labor.administrative * share, volume)
      const administrativeExpenses = perUnit(services.administrative * share, volume)
      const operatingExpenses = perUnit(services.operating * share, volume)
      const parts = [material, direct, indirect, engineering, academic, administrativeLabor, administrativeExpenses, operatingExpenses]
      const anyCost = parts.some((value) => value !== null)
      productFigures[productIndex].push({
        ...figure,
        material,
        direct,
        indirect,
        engineering,
        academic,
        administrativeLabor,
        administrativeExpenses,
        operatingExpenses,
        total: anyCost ? parts.reduce((sum, value) => sum + (value ?? 0), 0) : null,
      })
    })
  }

  products.forEach((product, productIndex) => {
    const name = product.name || product.key || 'Product'
    const figures = productFigures[productIndex]
    const column = (key) => figures.map((figure) => figure[key])
    salesRows.push(
      put({ concept: `${name} — volume`, valueType: 'units' }, years, column('volume')),
      put({ concept: `${name} — price` }, years, column('price')),
      put({ concept: `${name} — sales` }, years, column('sales')),
    )
    priceRows.push(put({ concept: name }, years, column('price')))

    const costLines = [
      ['Material', 'material'],
      ['Direct labor', 'direct'],
      ['Indirect labor', 'indirect'],
      ['Engineering', 'engineering'],
      ['Academic labor', 'academic'],
      ['Administrative labor', 'administrativeLabor'],
      ['Administrative expenses', 'administrativeExpenses'],
      ['Operating expenses', 'operatingExpenses'],
    ]
    const block = []
    for (const [title, key] of costLines) {
      const values = column(key)
      if (key !== 'material' && values.every((value) => value === null || value === 0)) continue
      block.push(put({ concept: products.length > 1 ? `${name} — ${title}` : title }, years, values))
    }
    block.push(put(
      { concept: products.length > 1 ? `${name} — total unit cost` : 'Total unit cost', rowVariant: 'total' },
      years,
      column('total'),
    ))
    unitCostBlocks.push(...block)

    for (const margin of [0.1, 0.2, 0.3]) {
      marginRows.push(put(
        { concept: `${name} — ${Math.round(margin * 100)}% margin` },
        years,
        column('total').map((cost) => (cost === null ? null : cost / (1 - margin))),
      ))
    }
  })

  for (const item of otherRows) salesRows.push(put({ concept: item.concept }, years, item.values))
  const income = sumValues([
    ...products.map((_, productIndex) => productFigures[productIndex].map((figure) => figure.sales)),
    ...otherRows.map((item) => item.values),
  ])
  salesRows.push(put({ concept: 'Total income', rowVariant: 'total' }, years, income))
  for (const item of contributionRows) salesRows.push(put({ concept: item.concept }, years, item.values))
  if (contributionRows.length) {
    salesRows.push(put(
      { concept: 'Total inflows', rowVariant: 'total' },
      years,
      sumValues([income, ...contributionRows.map((item) => item.values)]),
    ))
  }

  return {
    years,
    sections: [
      { id: 'sales', title: 'Sales', defaultExpanded: true, rows: salesRows },
      { id: 'unit-profit', title: 'Unit Profit Margin', defaultExpanded: true, rows: marginRows },
      { id: 'unit-costs', title: 'Unit Costs', defaultExpanded: true, rows: unitCostBlocks.flat() },
      { id: 'unit-price', title: 'Unit Price', defaultExpanded: true, rows: priceRows },
    ],
  }
}
