import { SKIP_SERVICES_SUBCATEGORY } from '../../../utils/constants/projectFeasibility.js'
import { createYearReport } from './yearReport.js'
import {
  detectYearHeader,
  isBlank,
  normalizeLabel,
  seriesFromRow,
  toNumberDashAsZero,
  toNumberOrUndefined,
  toStringOrUndefined,
  yearColumnMap,
} from './cells.js'
import { Logger } from '../utils/logger.js'

const logger = new Logger('Sheets')

const PREMISES_ROWS = {
  'tipo de cambio al cierre (dolares)': 'fxClose',
  'tasa lider nacional': 'nationalLeadingRate',
  cpp: 'cpp',
  cetes: 'cetes',
  libor: 'libor',
  'inflacion nacional': 'nationalInflation',
  'tasa isr': 'isr',
  'tasa impac': 'impac',
  'tasa de ptu': 'ptu',
  'inflacion extranjera': 'foreignInflation',
  'porcentaje de inventario': 'inventoryPct',
  'porcentaje de proveedores': 'suppliersPct',
  'porcentaje de pasivo corto plazo': 'shortTermLiabilityPct',
  'porcentaje de costo directo del producto': 'directProductCostPct',
  'porcentaje de costo indirecto del producto': 'indirectProductCostPct',
  'porcentaje de gasto de venta': 'salesExpensePct',
  'porcentaje de administracion': 'adminPct',
  'porcentaje depreciacion edificios': 'depreciationBuildings',
  'porcentaje depreciacion maquinaria y equipo': 'depreciationMachinery',
  'porcentaje depreciacion equipo de transporte': 'depreciationTransport',
  'porcentaje depreciacion equipo de computo': 'depreciationCompute',
  // English template (labels normalized: accents and trailing dots dropped).
  'closing exchange rate (usd)': 'fxClose',
  'domestic benchmark rate': 'nationalLeadingRate',
  'cpp (average cost of funds)': 'cpp',
  'domestic inflation': 'nationalInflation',
  'income tax (isr) rate': 'isr',
  'asset tax (impac) rate': 'impac',
  'employee profit sharing (ptu) rate': 'ptu',
  'foreign inflation': 'foreignInflation',
  'inventory percentage': 'inventoryPct',
  'accounts payable (suppliers) percentage': 'suppliersPct',
  'short-term liabilities percentage': 'shortTermLiabilityPct',
  'direct product cost percentage': 'directProductCostPct',
  'indirect product cost percentage': 'indirectProductCostPct',
  'selling expense percentage': 'salesExpensePct',
  'administrative expense percentage': 'adminPct',
  'depreciation rate - buildings': 'depreciationBuildings',
  'depreciation rate - machinery and equipment': 'depreciationMachinery',
  'depreciation rate - transportation equipment': 'depreciationTransport',
  'depreciation rate - computer equipment': 'depreciationCompute',
}

const LINE_LABELS = {
  'quality yield': 'qualityYield',
  'seconds x unit': 'secondsPerUnit',
  'hours shift': 'hoursShift',
  shifts: 'shifts',
  'production lines': 'productionLines',
  'week working days': 'weekWorkingDays',
  'months working weeks': 'monthsWorkingWeeks',
  'year working months': 'yearWorkingMonths',
  'seconds per unit': 'secondsPerUnit',
  'hours per shift': 'hoursShift',
  'working days per week': 'weekWorkingDays',
  'working weeks per month': 'monthsWorkingWeeks',
  'working months per year': 'yearWorkingMonths',
}

const SKIP_LINE_LABELS = new Set([
  'units x hour',
  'units per hour',
  'anual capacity',
  'annual capacity',
])

// Investment categories are matched by their label prefix to the legacy
// transport/buildings/compute buckets. Any other category still reaches
// project.assets.byCategory (see readInversion).
const ASSET_BLOCKS = [
  { match: 'equipo de transporte', key: 'transport' },
  { match: 'edificios', key: 'buildings' },
  { match: 'equipo de computo', key: 'compute' },
  { match: 'transportation equipment', key: 'transport' },
  { match: 'buildings', key: 'buildings' },
  { match: 'computer equipment', key: 'compute' },
]

