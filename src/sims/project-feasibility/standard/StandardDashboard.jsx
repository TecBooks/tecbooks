import React from 'react'
import { useQuery } from '@tanstack/react-query'
import { Alert, Box, Button, Chip, Grid, TextField, Typography } from '@mui/material'
import CollapsibleSection from '@/components/global/CollapsibleSection'
import EditableTable from '@/components/global/EditableTable'
import StatCard from '@/components/global/StatCard.jsx'
import RatiosChart from '@/components/sims/program/RatiosChart.jsx'
import formatCurrency from '@/utils/sims/program/formatCurrency.util'
import useStandardEdits from '@/hooks/sims/project/useStandardEdits.js'
import convertCurrency from '../utils/currencyExchange'
import NetFlowChart from '../costTable/NetFlowChart.jsx'
import BreakEvenChart from '../costTable/BreakEvenChart.jsx'
import { feasibilityModelFor } from '../domain/model.js'
import { financialRatios } from '../domain/statements/financialRatios.js'
import { statementTable } from './standardTabs.js'
import { resolveLayout } from './standardLayout.js'
import { cbmWithEdits, editKey, inputTables } from './standardEdits.js'

/** The workbooks' own currency: Standard templates are in Mexican pesos. */
const BASE_CURRENCY = 'MXN'


const CHART_COLORS = ['#1f6f8b', '#c0392b', '#8e44ad', '#16a085', '#d35400', '#2c3e50', '#27ae60', '#e67e22', '#7f8c8d', '#2980b9', '#b7950b', '#a93226', '#117864', '#6c3483']

const formatPct = (value) => (Number.isFinite(value) ? `${(value * 100).toFixed(2)}%` : 'N/A')

const FORMATTERS = {
  percent: (value) => formatPct(Number(value)),
  times: (value) => (Number.isFinite(Number(value)) ? `${Number(value).toFixed(2)}×` : '—'),
  number: (value) => (Number.isFinite(Number(value)) ? Number(value).toLocaleString('en-US', { maximumFractionDigits: 2 }) : '—'),
}

function formatInput(value) {
  if (value === undefined || value === null || value === '') return '—'
  if (typeof value !== 'number') return String(value)
  return value.toLocaleString('en-US', { maximumFractionDigits: 6 })
}

const isPercentUnit = (unit) => typeof unit === 'string' && unit.trim().startsWith('%')

function formatInputPct(value) {
  if (typeof value !== 'number') return formatInput(value)
  return `${(value * 100).toLocaleString('en-US', { maximumFractionDigits: 4 })}%`
}

/** Value of an input table cell (`c:<column id>` or a year). */
function inputValue(table, rowKey, column) {
  const row = table?.rows[Number(rowKey)]
  if (!row) return undefined
  return String(column).startsWith('c:') ? row.cells[String(column).slice(2)] : row.byYear?.[column]
}

/** A Statement's rows (`rowKeys`) as one table; money × the currency rate. Also used by TransformativeOperations. */
export function StatementItem({ statement, item, rate, currency }) {
  const table = statementTable(statement, { rate, rowKeys: item.rowKeys })
  if (!table) return null
  const rows = table.rows.map((row) => ({
    ...row,
    formatValue: row.format === 'money' ? (value) => formatCurrency(value, currency, 2) : FORMATTERS[row.format],
  }))
  return <EditableTable title={item.title} columns={table.columns} rows={rows} getValue={table.getValue} showTotal={false} currency={currency} />
}

/** An input table of the workbook, edited in place (double-click) when `canEdit(sheet)`. */
function InputItem({ item, tables, setEdit, canEdit }) {
  const table = tables.edited.get(`${item.sheet}\u0000${item.tableIndex}`)
  const before = tables.original.get(`${item.sheet}\u0000${item.tableIndex}`)
  if (!table) return null
  const editable = canEdit(item.sheet)
  return (
    <EditableTable
      title={table.title}
      columns={table.columns}
      rows={table.rows.map((row) => ({
        key: row.key,
        label: row.label,
        tooltip: typeof row.cells.note === 'string' ? row.cells.note : undefined,
        editable,
        // Rows whose unit is a percentage ("% per year", "% of revenue"...) read as %, edited as the decimal.
        formatValue: isPercentUnit(row.cells.unit) ? formatInputPct : formatInput,
      }))}
      getValue={(rowKey, column) => inputValue(table, rowKey, column)}
      onEditCell={(rowKey, column, value) => {
        if (value === inputValue(before, rowKey, column)) return
        setEdit(editKey(item.sheet, item.tableIndex, Number(rowKey), column), value)
      }}
      showTotal={false}
    />
  )
}

