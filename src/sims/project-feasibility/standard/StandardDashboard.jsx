import React from 'react'
import { useQuery } from '@tanstack/react-query'
import { Alert, Box, Button, Chip, Grid, Typography } from '@mui/material'
import CollapsibleSection from '@/components/global/CollapsibleSection'
import EditableTable from '@/components/global/EditableTable'
import StatCard from '@/components/global/StatCard.jsx'
import formatCurrency from '@/utils/sims/program/formatCurrency.util'
import useStandardEdits from '@/hooks/sims/project/useStandardEdits.js'
import convertCurrency from '../utils/currencyExchange'
import NetFlowChart from '../costTable/NetFlowChart.jsx'
import { feasibilityModelFor } from '../domain/model.js'
import { statementTable } from './standardTabs.js'
import { cbmWithEdits, editKey, inputTables } from './standardEdits.js'

/** The workbooks' own currency: Standard templates are in Mexican pesos. */
const BASE_CURRENCY = 'MXN'

const COMPUTED_NOTE =
  "Calculated by TECBooks from this project's inputs: the template has no result for this statement. It is checked against the other statements (e.g. the balance sheet balances)."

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

function StatementSection({ statement, title, computed, rate, currency, defaultExpanded = true }) {
  const table = statementTable(statement, { rate })
  if (!table) return null
  const rows = table.rows.map((row) => ({
    ...row,
    formatValue: row.format === 'money' ? (value) => formatCurrency(value, currency, 2) : FORMATTERS[row.format],
  }))
  return (
    <CollapsibleSection title={title ?? table.title} defaultExpanded={defaultExpanded}>
      {computed && (
        <Typography sx={{ fontSize: 15, color: '#8a6d1f', mb: 1 }}>{COMPUTED_NOTE}</Typography>
      )}
      <EditableTable
        columns={table.columns}
        rows={rows}
        getValue={table.getValue}
        showTotal={false}
        currency={currency}
      />
    </CollapsibleSection>
  )
}

function seriesOf(statement, rowKey, rate) {
  const json = statement?.toJSON?.()
  const row = json?.rows.find((candidate) => candidate.key === rowKey)
  if (!row) return null
  return Object.fromEntries(Object.entries(row.byYear).map(([year, value]) => [year, value * rate]))
}

function EvaluationSummary({ statements, rate, currency }) {
  const { evaluation, investmentSummary } = statements
  if (!evaluation) return null
  const money = (value) => formatCurrency(value * rate, currency, 2)
  const decision =
    evaluation.accepted === null || evaluation.accepted === undefined
      ? { label: 'No decision: the cash flows never turn negative (nothing to recover)', color: 'default' }
      : evaluation.accepted
        ? { label: 'Project Accepted', color: 'success' }
        : { label: 'Project Rejected', color: 'error' }
  const breakEven = evaluation.breakEven
  return (
    <Box sx={{ mb: 2 }}>
      <Grid container spacing={2}>
        <Grid item xs={6} sm={3}><StatCard label="MARR" value={formatPct(evaluation.trema)} highlight /></Grid>
        <Grid item xs={6} sm={3}><StatCard label="IRR" value={evaluation.projectIrr === null ? 'N/A' : formatPct(evaluation.projectIrr)} highlight /></Grid>
        <Grid item xs={6} sm={3}><StatCard label="NPV" value={money(evaluation.projectNpv)} highlight /></Grid>
        <Grid item xs={6} sm={3}>
          <StatCard label="Payback" value={evaluation.paybackYears === null ? 'Not recovered' : `${evaluation.paybackYears} years`} />
        </Grid>
        {evaluation.equityIrr !== undefined && (
          <>
            <Grid item xs={6} sm={3}><StatCard label="Equity IRR" value={evaluation.equityIrr === null ? 'N/A' : formatPct(evaluation.equityIrr)} /></Grid>
            <Grid item xs={6} sm={3}><StatCard label="Equity NPV" value={money(evaluation.equityNpv)} /></Grid>
          </>
        )}
        <Grid item xs={12} sm={6} sx={{ display: 'flex', alignItems: 'center' }}>
          <Chip label={decision.label} color={decision.color} sx={{ fontWeight: 700, fontSize: 15 }} />
        </Grid>
      </Grid>

      {breakEven && (
        <>
          <Typography sx={{ mt: 3, mb: 1, fontWeight: 700, fontSize: 18, color: '#073a5a' }}>
            Break-even ({breakEven.year})
          </Typography>
          <Grid container spacing={2}>
            <Grid item xs={6} sm={3}><StatCard label="Units" value={FORMATTERS.number(breakEven.units)} /></Grid>
            <Grid item xs={6} sm={3}><StatCard label="Revenue" value={money(breakEven.revenue)} /></Grid>
            <Grid item xs={6} sm={3}><StatCard label="Fixed costs" value={money(breakEven.fixedCosts)} /></Grid>
            <Grid item xs={6} sm={3}><StatCard label="Price per unit" value={money(breakEven.price)} /></Grid>
          </Grid>
        </>
      )}

      {investmentSummary && (
        <>
          <Typography sx={{ mt: 3, mb: 1, fontWeight: 700, fontSize: 18, color: '#073a5a' }}>Investment summary</Typography>
          <Grid container spacing={2}>
            <Grid item xs={6} sm={3}><StatCard label="Fixed assets, year 1" value={money(investmentSummary.fixed_assets_year1)} /></Grid>
            <Grid item xs={6} sm={3}><StatCard label="Working capital" value={money(investmentSummary.working_capital)} /></Grid>
            <Grid item xs={6} sm={3}><StatCard label="Total investment" value={money(investmentSummary.total_investment)} highlight /></Grid>
            <Grid item xs={6} sm={3}><StatCard label="Loan" value={money(investmentSummary.loan_amount)} /></Grid>
          </Grid>
        </>
      )}
    </Box>
  )
}