// Any "Porcentaje depreciacion X" row becomes its own category rate - not
// just the 4 fixed PREMISES_ROWS fields InputNovus happens to always have.
// Mirrors readInversion's structural category detection: X can be anything,
// including a category Inversion invents that has no fixed field for it.
// BUG FIX: "de" is optional - some Premisas sheets write "Porcentaje de
// depreciacion X" (matches the 4 built-in categories' own wording, which
// never had "de"), others "Porcentaje depreciacion X".
const DEPRECIATION_RATE_PATTERN = /^(?:porcentaje (?:de )?depreciacion|depreciation rate -) (.+)$/

// Excel row 33 / column B on Premisas: opening cash (scalar, not a year series).
const STARTING_MONEY_ROW_INDEX = 32
const STARTING_MONEY_LABELS = new Set([
  'saldo inicial',
  'capital inicial',
  'caja inicial',
  'efectivo inicial',
  'dinero inicial',
  'starting money',
  'opening balance',
])

/**
 * Every reader takes `report` (parse/yearReport.js): `report.years` is the
 * project's horizon (year zero .. +10) - series are read against those years,
 * and year-header gaps / blank cells are reported there.
 */
export function readPremisas(rows, project, report = createYearReport(project.timeline.years)) {
  const years = report.years
  let lastYearMap = {}
  // BUG FIX: some Premisas sheets give ONE rate per item, not per category
  // ("Porcentaje de depreciacion Animales" as a year-header row, then Vaca/
  // Cerdo/Perro below it each with their own %) - same category-then-bare-
  // item-rows shape readInversion already handles for the Inversion sheet.
  // While true, any otherwise-unrecognized labeled row is captured as that
  // item's own rate (computeFixedAssets.js's rateSeriesForItem looks up an
  // item by its own name first, exactly this key).
  let insideDepreciationItemBlock = false
  const readSeries = (row) => {
    report.checkRowCells(`Premisas · ${String(row[0]).trim()}`, row, lastYearMap)
    return seriesFromRow(row, lastYearMap, years)
  }
  rows.forEach((row, rowIndex) => {
    const label = normalizeLabel(row?.[0])
    const header = detectYearHeader(row)
    if (header) {
      lastYearMap = yearColumnMap(row, years)
      report.checkHeader(
        `Premisas · year header${label ? ` "${String(row[0]).trim()}"` : ''} (row ${rowIndex + 1})`,
        header,
      )
    }
    if (!label) {
      insideDepreciationItemBlock = false
      return
    }
    if (label === 'periodos' || label.startsWith('periodos') || label === 'periods') {
      project.timeline.financingPeriods = toNumberOrUndefined(row[1])
      insideDepreciationItemBlock = false
      return
    }
    // Premisas!B33 "Demanda anual" - scalar growth rate (0.07 = 7%), not a
    // yearly series. Drives projectPurchaseOrders' compounding after year
    // zero (see cbmToCostTableInputs.js) - was dropped in an earlier rewrite
    // of this loop, which is why CO came out flat for a while.
    if (label === 'demanda anual' || label === 'annual demand') {
      project.premises.demandGrowth = toNumberOrUndefined(row[1])
      insideDepreciationItemBlock = false
      return
    }
    const field = PREMISES_ROWS[label]
    if (field) {
      project.premises[field] = readSeries(row)
      insideDepreciationItemBlock = false
      return
    }
    const depreciationMatch = label.match(DEPRECIATION_RATE_PATTERN)
    if (depreciationMatch) {
      // A row can BE a year header itself (e.g. "Porcentaje de depreciacion
      // Animales | 2025 | 2026 | ...") rather than carrying rate values
      // directly - lastYearMap was just set from this row's own year columns
      // above, so it's ready for the per-item rows that follow.
      if (header) {
        insideDepreciationItemBlock = true
        return
      }
      project.premises.depreciationByCategory[depreciationMatch[1]] = readSeries(row)
      insideDepreciationItemBlock = false
      return
    }
    if (insideDepreciationItemBlock) {
      project.premises.depreciationByCategory[label] = readSeries(row)
    }
  })

  // Opening cash is found by its label (Spanish or English), not a fixed row.
  if (project.premises.startingMoney === undefined) {
    const row = rows.find((candidate) => STARTING_MONEY_LABELS.has(normalizeLabel(candidate?.[0])))
    project.premises.startingMoney = toNumberOrUndefined((row ?? rows[STARTING_MONEY_ROW_INDEX])?.[1])
  }
}

