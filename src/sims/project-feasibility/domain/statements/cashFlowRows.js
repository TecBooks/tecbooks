import { assetClassOf } from '../Project.js'

/**
 * Cash Flow ("Flujo") rows and how each one reads its base value from the
 * Income Statement rows (`rowByYear`, buildCostOfSales keyed by year) and the
 * capex (`capexByYear`, FeasibilityModel.capex()). Pure definitions: the
 * Cash Flow tab adds the user's overrides on top of these base values.
 */

export const ENTRADA_ROWS = [
  { key: 'saldoInicial', label: 'Beginning Balance' },
  { key: 'ventas', label: 'Sales' },
  { key: 'prestamoLargoPlazo', label: 'Long-term Loan' },
  { key: 'prestamoCortoPlazo', label: 'Short-term Loans' },
  { key: 'otrosIngresos', label: 'Other Income' },
]

export function baseEntradaValue(rowKey, year, rowByYear) {
  const row = rowByYear[year]
  switch (rowKey) {
    case 'ventas':
      return row?.netSales ?? 0
    case 'prestamoLargoPlazo':
      return row?.financingAmount ?? 0
    default:
      return 0
  }
}

/**
 * Inversion categories that are none of the four known asset classes - each
 * gets its own "<category> Purchase" outflow row. Machinery counts as known,
 * so an Inversion "Maquinaria y equipo" category never adds a second row next
 * to the fixed "Machinery Purchase" one.
 */
export function extraAssetCategories(assetCategories) {
  return Object.keys(assetCategories ?? {}).filter((category) => !assetClassOf(category))
}

export function outflowRows(assetCategories) {
  const extraRows = extraAssetCategories(assetCategories).map((category) => ({
    key: `extraAsset:${category}`,
    label: `${category} Purchase`,
  }))

  return [
    { key: 'rawMaterial', label: 'Raw Materials' },
    { key: 'directLabour', label: 'Direct Labor' },
    { key: 'indirectManufacturing', label: 'Indirect Manufacturing Salaries' },
    { key: 'engineeringSalaries', label: 'Engineering Salaries' },
    { key: 'indirectMaterials', label: 'Indirect Materials' },
    { key: 'administrativeSalary', label: 'Administrative Salaries' },
    { key: 'administrativeGeneral', label: 'General Administrative Expenses' },
    { key: 'salesExpenses', label: 'Sales Expenses' },
    { key: 'buildingPurchase', label: 'Building Construction/Purchase' },
    { key: 'civilWorks', label: 'Civil Works (Machinery Installation)' },
    { key: 'computerEquipment', label: 'Computer Equipment Purchase' },
    { key: 'transportEquipment', label: 'Transport Equipment Purchase' },
    { key: 'machineryPurchase', label: 'Machinery Purchase' },
    ...extraRows,
    { key: 'creditPayment', label: 'Credit Payment' },
    { key: 'creditInterest', label: 'Credit Interest' },
    { key: 'taxes', label: 'Taxes' },
    { key: 'insurance', label: 'Insurance' },
    { key: 'otherExpenses', label: 'Other Expenses' },
  ]
}

const EMPTY_CAPEX = { machinery: 0, buildings: 0, compute: 0, transport: 0, extra: {} }

export function outflowBaseValue(rowKey, year, rowByYear, capexByYear) {
  const row = rowByYear[year]
  const capex = capexByYear[year] ?? EMPTY_CAPEX

  if (rowKey.startsWith('extraAsset:')) {
    return capex.extra?.[rowKey.slice('extraAsset:'.length)] ?? 0
  }

  switch (rowKey) {
    case 'rawMaterial':
      return row?.rawMaterial ?? 0
    case 'directLabour':
      return row?.directLabour ?? 0
    case 'indirectManufacturing':
      return row?.indirectManufacturing ?? 0
    case 'engineeringSalaries':
      return row?.engineeringSalaries ?? 0
    case 'indirectMaterials':
      return row?.indirectMaterials ?? 0
    case 'administrativeSalary':
      return row?.administrativeSalary ?? 0
    case 'administrativeGeneral':
      return row?.administrativeExpenses
    case 'salesExpenses':
      return row?.salesExpenses ?? 0
    case 'machineryPurchase':
      return row?.machineryPurchase ?? 0
    case 'buildingPurchase':
      return capex.buildings
    case 'civilWorks':
      return row?.civilWorks
    case 'computerEquipment':
      return capex.compute
    case 'transportEquipment':
      return capex.transport
    case 'creditPayment':
      return row?.creditPayment ?? 0
    case 'creditInterest':
      return row?.financialExpenses ?? 0
    case 'taxes':
      return (row?.isr ?? 0) + (row?.ptu ?? 0)
    default:
      return 0
  }
}
