import React from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { Table, TableBody, TableCell, TableHead, TableRow, IconButton, TextField } from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import DeleteOutline from '@mui/icons-material/DeleteOutline'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import formatCurrency from '@/utils/sims/program/formatCurrency.util'
import InfoTooltip from '@/components/global/InfoTooltip'

// Same Tailwind look as components/global/TableContainer.jsx (the shared
// card+table shell for financial data) - kept as its own component here
// because this one needs double-click-to-edit + hover add/delete, which
// TableContainer doesn't support.
const CELL_PAD = 'px-2 py-2'

// Kill switch for the add-row/edit-value UI across every table that uses
// EditableTable. Flip back to true to restore - no other change needed,
// Redux slice / useTableRowsSync / row_table persistence are untouched.
const ROWS_EDITABLE = false

// Full figure, rounded only to cents (2 decimals) - no K/M abbreviation,
// that throws away real precision on values like 1996263.45414.
function defaultFormat(value, currency) {
  return formatCurrency(value, currency, 2);
}

function parseCellInput(raw) {
  const cleaned = String(raw).trim().replace(/,/g, '')
  const value = Number(cleaned)
  return Number.isFinite(value) ? value : 0
}

function valueColorClass(value) {
  const isEmpty = value === undefined || value === null || value === ''
  if (isEmpty) return 'text-slate-300'
  return value < 0 ? 'text-rose-600' : 'text-emerald-700'
}

/**
 * Double-click a value to edit it inline; Enter/blur commits, Escape cancels.
 * `editable` defaults to the global ROWS_EDITABLE switch; a fixed row marked
 * `editable: true` (see EditableTable's `rows`) is editable even while the
 * switch is off.
 */
function EditableValueCell({ value, onCommit, formatValue, currency, editable = ROWS_EDITABLE }) {
  const [editing, setEditing] = React.useState(false)
  const [draft, setDraft] = React.useState('')

  const startEditing = () => {
    setDraft(String(value ?? ''))
    setEditing(true)
  }

  const commit = () => {
    onCommit(parseCellInput(draft))
    setEditing(false)
  }

  if (editing) {
    return (
      <TableCell align="right" className={CELL_PAD}>
        <TextField
          autoFocus
          size="small"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commit()
            if (event.key === 'Escape') setEditing(false)
          }}
          inputProps={{ style: { textAlign: 'right' } }}
          sx={{ width: 130 }}
        />
      </TableCell>
    )
  }

  return (
    <TableCell
      align="right"
      onDoubleClick={editable ? startEditing : undefined}
      title={editable ? 'Double-click to edit' : undefined}
      className={`${CELL_PAD} whitespace-nowrap ${editable ? 'cursor-text' : ''}`}
    >
      <span
        className={`tabular-nums ${valueColorClass(value)} ${
          editable ? 'border-b border-dashed border-slate-300' : ''
        }`}
      >
        {formatValue(value, currency)}
      </span>
    </TableCell>
  )
}

function EditableLabelCell({ label, onCommit }) {
  const [editing, setEditing] = React.useState(false)
  const [draft, setDraft] = React.useState(label)

  const startEditing = () => {
    setDraft(label)
    setEditing(true)
  }

  const commit = () => {
    if (draft.trim()) onCommit(draft.trim())
    setEditing(false)
  }

  if (editing) {
    return (
      <TableCell className={CELL_PAD}>
        <TextField
          autoFocus
          size="small"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commit()
            if (event.key === 'Escape') setEditing(false)
          }}
        />
      </TableCell>
    )
  }

  return (
    <TableCell
      onDoubleClick={ROWS_EDITABLE ? startEditing : undefined}
      className={`${CELL_PAD} whitespace-nowrap ${ROWS_EDITABLE ? 'cursor-text' : ''} font-medium text-slate-700`}
    >
      {label}
    </TableCell>
  )
}