// Month names in both languages → 0..11 (keys are normalized labels).
const MONTH_INDEX_BY_NAME = new Map(Object.entries({
  enero: 0, january: 0, febrero: 1, february: 1, marzo: 2, march: 2,
  abril: 3, april: 3, mayo: 4, may: 4, junio: 5, june: 5,
  julio: 6, july: 6, agosto: 7, august: 7, septiembre: 8, september: 8,
  octubre: 9, october: 9, noviembre: 10, november: 10, diciembre: 11, december: 11,
}))
const SHARE_LABELS = ['%']
const YEAR_ZERO_LABELS = ['ano cero', 'year zero']
const HISTORICAL_LABELS = ['historico', 'historical']
const TOTAL_LABELS = ['total']

/** Index of the first header cell whose normalized label is in `labels`, else `fallback`. */
function pickColumn(header, labels, fallback) {
  const index = (header ?? []).findIndex((cell) => labels.includes(normalizeLabel(cell)))
  return index >= 0 ? index : fallback
}

/** Like pickColumn, but a cell matches when its label starts with one of `prefixes`. */
function pickColumnStartingWith(header, prefixes, fallback) {
  const index = (header ?? []).findIndex((cell) =>
    prefixes.some((prefix) => normalizeLabel(cell).startsWith(prefix)),
  )
  return index >= 0 ? index : fallback
}

/**
 * The "Year Zero | Total" pair (the yearly list): a year-zero header right
 * before a Total header. The monthly stub's own "Year Zero" column is skipped.
 */
function yearlyPairColumn(header, stubColumn) {
  for (let k = 0; k < header.length - 1; k += 1) {
    if (k === stubColumn) continue
    if (YEAR_ZERO_LABELS.includes(normalizeLabel(header[k])) && TOTAL_LABELS.includes(normalizeLabel(header[k + 1]))) {
      return k
    }
  }
  return 7
}

/**
 * COs sheet, read by header labels so columns can move and the yearly list can
 * have any number of rows. Year zero is the yearly total whose year equals the
 * project's year zero (selected at upload) - not whatever row comes first.
 */
export function readCOs(rows, project, report = createYearReport(project.timeline.years)) {
  const yearZero = project.timeline.years[0]
  const header = rows[0] ?? []
  const shareCol = pickColumn(header, SHARE_LABELS, 1)
  const stubCol = pickColumn(header, YEAR_ZERO_LABELS, 2)
  const histCol = pickColumn(header, HISTORICAL_LABELS, 4)
  const yearlyCol = yearlyPairColumn(header, stubCol)

  const history = []
  const yearlyTotals = []
  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i]
    const monthIndex = MONTH_INDEX_BY_NAME.get(normalizeLabel(row?.[0]))
    if (monthIndex !== undefined) {
      project.demand.monthShares[monthIndex] = toNumberOrUndefined(row[shareCol])
      project.demand.yearZeroOrders[monthIndex] = toNumberDashAsZero(row[stubCol])
    }
    const histYear = toNumberOrUndefined(row[histCol])
    const histTotal = toNumberOrUndefined(row[histCol + 1])
    if (histYear !== undefined && histTotal !== undefined) {
      history.push({ year: histYear, total: histTotal })
    }
    // The yearly list has one row per year the project gives. Every row is
    // read (no stop at the Total row), so lists longer than 12 rows still load.
    const rowYear = toNumberOrUndefined(row[yearlyCol])
    const rowTotal = toNumberOrUndefined(row[yearlyCol + 1])
    if (rowYear !== undefined && rowTotal !== undefined) {
      yearlyTotals.push({ year: rowYear, total: rowTotal })
    }
  }
  project.demand.history = history
  project.demand.yearlyTotals = checkCosYearlyTotals(yearlyTotals, report)
  project.demand.yearZeroYear = yearZero
  project.demand.yearZeroTotal = project.demand.yearlyTotals.find((row) => row.year === yearZero)?.total
}

