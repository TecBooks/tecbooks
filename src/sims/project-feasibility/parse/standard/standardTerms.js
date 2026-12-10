// The shared checks (validateProjectClass, coherenceChecks) word their
// messages in InputNovus terms: Premisas, COs, Capacidad, "Costo de venta"…
// A Standard file has none of those sheets, so its messages are reworded to
// the Standard sheet and table the user has to fix. The checks themselves are
// the same for both templates; only the wording changes.

// Coherence checks that do not apply to a Standard file:
// - asset-value-changes: InputNovus repeats an asset's value every year, so a
//   change is likely a typo. Standard records each purchase in its own year
//   of the capital expenditure plan, so a change is how a purchase is written.
// - excel-capacity-mismatch: compares InputNovus' own "Anual Capacity" row;
//   Standard's installed capacity is not read as an input.
export const COHERENCE_NOT_FOR_STANDARD = new Set(['asset-value-changes', 'excel-capacity-mismatch'])

// CBM employee field → Standard column (Employees › Positions and benefits).
const EMPLOYEE_FIELD = {
  imss: 'Social security (employer)',
  infonavit: 'Housing fund (employer)',
  valesDespensa: 'Grocery vouchers',
  primaVacacional: 'Vacation premium (from Vacation days)',
  aguinaldo: 'Christmas bonus (days / 12)',
  fondoAhorro: 'Savings fund',
  comedor: 'Cafeteria',
  isr: 'Income tax withheld',
}

// Ordered: specific messages first, then the sheet names they share.
const REWORDS = [
  [
    /Investment category "([^"]+)" has no depreciation rate in Premisas - add a "Porcentaje Depreciacion [^"]+" row \(or one per item\) before uploading/,
    'Investment asset class "$1" has no depreciation rate - add a PREMISES "depreciation_<kind>" row whose kind is in the asset class name (buildings, machinery, vehicles, computer_equipment, furniture, software)',
  ],
  [/Premisas "Periodos" is empty or 0/, 'Financing › Loans has no "Term (months)"'],
  [/BOM has no sale price \("Costo de venta"\)/, 'The product has no year-zero price in Demand › "Sales price by year"'],
  [/The product \(BOM\) must have a name/, 'Demand › "Products and services" must name the product'],
  [/BOM must have at least one part/, 'Bill of Materials must have at least one part for the product'],
  [/BOM parts add up/, 'Bill of Materials parts add up'],
  [/COs must have 12 monthly shares/, 'Demand › "Monthly seasonality" must have the 12 months'],
  [/Sum of monthly % is/, 'Demand › "Monthly seasonality" "% of annual volume" adds up to'],
  [/Capacity must have at least one machine/, 'Capacity › "Processes and productive resources" must have at least one process'],
  [/COs monthly year-zero orders/, 'Demand › "Monthly seasonality" "Year 1 volume"'],
  [/the year-zero monthly orders/g, 'the "Year 1 volume" months'],
  [/COs "Año Cero \| Total"/g, 'Demand › "Sales volume by year"'],
  [/COs "Histórico"/g, 'Demand › "Historical sales"'],
  [/COs totals/g, 'Demand › "Sales volume by year"'],
  [/Premisas "Demanda Anual"/g, 'the growth rate'],
  [/Capacidad "Quality yield"/g, 'Capacity › "quality_yield"'],
  [/Capacidad repeats machine codes/, 'Capacity › "Processes and productive resources" repeats keys'],
  [/Capacidad machines/g, 'Capacity › "Processes and productive resources"'],
  [/a Capacidad line parameter/g, 'a Capacity › "Installed capacity by year" row'],
  [/check Capacidad/g, 'check Capacity › "Installed capacity by year"'],
  [/Inversion "/g, 'Investment › "'],
  [/No direct-labor employee \("MOD \.\.\."\) in Empleados_2/, 'No "Direct labor" position in Employees'],
  [
    /match no labor category \(MOD, MOID, IM\/Ingeniero, Administración\/Operación\)/,
    'have no known Classification (Direct labor, Indirect labor, Engineering, Administration)',
  ],
]

/** One shared-check message, reworded to the Standard sheet the user must fix. */
export function toStandardTerms(message) {
  let text = String(message ?? '')
  const field = text.match(/^(\w+) of /)?.[1]
  if (field && EMPLOYEE_FIELD[field]) text = `${EMPLOYEE_FIELD[field]}${text.slice(field.length)}`
  for (const [pattern, replacement] of REWORDS) text = text.replace(pattern, replacement)
  return text
}