/**
 * Generic editable table: fixed rows (read from `getValue`, double-click to
 * override) + user-addable/removable custom rows, backed by an
 * EditableTableSlice instance. Drop this in for any new table instead of
 * rebuilding hover/add/delete/edit from scratch - just declare `rows`,
 * `columns` and how to read a value, same as CostOfSalesTable does.
 *
 * Add/delete row controls live in their own column at the START of each row
 * (before Concept), not the end - easier to reach without scrolling right on
 * a table with many year columns.
 *
 * @param {string} title
 * @param {import('@/store/EditableTableSlice').EditableTableSlice} slice
 * @param {{key: string|number, label: string|number}[]} columns
 * @param {{key: string, label: string, editable?: boolean}[]} rows - fixed rows, not deletable.
 *   `editable: true` lets the user override that row's cells even while
 *   ROWS_EDITABLE is off - persist those overrides with useOverridesSync.
 * @param {(rowKey: string, columnKey: string|number) => number} getValue
 * @param {string} [totalLabel]
 * @param {(value: number) => string} [formatValue]
 * @param {{key: string, label: string, compute: (effectiveTotal: number, columnKey: string|number) => number}[]} [summaryRows]
 *   Read-only derived rows rendered after the Total row (e.g. Gross Profit) -
 *   not editable, not counted into the Total sum, recomputed live from the
 *   already override-aware column total so they stay in sync with edits.
 * @param {boolean} [showTotal=true] false for a statement whose rows are not
 *   summed (an income statement already has its own subtotal rows).
 * @param {(rowKey: string, columnKey: string|number, value: number) => void} [onEditCell]
 *   Without a `slice`: an `editable` cell's edit goes here (the caller owns
 *   the value and recalculates), not to a Redux override.
 *
 * A row may also carry `formatValue` (its own format, e.g. %),
 * `emphasis: true` (a subtotal: bold, top border) and `tooltip` (ⓘ next to
 * its label).
 */
const NO_OVERRIDES = {}
const NO_CUSTOM_ROWS = []
const selectNoOverrides = () => NO_OVERRIDES
const selectNoCustomRows = () => NO_CUSTOM_ROWS

