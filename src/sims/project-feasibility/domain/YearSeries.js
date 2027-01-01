/**
 * One value per projection year, keyed by the calendar year.
 *
 * The CBM stores every per-year input as an array indexed from the project's
 * year zero (`series[i]` ↔ `timeline.years[i]`), while every statement is a
 * `{ [year]: value }` map. YearSeries is the single bridge between the two:
 * build it from either shape, read it with `.at(year)`, hand a map back to the
 * legacy callers with `.toMap()`.
 *
 * Values are kept as given (undefined included): the legacy pipeline relies on
 * telling "blank" from 0 in a few places, so the fallback is always explicit.
 */
export class YearSeries {
  #years
  #values

  /** @param {number[]} years @param {Array<number|undefined>} values aligned with `years` */
  constructor(years, values) {
    this.#years = [...years]
    this.#values = [...values]
  }

  /**
   * From a year-zero-indexed array: value for `year` is `series[year - startYear]`,
   * or `fallback` when that slot is missing (same as `series?.[index] ?? fallback`).
   */
  static fromIndexed(series, years, startYear = years[0], fallback = undefined) {
    return new YearSeries(
      years,
      years.map((year) => series?.[year - startYear] ?? fallback),
    )
  }

  /** From a `{ [year]: value }` map, `fallback` where the map has no entry. */
  static fromMap(map, years, fallback = undefined) {
    return new YearSeries(
      years,
      years.map((year) => map?.[year] ?? fallback),
    )
  }

  /** `fn(year, index)` for every year. */
  static of(years, fn) {
    return new YearSeries(years, years.map((year, index) => fn(year, index)))
  }

  static constant(years, value) {
    return YearSeries.of(years, () => value)
  }

  get years() {
    return [...this.#years]
  }

  get length() {
    return this.#years.length
  }

  at(year) {
    const index = this.#years.indexOf(year)
    return index === -1 ? undefined : this.#values[index]
  }

  /** Value for the i-th projection year (0 = year zero). */
  atIndex(index) {
    return this.#values[index]
  }

  /** `fn(value, year, index)` → new series over the same years. */
  map(fn) {
    return new YearSeries(
      this.#years,
      this.#values.map((value, index) => fn(value, this.#years[index], index)),
    )
  }

  /** `fn(a, b, year, index)` with `other` read by year. */
  zip(other, fn) {
    return this.map((value, year, index) => fn(value, other.at(year), year, index))
  }

  /** Left-to-right sum (undefined/NaN-safe: missing values count as 0). */
  sum() {
    return this.#values.reduce((total, value) => total + (value || 0), 0)
  }

  toArray() {
    return [...this.#values]
  }

  /** `{ [year]: value }` - the shape every legacy statement uses. */
  toMap() {
    const map = {}
    this.#years.forEach((year, index) => {
      map[year] = this.#values[index]
    })
    return map
  }
}
