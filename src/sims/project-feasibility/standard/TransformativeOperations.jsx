import React from 'react'
import { Alert, Box, Grid, Typography } from '@mui/material'
import CollapsibleSection from '@/components/global/CollapsibleSection'
import StatCard from '@/components/global/StatCard.jsx'
import { feasibilityModelFor } from '../domain/model.js'
import { StatementItem } from './StandardDashboard.jsx'

const formatNumber = (value) => (Number.isFinite(value) ? value.toLocaleString('en-US', { maximumFractionDigits: 0 }) : '—')
const formatPct = (value) => (Number.isFinite(value) ? `${(value * 100).toFixed(1)}%` : 'N/A')

/**
 * "Production Operations" tab of a Transformative Processes project: the
 * operations its template adds to Manufacturing (Operaciones op_02..op_12,
 * op_18), from TransformativeModel. The other tabs are the Manufacturing
 * (Novus) ones. `cbm` is already in the selected currency (currencyRate).
 */
export default function TransformativeOperations({ cbm, currency }) {
  const model = React.useMemo(() => feasibilityModelFor(cbm), [cbm])
  const operations = model.operationsStatements?.()
  if (!operations) {
    return (
      <Alert severity="info" sx={{ fontSize: 18 }}>
        This project has no Standard workbook tables, so its production operations cannot be calculated.
      </Alert>
    )
  }
  const { capacity, effectiveTimes, overhead, unitCost, bottleneck } = operations
  const years = capacity.years
  const operatingYears = years.filter((year) => capacity.at('tp_work_orders', year) > 0)
  const first = operatingYears[0] ?? years[0]
  const last = years.at(-1)
  const peakUtilization = Math.max(0, ...years.map((year) => capacity.at('tp_utilization', year)))
  const peakYear = years.find((year) => capacity.at('tp_utilization', year) === peakUtilization)
  const overheadEntered = model.overhead()?.entered
  const warnings = model.warnings ?? []
  const section = (title, intro, statement, expanded = false) => (
    <CollapsibleSection title={title} defaultExpanded={expanded}>
      <Typography sx={{ fontSize: 17.5, color: '#64748b', mb: 1 }}>{intro}</Typography>
      <StatementItem statement={statement} item={{ title: statement.title }} rate={1} currency={currency} />
    </CollapsibleSection>
  )

  return (
    <Box>
      <Typography sx={{ fontSize: 18, color: '#334155', mb: 2 }}>
        Operations specific to Transformative Processes: how the processes set the plant capacity, the hours the
        production consumes, how manufacturing overhead is absorbed and the resulting unit cost. Calculated from the
        Capacity, Bill of Materials, Demand and Industry sheets.
      </Typography>
      {warnings.length > 0 && (
        <Alert severity="warning" sx={{ mb: 2, fontSize: 16 }}>
          {warnings.map((warning) => (
            <div key={warning}>{warning}</div>
          ))}
        </Alert>
      )}
      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard label={`Bottleneck ${first}`} value={bottleneck[first] ?? '—'} highlight />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard label={`Annual capacity ${first}`} value={`${formatNumber(capacity.at('tp_capacity', first))} units`} />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard label={`Utilization ${first}`} value={formatPct(capacity.at('tp_utilization', first))} />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <StatCard label={`Peak utilization (${peakYear ?? last})`} value={formatPct(peakUtilization)} highlight={peakUtilization > 1} />
        </Grid>
      </Grid>
      {peakUtilization > 1 && (
        <Alert severity="error" sx={{ mb: 2, fontSize: 16 }}>
          Work orders exceed the plant capacity in {peakYear}: the plant needs more lines, shifts or investment.
        </Alert>
      )}
      {section(
        'Capacity and Utilization',
        'Work orders = sales volume ÷ quality yield. The slowest process (bottleneck) sets the annual capacity: 3,600 ÷ its effective time × plant hours. Utilization = work orders ÷ capacity.',
        capacity,
        true,
      )}
      {section(
        'Effective Time by Process',
        'Effective time = cycle time (process time ÷ operators) ÷ efficiency of the year (Capacity › Annual data by process).',
        effectiveTimes,
        true,
      )}
      {section(
        'Manufacturing Overhead',
        overheadEntered
          ? 'Overhead rate = amount ÷ total allocation base of the year (machine hours, direct labor hours or units produced). The absorbed overhead goes to the cost of sales.'
          : 'No amounts in Industry › Manufacturing overhead by year yet: the cost of sales uses the indirect cost % of sales (PREMISES). Enter the amounts in the workbook to absorb overhead by its allocation base.',
        overhead,
      )}
      {section(
        'Unit Production Cost',
        'Cost of sales (materials, labor and overhead) ÷ work orders.',
        unitCost,
      )}
    </Box>
  )
}