function EditableTable({
  title, slice, columns, rows, getValue, totalLabel = 'Total', formatValue = defaultFormat, summaryRows = [], currency,
  showTotal = true, onEditCell,
}) {
  const dispatch = useDispatch()
  const overrides = useSelector(slice ? slice.selectOverrides : selectNoOverrides)
  const customRows = useSelector(slice ? slice.selectCustomRows : selectNoCustomRows)
  const [totalExpanded, setTotalExpanded] = React.useState(false)

  const effectiveValue = (rowKey, columnKey, computedValue) => {
    const key = `${rowKey}:${columnKey}`
    return key in overrides ? overrides[key] : computedValue
  }

  const commitCell = (rowKey, columnKey, value) =>
    slice ? dispatch(slice.actions.setOverride({ rowKey, columnKey, value })) : onEditCell?.(rowKey, columnKey, value)

  const totalsByColumn = columns.map(({ key: columnKey }) => {
    if (!showTotal) return 0
    if (!slice) return rows.reduce((sum, row) => sum + (Number(getValue(row.key, columnKey)) || 0), 0)
    return slice.effectiveTotal({ overrides, customRows }, rows, getValue, columnKey)
  })

  const totalFormula = [...rows.map((row) => row.label), ...customRows.map((row) => row.label)].join(' + ')

  return (
    <section className="mt-3 rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.02]">
      {title && (
        <div className="border-b border-slate-100 px-6 py-4">
          <h3 className="text-[19px] font-semibold text-slate-900">{title}</h3>
        </div>
      )}

      <div className="overflow-x-auto">
        <Table size="small" className="w-full border-collapse text-[15px]">
          <TableHead>
            <TableRow className="border-b border-slate-200 bg-slate-50/60">
              <TableCell sx={{ width: 64 }} />
              <TableCell className={`${CELL_PAD} whitespace-nowrap text-[14px] font-medium text-slate-500`}>
                Concept
              </TableCell>
              {columns.map(({ key, label }) => (
                <TableCell
                  key={key}
                  align="right"
                  className={`${CELL_PAD} whitespace-nowrap text-[14px] font-medium text-slate-500`}
                >
                  {label}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((row, rowIndex) => (
              <TableRow
                key={row.key}
                className={`group transition-colors hover:bg-slate-50/60 ${rowIndex % 2 === 1 ? 'bg-slate-50/30' : ''}`}
                sx={row.emphasis ? { '& > td': { fontWeight: 700, borderTop: '1px solid #cbd5e1' } } : undefined}
              >
                <TableCell align="right" className={CELL_PAD}>
                  {ROWS_EDITABLE && slice && (
                    <IconButton
                      size="small"
                      aria-label="add row"
                      onClick={() => dispatch(slice.actions.addCustomRow())}
                      className="opacity-0 transition-opacity group-hover:opacity-100"
                    >
                      <AddIcon fontSize="small" />
                    </IconButton>
                  )}
                </TableCell>
                <TableCell className={`${CELL_PAD} whitespace-nowrap ${row.emphasis ? 'text-slate-900' : 'text-slate-700'}`}>
                  <span className="inline-flex items-center">
                    {row.label}
                    <InfoTooltip title={row.tooltip} />
                  </span>
                </TableCell>
                {columns.map(({ key: columnKey }) => (
                  <EditableValueCell
                    key={columnKey}
                    value={effectiveValue(row.key, columnKey, getValue(row.key, columnKey))}
                    onCommit={(value) => commitCell(row.key, columnKey, value)}
                    formatValue={row.formatValue ?? formatValue}
                    currency={currency}
                    editable={(ROWS_EDITABLE && Boolean(slice)) || Boolean(row.editable)}
                  />
                ))}
              </TableRow>
            ))}

            {customRows.map((customRow) => (
              <TableRow key={customRow.id} className="group transition-colors hover:bg-slate-50/60">
                <TableCell align="right" className={`${CELL_PAD} whitespace-nowrap`}>
                  {ROWS_EDITABLE && (
                    <>
                      <IconButton
                        size="small"
                        aria-label="add row"
                        onClick={() => dispatch(slice.actions.addCustomRow())}
                        className="opacity-0 transition-opacity group-hover:opacity-100"
                      >
                        <AddIcon fontSize="small" />
                      </IconButton>
                      <IconButton
                        size="small"
                        aria-label="delete row"
                        onClick={() => dispatch(slice.actions.removeCustomRow(customRow.id))}
                        className="opacity-0 transition-opacity group-hover:opacity-100"
                      >
                        <DeleteOutline fontSize="small" />
                      </IconButton>
                    </>
                  )}
                </TableCell>
                <EditableLabelCell
                  label={customRow.label}
                  onCommit={(label) => dispatch(slice.actions.setCustomRowLabel({ id: customRow.id, label }))}
                />
                {columns.map(({ key: columnKey }) => (
                  <EditableValueCell
                    key={columnKey}
                    value={customRow.values[columnKey] || 0}
                    onCommit={(value) => dispatch(
                      slice.actions.setCustomRowValue({ id: customRow.id, columnKey, value })
                    )}
                    formatValue={formatValue}
                    currency={currency}
                  />
                ))}
              </TableRow>
            ))}

            {rows.length === 0 && customRows.length === 0 && (
              <TableRow>
                <TableCell align="right" className={CELL_PAD}>
                  {ROWS_EDITABLE && (
                    <IconButton
                      size="small"
                      aria-label="add row"
                      onClick={() => dispatch(slice.actions.addCustomRow())}
                    >
                      <AddIcon fontSize="small" />
                    </IconButton>
                  )}
                </TableCell>
                <TableCell colSpan={columns.length + 1} className={`${CELL_PAD} whitespace-nowrap italic text-slate-400`}>
                  No rows yet
                </TableCell>
              </TableRow>
            )}

            {showTotal && <TableRow className="bg-slate-50/80">
              <TableCell className="border-t border-slate-300" />
              <TableCell className={`${CELL_PAD} whitespace-nowrap border-t border-slate-300 font-semibold text-slate-900`}>
                <span className="inline-flex items-center gap-1">
                  <IconButton
                    size="small"
                    aria-label={totalExpanded ? 'collapse' : 'expand'}
                    onClick={() => setTotalExpanded((prev) => !prev)}
                    className="!p-0.5"
                  >
                    <ExpandMoreIcon
                      fontSize="small"
                      className={`transition-transform ${totalExpanded ? 'rotate-180' : ''}`}
                    />
                  </IconButton>
                  {totalLabel}
                </span>
              </TableCell>
              {columns.map(({ key: columnKey }, index) => (
                <TableCell
                  key={columnKey}
                  align="right"
                  className={`${CELL_PAD} whitespace-nowrap border-t border-slate-300 font-semibold text-slate-900`}
                >
                  {formatValue(totalsByColumn[index], currency)}
                </TableCell>
              ))}
            </TableRow>}

            {showTotal && totalExpanded && (
              <TableRow className="bg-slate-50/50">
                <TableCell colSpan={columns.length + 2} className="whitespace-nowrap py-1.5 pl-9 pr-2 italic text-slate-500">
                  = {totalFormula}
                </TableCell>
              </TableRow>
            )}

            {summaryRows.map(({ key, label, compute }) => (
              <TableRow key={key}>
                <TableCell />
                <TableCell className={`${CELL_PAD} whitespace-nowrap font-medium text-slate-700`}>{label}</TableCell>
                {columns.map(({ key: columnKey }, index) => {
                  const value = compute(totalsByColumn[index], columnKey)
                  return (
                    <TableCell key={columnKey} align="right" className={`${CELL_PAD} whitespace-nowrap`}>
                      <span className={`tabular-nums font-medium ${valueColorClass(value)}`}>{formatValue(value, currency)}</span>
                    </TableCell>
                  )
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  )
}

export default EditableTable