/**
 * COs "Año Cero | Total" is a list of rows, not year columns, so it gets its
 * own checks: it must start at year zero and must not skip a year. Years
 * after the list ends are projected with "Demanda Anual" (warning only);
 * years past the horizon are dropped (they used to leak an extra 11th year
 * into the cash flow - an empty year that turned the TIR into NaN/1000%).
 */
function checkCosYearlyTotals(yearlyTotals, report) {
  const years = report.years
  const yearZero = years[0]
  const lastYear = years[years.length - 1]
  if (!yearlyTotals.length) {
    report.error('COs: the "Year Zero | Total" list is empty')
    return []
  }

  const sorted = [...yearlyTotals].sort((a, b) => a.year - b.year)
  if (!sorted.some((row) => row.year === yearZero)) {
    report.error(`COs: the "Year Zero | Total" list has no row for year zero ${yearZero}`)
  }

  const inHorizon = sorted.filter(({ year }) => year >= yearZero && year <= lastYear)
  for (let i = 1; i < inHorizon.length; i += 1) {
    if (inHorizon[i].year === inHorizon[i - 1].year) {
      report.error(`COs: the "Year Zero | Total" list repeats ${inHorizon[i].year}`)
    }
  }
  // Every year from year zero to the last one given must be present.
  const given = new Set(inHorizon.map((row) => row.year))
  const lastGiven = inHorizon[inHorizon.length - 1]?.year
  const skipped = []
  if (lastGiven !== undefined) {
    for (let year = yearZero; year <= lastGiven; year += 1) {
      if (!given.has(year)) skipped.push(year)
    }
  }
  if (skipped.length) {
    report.error(`COs: the "Year Zero | Total" list skips ${skipped.join(', ')}`)
  }

  const before = sorted.filter(({ year }) => year < yearZero).map(({ year }) => year)
  if (before.length) {
    report.warning(`COs: ${before.join(', ')} is before year zero ${yearZero} and was ignored`)
  }
  const beyond = sorted.filter(({ year }) => year > lastYear).map(({ year }) => year)
  if (beyond.length) {
    report.warning(`COs: ${beyond.join(', ')} is past the horizon (${yearZero}-${lastYear}) and was ignored`)
  }
  if (lastGiven !== undefined && lastGiven < lastYear) {
    report.warning(
      `COs: no total after ${lastGiven} - ${lastGiven + 1}-${lastYear} are projected with "Demanda Anual"`,
    )
  }
  return inHorizon
}

// Line params (Quality Yield etc.) are a single scalar per row (label in
// column A, values start at column B) - see LINE_LABELS above.
const LINE_YEAR_START_COL = 1  // B

// BUG FIX: the machine block's columns used to be hardcoded (code at a
// fixed index, etc.) - broke the moment the sheet got edited (columns
// added/reordered/moved to make room for the line-params block). Find the
// machine header row by its own label instead, wherever it actually sits,
// and read every other machine column relative to what THAT row's cells
// say they are - the block can move or gain/lose columns and this still
// finds it.
const MACHINE_HEADER_PATTERN = /^(linea|line)\s*\/?\s*(maquina|machine)/
// Prefix match: "Process Time (seconds)" and "Tiempo en segundos de cada proceso" both count.
const MACHINE_COLUMN_PREFIXES = [
  ['descripcion', 'description'],
  ['description', 'description'],
  ['tiempo en segundos', 'processSeconds'],
  ['process time', 'processSeconds'],
  ['operadores necesarios', 'operators'],
  ['operators required', 'operators'],
  ['tiempo de ciclo', 'cycleTime'],
  ['cycle time', 'cycleTime'],
]

function machineColumnField(cell) {
  const label = normalizeLabel(cell)
  return MACHINE_COLUMN_PREFIXES.find(([prefix]) => label.startsWith(prefix))?.[1] ?? null
}

