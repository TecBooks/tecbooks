import { YearSeries } from '../YearSeries.js'

/**
 * One financial statement (Income Statement, Cash Flow, Balance Sheet,
 * indicators...): ordered rows, each a YearSeries (calculo_poo.mmd).
 *
 * Row keys follow the template's Operaciones keys (`is_revenue`,
 * `cf_ending_cash`...) so a result can be checked against the workbook.
 */
export class Statement {
  #title
  #years
  #rows = new Map()

  constructor(title, years) {
    this.#title = title
    this.#years = [...years]
  }

  get title() {
    return this.#title
  }

  get years() {
    return [...this.#years]
  }

  /**
   * @param {string} key
   * @param {string} label
   * @param {YearSeries|Object<number,number>|((year:number, index:number)=>number)} values
   * @param {{ category?: string, unit?: string }} [meta]
   */
  add(key, label, values, meta = {}) {
    const series =
      values instanceof YearSeries
        ? values
        : typeof values === 'function'
          ? YearSeries.of(this.#years, values)
          : YearSeries.fromMap(values, this.#years, 0)
    this.#rows.set(key, { key, label, series, ...meta })
    return series
  }

  has(key) {
    return this.#rows.has(key)
  }

  /** The row's YearSeries (throws on an unknown key: a typo must not read as zeros). */
  row(key) {
    const row = this.#rows.get(key)
    if (!row) throw new Error(`${this.#title}: no row "${key}"`)
    return row.series
  }

  at(key, year) {
    return this.row(key).at(year)
  }

  get rows() {
    return [...this.#rows.values()]
  }

  /** Plain JSON: `{ title, years, rows: [{ key, label, category, unit, byYear }] }`. */
  toJSON() {
    return {
      title: this.#title,
      years: this.years,
      rows: this.rows.map(({ series, ...meta }) => ({ ...meta, byYear: series.toMap() })),
    }
  }
}
