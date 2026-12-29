import { projectYears } from '../timeline.js'
import { MACHINERY_CATEGORY_PATTERN } from '../../../utils/constants/projectFeasibility.js'
import { YearSeries } from './YearSeries.js'

/**
 * Business family a project belongs to. Picks the FeasibilityModel subclass
 * (see models/index.js). Every Novus workbook is MANUFACTURING.
 */
export const BusinessFamily = Object.freeze({
  MANUFACTURING: 'MANUFACTURING',
  TRANSFORMATIVE: 'TRANSFORMATIVE',
  AGRIBUSINESS: 'AGRIBUSINESS',
  REAL_ESTATE: 'REAL_ESTATE',
  HUMAN_CAPITAL: 'HUMAN_CAPITAL',
  ENERGY: 'ENERGY',
})

/** Labor classes as the CBM stores them (`derivedBase.employees[].category`). */
export const LaborClass = Object.freeze({
  DIRECT: 'direct',
  INDIRECT: 'indirect',
  ENGINEERING: 'engineering',
  ADMINISTRATIVE: 'administrative',
})

const MACHINERY_FALLBACK_LABEL = 'Machinery and Equipment'

/** The four asset classes every Novus Inversion sheet has (anything else is "extra"). */
export const AssetClass = Object.freeze({
  TRANSPORT: 'transport',
  BUILDINGS: 'buildings',
  COMPUTE: 'compute',
  MACHINERY: 'machinery',
})

// Substring matches on the normalized label, Spanish and English (incl. the
// labels game-to-cbm.mapper.js re-derives after a DB round-trip).
// "transportation equipment" does not contain "transport equipment", so both.
const ASSET_CLASS_MATCH = [
  { match: 'equipo de transporte', assetClass: AssetClass.TRANSPORT },
  { match: 'transport equipment', assetClass: AssetClass.TRANSPORT },
  { match: 'transportation equipment', assetClass: AssetClass.TRANSPORT },
  // Standard 1.0 asset class.
  { match: 'vehicle', assetClass: AssetClass.TRANSPORT },
  { match: 'edificios', assetClass: AssetClass.BUILDINGS },
  { match: 'buildings', assetClass: AssetClass.BUILDINGS },
  { match: 'equipo de computo', assetClass: AssetClass.COMPUTE },
  { match: 'computer equipment', assetClass: AssetClass.COMPUTE },
  { match: 'maquinaria', assetClass: AssetClass.MACHINERY },
  { match: 'machinery', assetClass: AssetClass.MACHINERY },
]

/** Lowercase, no dots, trimmed - how category labels are compared everywhere. */
export function normalizeCategoryLabel(text) {
  return String(text ?? '').toLowerCase().replace(/[.]/g, '').trim()
}

/** AssetClass of an Inversion category label, or null when it is none of the four. */
export function assetClassOf(category) {
  const normalized = normalizeCategoryLabel(category)
  return ASSET_CLASS_MATCH.find((item) => normalized.includes(item.match))?.assetClass ?? null
}

/** Premisas: every rate series of the project, read by year. */
export class Premises {
  #raw
  #years
  #startYear

  constructor(raw, years, startYear) {
    this.#raw = raw ?? {}
    this.#years = years
    this.#startYear = startYear
  }

  /** The CBM's own `premises` object (year-zero-indexed arrays). */
  get raw() {
    return this.#raw
  }

  /** A rate series by CBM field name (`nationalInflation`, `isr`, ...). */
  series(field, years = this.#years, fallback = undefined) {
    return YearSeries.fromIndexed(this.#raw[field], years, this.#startYear, fallback)
  }

  /** `{ [year]: value }`, 0 where the sheet has no value - the legacy `yearMapFromSeries`. */
  yearMap(field, years = this.#years) {
    return this.series(field, years, 0).toMap()
  }

  get startingMoney() {
    const value = this.#raw.startingMoney
    return typeof value === 'number' && Number.isFinite(value) ? value : 0
  }

  get demandGrowth() {
    return this.#raw.demandGrowth
  }

  get depreciationByCategory() {
    return this.#raw.depreciationByCategory ?? {}
  }
}

/** One Empleados_2 position, with the integrated salary the template computes (col M). */
export class Position {
  constructor({ name, category, quantity, salarioIntegrado }) {
    this.title = name
    this.laborClass = category
    this.headcount = quantity
    this.monthlyCost = salarioIntegrado
  }

  /** Shape `costCalculations.js` expects (`cbmToCostTableInputs().employees[i]`). */
  toCostTableEmployee(index) {
    return {
      id: index,
      name: this.title,
      category: this.laborClass,
      quantity: this.headcount,
      monthlySalary: this.monthlyCost,
    }
  }
}

/**
 * The project as the calculations read it: a typed, read-only view over the
 * CBM JSON. The CBM stays the storage/transport format (D1, Redux, the worker);
 * classes are built from it with `Project.fromCbm(json)` and hand it back with
 * `toCbm()`. Nothing here mutates the CBM.
 */
export class Project {
  #cbm
  #years
  #premises
  #positions