/** Locates the machine table's header row and each column's real index, by label - not a fixed offset. */
function findMachineHeader(rows) {
  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex] ?? []
    const codeCol = row.findIndex((cell) => MACHINE_HEADER_PATTERN.test(normalizeLabel(cell)))
    if (codeCol === -1) continue
    const columns = { code: codeCol }
    row.forEach((cell, index) => {
      const field = machineColumnField(cell)
      if (field) columns[field] = index
    })
    return { rowIndex, columns, header: detectYearHeader(row) }
  }
  return null
}

export function readCapacidad(rows, project, report = createYearReport(project.timeline.years)) {
  const years = report.years
  // Line params: row 1 is the year header ("Capacidad de la línea | 2026 | ...").
  // Read by year against it; only a sheet without that header falls back to
  // the old "column B = year zero" positional read.
  const lineHeader = detectYearHeader(rows[0])
  const lineYearMap = lineHeader ? yearColumnMap(rows[0], years) : null
  if (lineHeader) {
    report.checkHeader('Capacidad · line parameters', lineHeader)
  } else {
    report.warning('Capacidad: no year header in row 1 - line parameters read by position from column B')
  }

  for (const row of rows.slice(1)) {
    const label = normalizeLabel(row?.[0])
    // The workbook's own "Anual Capacity" row is not an input (the app
    // recomputes it, see applyDerivedBase) - kept only so the coherence
    // checks can flag when the Excel's number and the app's formula disagree.
    if (lineYearMap && (label === 'anual capacity' || label === 'annual capacity')) {
      project.capacity.excelAnnualCapacity = seriesFromRow(row, lineYearMap, years)
      continue
    }
    if (label && !SKIP_LINE_LABELS.has(label) && LINE_LABELS[label]) {
      if (lineYearMap) {
        report.checkRowCells(`Capacidad · ${String(row[0]).trim()}`, row, lineYearMap)
        project.capacity.line[LINE_LABELS[label]] = seriesFromRow(row, lineYearMap, years)
      } else {
        project.capacity.line[LINE_LABELS[label]] = years.map(
          (_, index) => toNumberOrUndefined(row?.[LINE_YEAR_START_COL + index])
        )
      }
    }
  }

  const machineHeader = findMachineHeader(rows)
  if (!machineHeader) return
  const { rowIndex, columns, header } = machineHeader
  const yearMap = yearColumnMap(rows[rowIndex], years)
  report.checkHeader('Capacidad · machines', header)

  for (const row of rows.slice(rowIndex + 1)) {
    const code = toStringOrUndefined(row?.[columns.code])
    if (!code || normalizeLabel(code).startsWith('agregar')) continue
    report.checkRowCells(`Capacidad · machine ${code}`, row, yearMap)
    project.capacity.machines.push({
      code,
      description: toStringOrUndefined(row[columns.description]),
      processSeconds: toNumberOrUndefined(row[columns.processSeconds]),
      operators: toNumberOrUndefined(row[columns.operators]),
      cycleTime: toNumberOrUndefined(row[columns.cycleTime]),
      acquisitionByYear: seriesFromRow(row, yearMap, years),
    })
  }
}

const PRODUCT_LABELS = ['producto', 'product']
const SALE_PRICE_LABELS = ['costo de venta', 'cost of sales']

/** "Producto:" / "Product:" label in the BOM sheet; falls back to the first row. */
function productNameOf(rows) {
  const row = rows.find((candidate) => PRODUCT_LABELS.includes(normalizeLabel(candidate?.[0]).replace(/:$/, '')))
  return toStringOrUndefined((row ?? rows[0])?.[1]) ?? ''
}

/**
 * BOM sheet: parts are read below the header row (the one whose first cell is
 * "ID"), with columns found by label. Parts run until the first blank row
 * after the list starts.
 */
