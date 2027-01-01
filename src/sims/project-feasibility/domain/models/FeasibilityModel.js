const zeros = (years) => Object.fromEntries(years.map((year) => [year, 0]))

/**
 * The feasibility calculation of one project, built from a `Project` (the
 * CBM view). One subclass per business family (calculo_poo.mmd):
 *
 * - ManufacturingModel (and TransformativeModel under it): the Novus
 *   statements, in the legacy shapes the React tables and the worker read.
 * - The Standard-only families (StandardFamilyModel and its subclasses):
 *   `statements()` → Income Statement, Cash Flow, Balance Sheet, indicators
 *   and evaluation as `Statement`s, the way each template's Operaciones sheet
 *   calculates them.
 *
 * Every result is memoized per instance (one instance = one calculation; the
 * legacy wrappers build a fresh one per call, so callers never share results).
 */
export class FeasibilityModel {
  #project
  #memo = new Map()

  /** @param {import('../Project.js').Project} project */
  constructor(project) {
    if (new.target === FeasibilityModel) {
      throw new Error('FeasibilityModel is abstract - use FeasibilityModel.forProject()')
    }
    this.#project = project
  }

  get project() {
    return this.#project
  }

  get years() {
    return this.#project.years
  }

  memo(key, compute) {
    if (!this.#memo.has(key)) this.#memo.set(key, compute())
    return this.#memo.get(key)
  }

  /**
   * `{ incomeStatement, cashFlow, balanceSheet, indicators, evaluation }`
   * (`Statement`s + an evaluation summary). Manufacturing does not have it
   * yet: its statements are the legacy methods (technical-debt.md).
   */
  statements() {
    throw new Error(`${this.constructor.name} has no Statement output yet`)
  }

  // --- family registry -----------------------------------------------------

  static #registry = new Map()

  static register(family, ModelClass) {
    FeasibilityModel.#registry.set(family, ModelClass)
  }

  static isRegistered(family) {
    return FeasibilityModel.#registry.has(family)
  }

  /** The model subclass for the project's business family. */
  static forProject(project) {
    const ModelClass = FeasibilityModel.#registry.get(project.general.family)
    if (!ModelClass) throw new Error(`No feasibility model for business family "${project.general.family}"`)
    return new ModelClass(project)
  }
}

export { zeros }