function EvaluationItem({ evaluation, rate, currency }) {
  const money = (value) => formatCurrency(value * rate, currency, 2)
  const decision =
    evaluation.accepted === null || evaluation.accepted === undefined
      ? { label: 'No decision: the cash flows never turn negative (nothing to recover)', color: 'default' }
      : evaluation.accepted
        ? { label: 'Project Accepted', color: 'success' }
        : { label: 'Project Rejected', color: 'error' }
  return (
    <Box sx={{ mt: 2 }}>
      <Grid container spacing={2} alignItems="stretch">
        <Grid item xs={6} sm={3} md={2}><StatCard label="MARR" value={formatPct(evaluation.trema)} highlight /></Grid>
        <Grid item xs={6} sm={3} md={2}><StatCard label="IRR" value={evaluation.projectIrr === null ? 'N/A' : formatPct(evaluation.projectIrr)} highlight /></Grid>
        <Grid item xs={6} sm={3} md={3}><StatCard label="NPV" value={money(evaluation.projectNpv)} highlight /></Grid>
        <Grid item xs={6} sm={3} md={2}>
          <StatCard label="Payback" value={evaluation.paybackYears === null ? 'Not recovered' : `${evaluation.paybackYears} years`} />
        </Grid>
        {evaluation.equityIrr !== undefined && (
          <>
            <Grid item xs={6} sm={3} md={2}><StatCard label="Equity IRR" value={evaluation.equityIrr === null ? 'N/A' : formatPct(evaluation.equityIrr)} /></Grid>
            <Grid item xs={6} sm={3} md={3}><StatCard label="Equity NPV" value={money(evaluation.equityNpv)} /></Grid>
          </>
        )}
        <Grid item xs={12} md="auto" sx={{ display: 'flex', alignItems: 'center' }}>
          <Chip label={decision.label} color={decision.color} sx={{ fontWeight: 700, fontSize: 15 }} />
        </Grid>
      </Grid>
    </Box>
  )
}

/** Where the workbook keeps the break-even target profit (Industry › breakeven_target_profit). */
function targetProfitCell(sheets) {
  for (const [sheetName, sheet] of Object.entries(sheets ?? {})) {
    for (const [tableIndex, table] of (sheet.tables ?? []).entries()) {
      const rowIndex = table.rows.findIndex((row) => row.key === 'breakeven_target_profit')
      if (rowIndex >= 0) return { sheet: sheetName, key: editKey(sheetName, tableIndex, rowIndex, 'c:value'), value: table.rows[rowIndex].cells.value }
    }
  }
  return null
}

function BreakEvenItem({ breakEven, sheets, setEdit, canEdit, rate, currency }) {
  const money = (value) => (value === null || value === undefined ? 'N/A' : formatCurrency(value * rate, currency, 2))
  const units = (value) => (value === null || value === undefined ? 'N/A' : FORMATTERS.number(value))
  const cell = targetProfitCell(sheets)
  const target = cell && canEdit(cell.sheet) ? cell : null
  const [draft, setDraft] = React.useState(target?.value ?? '')
  React.useEffect(() => setDraft(target?.value ?? ''), [target?.value])
  const commit = () => {
    const value = Number(draft)
    if (target && draft !== '' && Number.isFinite(value) && value !== target.value) setEdit(target.key, value)
  }
  return (
    <Box>
      <Typography sx={{ fontSize: 17.5, color: '#64748b', mb: 2 }}>
        Break-even for {breakEven.year}: fixed costs, variable cost per unit and the sales volume / revenue needed to cover them (plus
        your desired profit target).
      </Typography>
      <Grid container spacing={2}>
        <Grid item xs={6} sm={4} md={3}><StatCard label="Annual Fixed Costs" value={money(breakEven.fixedCosts)} /></Grid>
        <Grid item xs={6} sm={4} md={3}><StatCard label="Variable Cost / Unit" value={money(breakEven.variableUnitCost)} /></Grid>
        <Grid item xs={6} sm={4} md={3}><StatCard label="Sale Price" value={money(breakEven.price)} /></Grid>
        <Grid item xs={6} sm={4} md={3}><StatCard label="Break-even Units" value={units(breakEven.units)} highlight /></Grid>
        <Grid item xs={6} sm={4} md={3}><StatCard label="Break-even Revenue" value={money(breakEven.revenue)} highlight /></Grid>
        <Grid item xs={6} sm={4} md={3}><StatCard label="Units for Desired Profit" value={units(breakEven.targetUnits)} highlight /></Grid>
        <Grid item xs={6} sm={4} md={3}><StatCard label="Revenue for Desired Profit" value={money(breakEven.targetRevenue)} highlight /></Grid>
      </Grid>
      {target && (
        <TextField
          label={`Desired profit (${BASE_CURRENCY})`}
          size="small"
          type="number"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => event.key === 'Enter' && commit()}
          sx={{ mt: 2, width: 260 }}
        />
      )}
      {breakEven.units !== null && (
        <BreakEvenChart
          fixedCosts={breakEven.fixedCosts * rate}
          variableCostPerUnit={breakEven.variableUnitCost * rate}
          salePrice={breakEven.price * rate}
          breakEvenUnits={breakEven.units}
          currency={currency}
          title="Break-even Point"
        />
      )}
    </Box>
  )
}