export function readBOM(rows, project) {
  project.bom.productName = productNameOf(rows)
  const headerIndex = rows.findIndex((row) => normalizeLabel(row?.[0]) === 'id')
  const start = headerIndex >= 0 ? headerIndex : 1
  const header = rows[start] ?? []
  const descriptionCol = pickColumn(header, ['description', 'descripcion'], 1)
  const quantityCol = pickColumn(header, ['quantity', 'cantidad'], 2)
  const costCol = pickColumn(header, ['cost', 'costo'], 3)
  const saleCol = pickColumn(header, SALE_PRICE_LABELS, 7)
  project.bom.salePrice = toNumberOrUndefined(header[saleCol + 1])

  for (const row of rows.slice(start + 1)) {
    const id = toStringOrUndefined(row?.[0])
    const description = toStringOrUndefined(row?.[descriptionCol])
    if (!id && !description) {
      if (project.bom.parts.length) break
      continue
    }
    project.bom.parts.push({
      id: id ?? '',
      description: description ?? '',
      quantity: toNumberOrUndefined(row[quantityCol]),
      cost: toNumberOrUndefined(row[costCol]),
    })
  }
}

/**
 * A row is a category header if ITS OWN cells are year values (2025, 2026...)
 * rather than money amounts - InputNovus isn't limited to the 3 categories
 * ASSET_BLOCKS knows by name (Edificios/Transporte/Computo), other projects'
 * Inversion sheets can have entirely different category names. Detecting the
 * header structurally (not by matching a fixed name list) means any category
 * name works. project.assets.byCategory captures ALL of them, generically;
 * project.assets.{transport,buildings,compute} keeps working exactly as
 * before (aliased in alongside, for the existing Cost Table/Income Statement/
 * Cash Flow pipeline that's hardcoded to those 3 names + machinery).
 */
export function readInversion(rows, project, report = createYearReport(project.timeline.years)) {
  const years = report.years
  let currentKey = null
  let currentCategory = null
  let yearMap = {}

  for (const row of rows) {
    const header = detectYearHeader(row)
    if (header) {
      currentCategory = toStringOrUndefined(row?.[0])
      yearMap = yearColumnMap(row, years)
      report.checkHeader(`Inversion · ${currentCategory ?? 'year header'}`, header)
      if (currentCategory) project.assets.byCategory[currentCategory] ??= []
      const label = normalizeLabel(row?.[0])
      const block = ASSET_BLOCKS.find((item) => label.startsWith(item.match))
      currentKey = block?.key ?? null
      continue
    }

    if (!currentCategory) continue
    const name = toStringOrUndefined(row?.[0])
    if (!name) {
      if (isBlank(row?.[1])) {
        currentKey = null
        currentCategory = null
      }
      continue
    }

    // BUG FIX: an asset's acquisition value is the SAME book value repeated
    // across every year column (see assetSchedule.js's own documented
    // convention) - if one year's header cell doesn't match a HORIZON_YEARS
    // number (e.g. it's formatted as a date in the Excel, not a plain
    // number - `raw: true` then reads its date serial instead of the year),
    // yearColumnMap never maps that column, and seriesFromRow leaves that
    // year `undefined` - which mapAssetsToYears/yearMapFromSeries defaults
    // to 0, wiping out the asset's whole gross value for that year alone
    // (e.g. 2035 dropping straight to $0 while every other year stayed
    // correct). Forward-fill from the last real value found instead of
    // trusting every column's header cell individually.
    report.checkRowCells(`Inversion · ${currentCategory} · ${name}`, row, yearMap)
    const rawSeries = seriesFromRow(row, yearMap, years)
    let lastKnownValue
    const acquisitionByYear = rawSeries.map((value) => {
      if (value !== undefined) lastKnownValue = value
      return value !== undefined ? value : lastKnownValue
    })

    const asset = { name, acquisitionByYear }
    project.assets.byCategory[currentCategory].push(asset)
    if (currentKey) project.assets[currentKey].push(asset)
  }
}

const EMPLOYEE_HEADER = {
  nombre: 'name',
  name: 'name',
  tipo: 'type',
  type: 'type',
  percepcion: 'percepcion',
  earnings: 'percepcion',
  imss: 'imss',
  infonavit: 'infonavit',
  'vales de despensa': 'valesDespensa',
  'grocery vouchers': 'valesDespensa',
  'prima vacacional': 'primaVacacional',
  'vacation premium': 'primaVacacional',
  aguinaldo: 'aguinaldo',
  'christmas bonus': 'aguinaldo',
  'fondo de ahorro': 'fondoAhorro',
  'savings fund': 'fondoAhorro',
  comedor: 'comedor',
  cafeteria: 'comedor',
  isr: 'isr',
  cantidad: 'cantidad',
  quantity: 'cantidad',
}