  constructor(cbm) {
    this.#cbm = cbm
    this.#years = projectYears(cbm)
  }

  static fromCbm(cbm) {
    return new Project(cbm)
  }

  /** A deep copy of the CBM this project was built from. */
  toCbm() {
    return this.#cbm == null ? this.#cbm : structuredClone(this.#cbm)
  }

  /** The CBM itself (not a copy) - for the shared helpers that still take raw CBM fields. */
  get cbm() {
    return this.#cbm
  }

  get years() {
    return this.#years
  }

  /** Year that index 0 of every CBM series belongs to. */
  get startYear() {
    return this.#years[0]
  }

  get general() {
    const cbm = this.#cbm ?? {}
    return {
      name: cbm.metadata?.name ?? '',
      fileName: cbm.metadata?.fileName ?? '',
      family: cbm.metadata?.family ?? BusinessFamily.MANUFACTURING,
      firstProjectionYear: this.startYear,
      horizon: this.#years.length,
      financingPeriods: cbm.timeline?.financingPeriods,
      initialCash: this.premises.startingMoney,
      currencyRate: cbm.currencyRate ?? 1,
    }
  }

  get premises() {
    this.#premises ??= new Premises(this.#cbm?.premises, this.#years, this.startYear)
    return this.#premises
  }

  /** Classified Empleados_2 positions (`derivedBase.employees`). */
  get positions() {
    this.#positions ??= (this.#cbm?.derivedBase?.employees ?? []).map((employee) => new Position(employee))
    return this.#positions
  }

  get demand() {
    return this.#cbm?.demand ?? {}
  }

  get bom() {
    return this.#cbm?.bom ?? {}
  }

  get capacity() {
    return this.#cbm?.capacity ?? {}
  }

  get derivedBase() {
    return this.#cbm?.derivedBase ?? {}
  }

  get services() {
    return this.#cbm?.services
  }

  /** Inversion categories keyed by the sheet's own label. */
  get assetCategories() {
    return this.#cbm?.assets?.byCategory ?? {}
  }

  /** The 3 fixed Inversion lists (buildings / transport / compute). */
  fixedAssetList(kind) {
    return this.#cbm?.assets?.[kind]
  }

  /**
   * Machinery, counted once: Inversion's own "Maquinaria y equipo" category if
   * it has one, else Capacidad's machine list, else null. Single source for the
   * depreciation schedule, the capex and the loan.
   */
  machinery() {
    const categories = this.assetCategories
    const key = Object.keys(categories).find((category) => (
      MACHINERY_CATEGORY_PATTERN.test(normalizeCategoryLabel(category))
    ))
    if (key) return { label: key, assets: categories[key] }
    const machines = this.#cbm?.capacity?.machines
    if (machines?.length) return { label: MACHINERY_FALLBACK_LABEL, assets: machines }
    return null
  }

  /** Assets re-keyed to `{ name, acquisitionByYear: { [year]: value } }`. */
  mapAssets(list, years = this.#years) {
    return (list ?? []).map((asset) => ({
      // Machines (capacity.machines) have no "name", only code/description.
      name: asset.name ?? asset.description ?? asset.code,
      acquisitionByYear: YearSeries.fromIndexed(asset.acquisitionByYear, years, this.startYear, 0).toMap(),
    }))
  }

  /**
   * Assets, machinery and the Premisas rates the operating expenses, financing
   * and taxes read, as `{ [year]: value }` maps - the legacy
   * `cbmToOperatingExpenseInputs` shape.
   */
  operatingInputs(years) {
    const premises = this.premises
    const series = (field) => premises.yearMap(field, years)
    const assets = (list) => this.mapAssets(list, years)
    return {
      assets: {
        buildings: assets(this.fixedAssetList('buildings')),
        transport: assets(this.fixedAssetList('transport')),
        compute: assets(this.fixedAssetList('compute')),
      },
      machines: assets(this.machinery()?.assets),
      adminPct: series('adminPct'),
      salesExpensePct: series('salesExpensePct'),
      depreciationBuildings: series('depreciationBuildings'),
      depreciationTransport: series('depreciationTransport'),
      depreciationMachinery: series('depreciationMachinery'),
      depreciationCompute: series('depreciationCompute'),
      financingPeriods: this.#cbm?.timeline?.financingPeriods,
      nationalLeadingRate: series('nationalLeadingRate'),
      isr: series('isr'),
      ptu: series('ptu'),
      nationalInflation: series('nationalInflation'),
    }
  }
}