function InputsTab({ sheets, editedSheets, edits, setEdit, resetEdits }) {
  const sheetList = React.useMemo(() => inputTables(editedSheets), [editedSheets])
  const original = React.useMemo(() => inputTables(sheets), [sheets])
  const editCount = Object.keys(edits).length
  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 2 }}>
        <Typography sx={{ fontSize: 16, color: '#475569' }}>
          Double-click a number to change it: every statement is recalculated from it. Values are in the workbook&apos;s
          units ({BASE_CURRENCY} for amounts).
        </Typography>
        {editCount > 0 && (
          <Button variant="outlined" size="small" onClick={resetEdits} sx={{ ml: 'auto', whiteSpace: 'nowrap' }}>
            Undo {editCount} change{editCount === 1 ? '' : 's'}
          </Button>
        )}
      </Box>
      {sheetList.map((sheet, sheetIndex) => (
        <CollapsibleSection key={sheet.name} title={sheet.name} defaultExpanded={sheetIndex === 0}>
          {sheet.tables.map((table, tableIndex) => {
            const before = original[sheetIndex]?.tables[tableIndex]
            const valueOf = (source, rowKey, column) => {
              const row = source?.rows[Number(rowKey)]
              if (!row) return undefined
              return String(column).startsWith('c:') ? row.cells[String(column).slice(2)] : row.byYear?.[column]
            }
            return (
              <EditableTable
                key={table.tableIndex}
                title={table.title}
                columns={table.columns}
                rows={table.rows.map((row) => ({
                  key: row.key,
                  label: row.label,
                  editable: true,
                  formatValue: formatInput,
                }))}
                getValue={(rowKey, column) => valueOf(table, rowKey, column)}
                onEditCell={(rowKey, column, value) => {
                  if (value === valueOf(before, rowKey, column)) return
                  setEdit(editKey(sheet.name, table.tableIndex, Number(rowKey), column), value)
                }}
                showTotal={false}
              />
            )
          })}
        </CollapsibleSection>
      ))}
    </Box>
  )
}

/**
 * Dashboard of a Standard family project: the family model's statements for
 * the active tab, recalculated from the uploaded inputs + the user's input
 * edits (saved per project).
 */
function StandardDashboard({ tab, project, cbm, currency }) {
  const { edits, setEdit, resetEdits } = useStandardEdits(project.gameId)
  const editedCbm = React.useMemo(() => cbmWithEdits(cbm, edits), [cbm, edits])
  const result = React.useMemo(() => {
    try {
      const model = feasibilityModelFor(editedCbm)
      return { model, statements: model.statements() }
    } catch (error) {
      return { error }
    }
  }, [editedCbm])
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

  const { model, statements } = result
  // Real Estate Sale / Hospitality: no workbook result checked yet.
  const unchecked = model.businessModel && model.businessModel !== 'rent'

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

      {tab.inputs ? (
        <InputsTab
          sheets={cbm.standard.sheets}
          editedSheets={editedCbm.standard.sheets}
          edits={edits}
          setEdit={setEdit}
          resetEdits={resetEdits}
        />
      ) : (
        <>
          {tab.evaluation && <EvaluationSummary statements={statements} rate={rate} currency={currency} />}
          {tab.evaluation && statements.evaluationFlows && (
            <NetFlowChart
              flowByYear={seriesOf(statements.evaluationFlows, 'ev_free_cash_flow', rate)}
              currency={currency}
              title="Project Free Cash Flow"
            />
          )}
          {tab.chart && seriesOf(statements[tab.chart.statement], tab.chart.row, rate) && (
            <NetFlowChart
              flowByYear={seriesOf(statements[tab.chart.statement], tab.chart.row, rate)}
              currency={currency}
              title={tab.chart.title}
            />
          )}
          {tab.sections.map((section) => (
            <StatementSection
              key={section.key}
              statement={statements[section.key]}
              title={section.title}
              computed={section.computed || unchecked}
              rate={rate}
              currency={currency}
            />
          ))}
        </>
      )}
    </Box>
  )
}

export default StandardDashboard
