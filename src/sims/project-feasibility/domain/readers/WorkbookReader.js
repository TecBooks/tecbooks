/**
 * Reads one workbook format into a project (CBM JSON + validation).
 *
 * A reader is picked by `canRead(workbook)` (ReaderRegistry). `read(input,
 * options)` returns `{ project, validation, yearZero }` - `project` is the CBM
 * (plain JSON, what D1 stores); the calculations build classes from it with
 * `Project.fromCbm()`.
 *
 * Subclasses implement:
 * - `get id()`: short id of the format (`novus`, `standard`...).
 * - `canRead(workbook)`: true when the xlsx workbook is this format.
 * - `read(input, { fileName, yearZero, projectionYears })`: input is an
 *   ArrayBuffer, a Uint8Array or an xlsx workbook.
 */
export class WorkbookReader {
  get id() {
    throw new Error(`${this.constructor.name} must define id`)
  }

  canRead() {
    throw new Error(`${this.constructor.name} must implement canRead()`)
  }

  read() {
    throw new Error(`${this.constructor.name} must implement read()`)
  }
}
