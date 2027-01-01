import { readWorkbook } from '../../parse/parseNovusProject.js'
import { getFileGateError } from '../../parse/fileGates.js'
import { Logger } from '../../utils/logger.js'
import { NovusReader } from './NovusReader.js'
import { StandardReader } from './StandardReader.js'

const logger = new Logger('ReaderRegistry')

/**
 * Every workbook format TecBooks reads, tried in order. A new format (the
 * Standard 1.0 families) = one WorkbookReader subclass registered here.
 */
export class ReaderRegistry {
  #readers
  #fallback

  /** @param {import('./WorkbookReader.js').WorkbookReader[]} list first = fallback */
  constructor(list) {
    this.#readers = [...list]
    this.#fallback = list[0]
  }

  get readers() {
    return [...this.#readers]
  }

  /** The reader for this workbook (the fallback when none recognizes it). */
  readerFor(workbook) {
    return this.#readers.find((reader) => reader.canRead(workbook)) ?? this.#fallback
  }

  /**
   * Parse a workbook with its reader. A workbook no reader recognizes goes to
   * the fallback (Novus), whose own validation reports the missing sheets.
   */
  parse(input, options) {
    const workbook = readWorkbook(input)
    const reader = this.readerFor(workbook)
    logger.info('parsing workbook', { reader: reader.id, fileName: options?.fileName })
    return reader.read(workbook, options)
  }

  /** Upload entry point: file gates (size, extension), then `parse()`. */
  async parseFile(file, { yearZero, projectionYears } = {}) {
    const gate = getFileGateError(file)
    if (gate) {
      logger.warn('rejected file before parsing', { fileName: file?.name, reason: gate })
      return {
        project: null,
        validation: { valid: false, errors: [gate], warnings: [] },
        yearZero: null,
      }
    }
    const buffer = await file.arrayBuffer()
    return this.parse(buffer, { fileName: file.name, yearZero, projectionYears })
  }
}

export const readers = new ReaderRegistry([new NovusReader(), new StandardReader()])

/** Upload a project workbook (any registered format). */
export function parseProjectFile(file, options) {
  return readers.parseFile(file, options)
}