// Prefix match, so "Christmas Bonus (Aguinaldo)" and a shorter "Christmas Bonus" both count.
function employeeColumnIndex(headerRow, label) {
  return (headerRow ?? []).findIndex((cell) => normalizeLabel(cell).startsWith(label))
}

/**
 * Tabular Empleados_2 sheet (Nombre, Tipo, Percepcion, ..., Cantidad).
 */
export function readEmpleados(rows, project) {
  const header = rows[0] ?? []
  const columns = {}
  for (const [label, field] of Object.entries(EMPLOYEE_HEADER)) {
    const index = employeeColumnIndex(header, label)
    if (index >= 0) columns[field] = index
  }

  const nameCol = columns.name ?? 0
  const typeCol = columns.type ?? 1
  const percepcionCol = columns.percepcion ?? 2
  const cantidadCol = columns.cantidad

  for (const row of rows.slice(1)) {
    const name = toStringOrUndefined(row?.[nameCol])
    if (!name) break
    project.employees.push({
      name,
      type: toStringOrUndefined(row[typeCol]),
      percepcion: toNumberOrUndefined(row[percepcionCol]),
      imss: toNumberOrUndefined(row[columns.imss ?? 3]),
      infonavit: toNumberOrUndefined(row[columns.infonavit ?? 4]),
      valesDespensa: toNumberOrUndefined(row[columns.valesDespensa ?? 5]),
      primaVacacional: toNumberOrUndefined(row[columns.primaVacacional ?? 6]),
      aguinaldo: toNumberOrUndefined(row[columns.aguinaldo ?? 7]),
      fondoAhorro: toNumberOrUndefined(row[columns.fondoAhorro ?? 8]),
      comedor: toNumberOrUndefined(row[columns.comedor ?? 9]),
      isr: toNumberOrUndefined(row[columns.isr ?? 10]),
      cantidad: toNumberOrUndefined(row[cantidadCol]) ?? 1,
    })
  }

  logger.debug('readEmpleados: raw rows parsed from the "Empleados_2" sheet', {
    rowsInSheet: rows.length,
    parsedEmployees: project.employees.map((e) => ({ name: e.name, type: e.type, cantidad: e.cantidad })),
  })
}

/** Services sheet: columns found by header label (Spanish or English), with the old positions as fallback. */
export function readServicios(rows, project) {
  const header = rows[0] ?? []
  const categoryCol = pickColumnStartingWith(header, ['expense category', 'categoria de gasto', 'categoria'], 0)
  const subcategoryCol = pickColumnStartingWith(header, ['subcategory', 'subcategoria'], 1)
  const descriptionCol = pickColumnStartingWith(header, ['description', 'descripcion'], 2)
  const monthlyCol = pickColumnStartingWith(header, ['estimated monthly', 'monto mensual', 'rango mensual'], 3)
  const notesCol = pickColumnStartingWith(header, ['notes', 'notas'], 4)

  let category
  for (const row of rows.slice(1)) {
    const subcategory = toStringOrUndefined(row?.[subcategoryCol])
    const description = toStringOrUndefined(row?.[descriptionCol])
    if (!subcategory && !description) {
      if (project.services.length) break
      continue
    }
    const nextCategory = toStringOrUndefined(row?.[categoryCol])
    if (nextCategory) category = nextCategory
    if (SKIP_SERVICES_SUBCATEGORY.test(subcategory ?? '')) continue
    project.services.push({
      category: category ?? '',
      subcategory: subcategory ?? '',
      description: description ?? '',
      monthlyAmount: toNumberOrUndefined(row[monthlyCol]),
      // BUG FIX: ServicesTable's "Notes and Considerations" column (added
      // 2026-09-01) was never fed by the parser - column E was never read.
      notes: toStringOrUndefined(row[notesCol]) ?? '',
    })
  }
}