function InvestmentSummaryItem({ summary, rate, currency }) {
  const money = (value) => formatCurrency(value * rate, currency, 2)
  return (
    <Grid container spacing={2} sx={{ mb: 1 }}>
      <Grid item xs={6} sm={3}><StatCard label="Fixed assets, year 1" value={money(summary.fixed_assets_year1)} /></Grid>
      <Grid item xs={6} sm={3}><StatCard label="Working capital" value={money(summary.working_capital)} /></Grid>
      <Grid item xs={6} sm={3}><StatCard label="Total investment" value={money(summary.total_investment)} highlight /></Grid>
      <Grid item xs={6} sm={3}><StatCard label="Loan" value={money(summary.loan_amount)} /></Grid>
    </Grid>
  )
}

/** KPI Trend of the ratio tables of the same tab. */
function KpiChartItem({ tab, statements }) {
  const { series, valuesByKey, years } = React.useMemo(() => {
    const items = tab.sections.flatMap((section) => section.items).filter((item) => item.type === 'statement' && ['ratios', 'indicators'].includes(item.statementKey))
    const chartSeries = []
    const values = {}
    let chartYears = []
    for (const item of items) {
      const json = statements[item.statementKey].toJSON()
      chartYears = json.years
      for (const row of json.rows.filter((candidate) => item.rowKeys.includes(candidate.key))) {
        const key = `${item.statementKey}:${row.key}`
        chartSeries.push({ key, name: row.label, color: CHART_COLORS[chartSeries.length % CHART_COLORS.length] })
        values[key] = row.byYear
      }
    }
    return { series: chartSeries, valuesByKey: values, years: chartYears }
  }, [tab, statements])
  return <RatiosChart years={years} valuesByKey={valuesByKey} series={series} />
}

function SectionItem({ item, tab, statements, tables, sheets, setEdit, canEdit, rate, currency }) {
  switch (item.type) {
    case 'statement':
      return <StatementItem statement={statements[item.statementKey]} item={item} rate={rate} currency={currency} />
    case 'inputs':
      return <InputItem item={item} tables={tables} setEdit={setEdit} canEdit={canEdit} />
    case 'evaluation':
      return <EvaluationItem evaluation={statements.evaluation} rate={rate} currency={currency} />
    case 'breakEven':
      return (
        <BreakEvenItem breakEven={statements.evaluation.breakEven} sheets={sheets} setEdit={setEdit} canEdit={canEdit} rate={rate} currency={currency} />
      )
    case 'investmentSummary':
      return <InvestmentSummaryItem summary={statements.investmentSummary} rate={rate} currency={currency} />
    case 'netFlow': {
      const row = statements.evaluationFlows.toJSON().rows.find((candidate) => candidate.key === 'ev_free_cash_flow')
      const flow = Object.fromEntries(Object.entries(row.byYear).map(([year, value]) => [year, value * rate]))
      return <NetFlowChart flowByYear={flow} currency={currency} title="Net Flow" />
    }
    case 'kpiChart':
      return <KpiChartItem tab={tab} statements={statements} />
    default:
      return null
  }
}

const tablesByKey = (sheets) =>
  new Map(inputTables(sheets).flatMap((sheet) => sheet.tables.map((table) => [`${sheet.name}\u0000${table.tableIndex}`, table])))

const EVERY_SHEET = () => true

/** Calculator: the user's own input edits, saved per project (useStandardEdits). */
function CalculatorStandardDashboard({ project, ...props }) {
  const { edits, setEdit, resetEdits } = useStandardEdits(project.gameId)
  return <StandardDashboardView {...props} edits={edits} setEdit={setEdit} resetEdits={resetEdits} canEdit={EVERY_SHEET} />
}

/**
 * Dashboard of a Standard family project, laid out like the official
 * template's (standardLayout.js): statements recalculated from the uploaded
 * inputs + the input edits, inputs edited inside the tab that uses them.
 *
 * Calculator: the user's edits, saved per project. Game (`game` prop, the
 * room's edits over the websocket): `{ baseEdits, edits, setEdit, resetEdits,
 * canEdit(sheet) }` - `baseEdits` are applied but not this viewer's to undo
 * (the teacher's PREMISES for a team), `edits` are this viewer's own.
 */
