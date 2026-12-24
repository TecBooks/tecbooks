import {
  readBom,
  readCapacity,
  readDemand,
  readEmployees,
  readExpenses,
  readFinancing,
  readGeneral,
  readIndustry,
  readInvestment,
  readPremises,
} from './standardSections.js'

/**
 * Standard workbook tables → Project sections (datos_poo.mmd), plain JSON.
 * The CBM stores only the tables (`cbm.standard.sheets`, lossless); this is
 * rebuilt from them, so a fix here applies to projects already saved.
 */
export function standardModel(sheets) {
  const general = readGeneral(sheets)
  const investment = readInvestment(sheets)
  const financing = readFinancing(sheets)
  return {
    general,
    premises: readPremises(sheets),
    demand: readDemand(sheets),
    capacity: readCapacity(sheets),
    bom: readBom(sheets),
    fixedAssets: investment.fixedAssets,
    capex: investment.capex,
    calculatedSchedules: investment.calculated,
    positions: readEmployees(sheets).positions,
    expenses: readExpenses(sheets),
    loans: financing.loans,
    capitalContributions: financing.capitalContributions,
    industry: readIndustry(sheets, general.family),
  }
}

/** Sections of a CBM saved by StandardReader (null for any other CBM). */
export function standardModelOf(cbm) {
  return cbm?.standard?.sheets ? standardModel(cbm.standard.sheets) : null
}