function StandardDashboard({ game, ...props }) {
  if (!game) return <CalculatorStandardDashboard {...props} />
  return (
    <StandardDashboardView
      {...props}
      baseEdits={game.baseEdits}
      edits={game.edits ?? {}}
      setEdit={game.setEdit}
      resetEdits={game.resetEdits}
      canEdit={game.canEdit ?? (() => false)}
    />
  )
}

function StandardDashboardView({ tab, cbm, currency, baseEdits, edits, setEdit, resetEdits, canEdit }) {
  const allEdits = React.useMemo(() => ({ ...(baseEdits ?? {}), ...edits }), [baseEdits, edits])
  const editedCbm = React.useMemo(() => cbmWithEdits(cbm, allEdits), [cbm, allEdits])
  const result = React.useMemo(() => {
    try {
      const model = feasibilityModelFor(editedCbm)
      const statements = { ...model.statements() }
      // Families whose template has no ratios get the Real Estate formulas over their own statements.
      if (!statements.indicators?.has?.('rt_current_ratio')) statements.ratios = financialRatios(statements) ?? undefined
      const layout = resolveLayout(editedCbm.metadata.family, { statements, sheets: editedCbm.standard.sheets })
      return { model, statements, layout }
    } catch (error) {
      return { error }
    }
  }, [editedCbm])
  const tables = React.useMemo(
    () => ({
      edited: tablesByKey(editedCbm.standard.sheets),
      original: tablesByKey(cbmWithEdits(cbm, baseEdits ?? {}).standard.sheets),
    }),
    [editedCbm, cbm, baseEdits],
  )
  const { data: rate = 1, isError: rateError } = useQuery({
    queryKey: ['currency-rate', BASE_CURRENCY, currency],
    queryFn: () => convertCurrency(BASE_CURRENCY, currency),
    staleTime: 60 * 60 * 1000,
  })

  if (result.error) {
    return (
      <Alert severity="error" sx={{ fontSize: 18 }}>
        This project&apos;s statements could not be calculated: {result.error.message}
      </Alert>
    )
  }

  const { statements, layout } = result
  const activeTab = layout.find((candidate) => candidate.id === tab.id) ?? layout[0]
  const editCount = resetEdits ? Object.keys(edits).length : 0
  const hasInputs = activeTab.sections.some((section) => section.items.some((item) => item.type === 'inputs'))

  return (
    <Box>
      {statements.warnings?.length > 0 && (
        <Alert severity="warning" sx={{ mb: 2, fontSize: 16 }}>
          {statements.warnings.join(' · ')}
        </Alert>
      )}
      {rateError && (
        <Alert severity="warning" sx={{ mb: 2, fontSize: 16 }}>
          The exchange rate could not be loaded: amounts are shown in {BASE_CURRENCY}.
        </Alert>
      )}
      {(activeTab.intro || (hasInputs && editCount > 0)) && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 2, px: 1.5 }}>
          {activeTab.intro && (
            <Typography sx={{ fontSize: 17.5, color: '#64748b' }}>
              {activeTab.intro}
              {hasInputs && ` Inputs are in the workbook's units (${BASE_CURRENCY} for amounts).`}
            </Typography>
          )}
          {hasInputs && editCount > 0 && (
            <Button variant="outlined" size="small" onClick={resetEdits} sx={{ ml: 'auto', whiteSpace: 'nowrap' }}>
              Undo {editCount} change{editCount === 1 ? '' : 's'}
            </Button>
          )}
        </Box>
      )}

      {activeTab.sections.length === 0 && (
        <Alert severity="info" sx={{ fontSize: 16 }}>
          This workbook has nothing for this tab.
        </Alert>
      )}

      {activeTab.sections.map((section, index) => {
        return (
          <CollapsibleSection key={section.id} title={section.title} defaultExpanded={index < 2}>
            {section.intro && <Typography sx={{ fontSize: 17.5, color: '#64748b', mb: 1 }}>{section.intro}</Typography>}
            {section.items.map((item, itemIndex) => (
              <SectionItem
                key={`${itemIndex}-${item.type}-${item.statementKey ?? item.sheet ?? ''}`}
                item={item}
                tab={activeTab}
                statements={statements}
                tables={tables}
                sheets={editedCbm.standard.sheets}
                setEdit={setEdit}
                canEdit={canEdit}
                rate={rate}
                currency={currency}
              />
            ))}
          </CollapsibleSection>
        )
      })}
    </Box>
  )
}

export default StandardDashboard
