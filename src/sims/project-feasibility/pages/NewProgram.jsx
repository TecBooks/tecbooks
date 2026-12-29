import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Alert, Box, Button, Card, Chip, Collapse, IconButton, Menu, MenuItem, Stack, TextField, Typography } from '@mui/material'
import DeleteOutline from '@mui/icons-material/DeleteOutline'
import WarningAmberOutlined from '@mui/icons-material/WarningAmberOutlined'
import ExpandMoreOutlined from '@mui/icons-material/ExpandMoreOutlined'
import DownloadOutlined from '@mui/icons-material/DownloadOutlined'
import { useStaging } from '../staging/StagingContext.jsx'
import ProjectDropzone from './ProjectDropzone.jsx'
import BackButton from '@/components/global/BackButton'
import TemplateGuideModal from './TemplateGuideModal.jsx'
import { MAX_PROJECTION_YEARS, MIN_PROJECTION_YEARS } from '../constants.js'
import ExportButton from '@/components/global/ExportButton.jsx'
import { buildWorkbook, downloadWorkbook } from '@/utils/sims/excelExport.js'

const TEMPLATE_FILE_URL = '/official-input-template.xlsx'
const TEMPLATE_FILE_URL_EN = '/official-input-template_EN.xlsx'

// TECBooks Standard 1.0 templates of the families the upload accepts
// (StandardReader CALCULATED_FAMILIES + MODELLED_FAMILIES). All come filled with
// an example case. Manufacturing = the official template's F1 data
// (fixture f1_manufacturing.xlsx, which calculates exactly like the official template).
const STANDARD_TEMPLATES = [
  { label: 'Manufacturing (example)', file: 'tecbooks-standard-manufacturing.xlsx' },
  { label: 'Human Capital (example)', file: 'tecbooks-standard-human-capital.xlsx' },
  { label: 'Real Estate (example)', file: 'tecbooks-standard-real-estate.xlsx' },
  { label: 'Agribusiness (example)', file: 'tecbooks-standard-agribusiness.xlsx' },
]

function StandardTemplatesButton() {
  const [anchor, setAnchor] = useState(null)
  return (
    <>
      <Button
        variant="contained"
        startIcon={<DownloadOutlined />}
        endIcon={<ExpandMoreOutlined />}
        onClick={(event) => setAnchor(event.currentTarget)}
        sx={{ fontSize: 16, borderRadius: 999 }}
      >
        Standard templates
      </Button>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
        {STANDARD_TEMPLATES.map(({ label, file }) => (
          <MenuItem
            key={file}
            component="a"
            href={`/templates/standard/${file}`}
            download={file}
            onClick={() => setAnchor(null)}
          >
            {label}
          </MenuItem>
        ))}
      </Menu>
    </>
  )
}

const YEAR_ZERO_RANGE = 5

// Years offered in the picker: every year a sheet starts on, plus a few
// around the suggestion - enough to fix a workbook that is off by a year or two.
function yearZeroOptions(yearZero) {
  const years = new Set((yearZero?.candidates ?? []).map((c) => c.firstYear))
  const center = yearZero?.selected ?? yearZero?.suggested
  if (Number.isInteger(center)) {
    for (let year = center - YEAR_ZERO_RANGE; year <= center + YEAR_ZERO_RANGE; year += 1) years.add(year)
  }
  return [...years].sort((a, b) => a - b)
}

const PROJECTION_OPTIONS = Array.from(
  { length: MAX_PROJECTION_YEARS - MIN_PROJECTION_YEARS + 1 },
  (_, i) => MIN_PROJECTION_YEARS + i,
)

function HorizonPicker({ yearZero, years, disabled, onChange }) {
  const candidates = yearZero?.candidates ?? []
  const sheetsDisagree = new Set(candidates.map((c) => c.firstYear)).size > 1
  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }} sx={{ mt: 1.5 }}>
      <TextField
        select
        size="small"
        label="Year zero"
        value={yearZero?.selected ?? ''}
        disabled={disabled}
        onChange={(event) => onChange({ yearZero: Number(event.target.value) })}
        sx={{ minWidth: 140 }}
      >
        {yearZeroOptions(yearZero).map((year) => (
          <MenuItem key={year} value={year}>
            {year}
            {year === yearZero?.suggested ? ' (suggested)' : ''}
          </MenuItem>
        ))}
      </TextField>
      <TextField
        select
        size="small"
        label="Projection"
        value={yearZero?.projectionYears ?? ''}
        disabled={disabled}
        onChange={(event) => onChange({ projectionYears: Number(event.target.value) })}
        sx={{ minWidth: 140 }}
      >
        {PROJECTION_OPTIONS.map((n) => (
          <MenuItem key={n} value={n}>
            {n} years
          </MenuItem>
        ))}
      </TextField>
      <Box>
        <Typography variant="body2" sx={{ fontSize: 15 }}>
          Horizon: {years[0]}-{years[years.length - 1]}
        </Typography>
        {candidates.length > 0 && (
          <Typography
            variant="caption"
            sx={{ fontSize: 13, display: 'block', color: sheetsDisagree ? 'warning.dark' : 'text.secondary' }}
          >
            {sheetsDisagree ? 'Sheets start in different years: ' : 'Sheets start in: '}
            {candidates.map((c) => `${c.sheet} ${c.firstYear}`).join(' · ')}
          </Typography>
        )}
      </Box>
    </Stack>
  )
}

function StagedProjectCard({ item, onRemove, onHorizonChange, disabled }) {
  const [warningsOpen, setWarningsOpen] = useState(false)
  const warnings = item.validation.warnings ?? []
  const errors = item.validation.errors ?? []

  return (
    <Card
      variant="outlined"
      sx={{
        p: 2,
        borderRadius: 2,
        borderColor: errors.length ? 'error.light' : 'rgba(7, 58, 90, 0.15)',
      }}
    >
      <Stack direction="row" alignItems="flex-start" justifyContent="space-between" spacing={1}>
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontWeight: 600, fontSize: 20, color: '#073a5a' }} noWrap>
            {item.project.metadata.name || item.fileName}
          </Typography>
          <Typography variant="body2" sx={{ fontSize: 18, opacity: 0.6 }} noWrap>
            {item.fileName}
          </Typography>
        </Box>
        <IconButton edge="end" aria-label="remove" onClick={onRemove} size="small">
          <DeleteOutline fontSize="small" />
        </IconButton>
      </Stack>

      <HorizonPicker
        yearZero={item.yearZero}
        years={item.project.timeline.years}
        disabled={disabled}
        onChange={onHorizonChange}
      />

      {errors.length > 0 && (
        <Alert severity="error" sx={{ mt: 1.5, fontSize: 15 }}>
          This file can't be uploaded with year zero {item.yearZero?.selected} and a{' '}
          {item.yearZero?.projectionYears}-year projection:
          <ul style={{ margin: 0, paddingLeft: 20 }}>
            {errors.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        </Alert>
      )}

      {warnings.length > 0 && (
        <Box sx={{ mt: 1 }}>
          <Chip
            icon={<WarningAmberOutlined fontSize="small" />}
            label={`${warnings.length} warning${warnings.length > 1 ? 's' : ''}`}
            size="small"
            color="warning"
            variant="outlined"
            onClick={() => setWarningsOpen((open) => !open)}
            deleteIcon={<ExpandMoreOutlined sx={{ transform: warningsOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />}
            onDelete={() => setWarningsOpen((open) => !open)}
            sx={{ cursor: 'pointer', fontSize: 15 }}
          />
          <Collapse in={warningsOpen}>
            <Stack spacing={0.5} sx={{ mt: 1, pl: 1, borderLeft: '2px solid', borderColor: 'warning.light' }}>
              {warnings.map((warning, i) => (
                <Typography key={i} variant="caption" sx={{ fontSize: 15, opacity: 0.75, display: 'block' }}>
                  {warning}
                </Typography>
              ))}
            </Stack>
          </Collapse>
        </Box>
      )}
    </Card>
  )
}

function NewProgram() {
  const navigate = useNavigate()
  const [guideOpen, setGuideOpen] = useState(false)
  const {
    programName,
    setProgramName,
    items,
    fileErrors,
    confirmError,
    isSubmitting,
    isParsing,
    canConfirm,
    setHorizon,
    remove,
    confirm,
  } = useStaging()

  // One workbook for the whole upload: a summary per file, every error and
  // warning, the coherence checks, year-zero sources, and the data the checks
  // read (premises, demand, capacity, BOM, investment, employees, services).
  const exportValidation = async () => {
    const summary = [['File', 'Status', 'Errors', 'Warnings', 'Year zero', 'Projection (years)', 'Suggested year zero']]
    const problems = [['File', 'Severity', 'Message']]
    const checks = [['File', 'Severity', 'Id', 'Title', 'Message']]
    const sources = [['File', 'Sheet', 'First year']]
    const data = []

    fileErrors.forEach((entry) => {
      summary.push([entry.fileName || '(no name)', 'Rejected', entry.messages.length, 0, '', '', ''])
      entry.messages.forEach((message) => problems.push([entry.fileName, 'Error', message]))
    })

    items.forEach((item) => {
      const { project, validation, yearZero } = item
      const errors = validation.errors ?? []
      const warnings = validation.warnings ?? []
      summary.push([
        item.fileName,
        errors.length ? 'Has errors' : 'OK',
        errors.length,
        warnings.length,
        yearZero?.selected ?? '',
        yearZero?.projectionYears ?? '',
        yearZero?.suggested ?? '',
      ])
      errors.forEach((message) => problems.push([item.fileName, 'Error', message]))
      warnings.forEach((message) => problems.push([item.fileName, 'Warning', message]))
      ;(validation.coherence ?? []).forEach((check) =>
        checks.push([item.fileName, check.severity, check.id, check.title, check.message]),
      )
      ;(yearZero?.candidates ?? []).forEach((candidate) =>
        sources.push([item.fileName, candidate.sheet, candidate.firstYear]),
      )

      const years = project.timeline.years
      const seriesRows = (label, series) => [label, ...(series ?? []).map((value) => value ?? '')]
      const yearHeader = ['Concept', ...years]
      data.push({ name: `${item.fileName} data`, rows: [
        ['Project', project.metadata.name, 'Year zero', years[0], 'Years', years.length],
        [],
        yearHeader,
        seriesRows('Exchange rate', project.premises.fxClose),
        seriesRows('Central bank rate', project.premises.nationalLeadingRate),
        seriesRows('Inflation Mexico', project.premises.nationalInflation),
        seriesRows('Income tax (ISR)', project.premises.isr),
        seriesRows('Employee profit sharing (PTU)', project.premises.ptu),
        seriesRows('Inventory %', project.premises.inventoryPct),
        seriesRows('Accounts payable %', project.premises.suppliersPct),
        seriesRows('Direct cost %', project.premises.directProductCostPct),
        seriesRows('Indirect cost %', project.premises.indirectProductCostPct),
        seriesRows('Selling expense %', project.premises.salesExpensePct),
        seriesRows('Administrative expense %', project.premises.adminPct),
        seriesRows('Quality yield', project.capacity.line.qualityYield),
        seriesRows('Shifts', project.capacity.line.shifts),
        seriesRows('Production lines', project.capacity.line.productionLines),
        seriesRows('Annual capacity (app)', project.derivedBase.annualCapacityByYear),
        seriesRows('Annual capacity (Excel)', project.capacity.excelAnnualCapacity),
        [],
        ['Demand', 'Year', 'Total'],
        ...project.demand.yearlyTotals.map((row) => ['Yearly total', row.year, row.total]),
        ['Monthly share %', ...project.demand.monthShares.map((value) => value ?? '')],
        ['Year-zero monthly orders', ...project.demand.yearZeroOrders.map((value) => value ?? '')],
        ['Demand growth', project.premises.demandGrowth ?? ''],
        ['History', 'Year', 'Total'],
        ...project.demand.history.map((row) => ['History', row.year, row.total]),
        [],
        ['BOM', 'Sale price', project.bom.salePrice ?? '', 'Material cost / unit', project.derivedBase.bomMaterialCost ?? ''],
        ['ID', 'Description', 'Quantity', 'Cost'],
        ...project.bom.parts.map((part) => [part.id, part.description, part.quantity ?? '', part.cost ?? '']),
        [],
        ['Machines', 'Code', 'Description', 'Operators', ...years],
        ...project.capacity.machines.map((machine) => [
          'Machine', machine.code, machine.description ?? '', machine.operators ?? '',
          ...(machine.acquisitionByYear ?? []).map((value) => value ?? ''),
        ]),
        [],
        ['Investment category', 'Asset', ...years],
        ...Object.entries(project.assets.byCategory).flatMap(([category, assets]) =>
          (assets ?? []).map((asset) => [category, asset.name, ...(asset.acquisitionByYear ?? []).map((value) => value ?? '')]),
        ),
        [],
        ['Employees', 'Type', 'Earnings', 'Quantity', 'Category'],
        ...project.employees.map((e) => [e.name, e.type ?? '', e.percepcion ?? '', e.cantidad ?? '', (project.derivedBase.employees.find((d) => d.name === e.name)?.category) ?? '']),
        [],
        ['Services', 'Subcategory', 'Description', 'Monthly amount'],
        ...project.services.map((s) => [s.category, s.subcategory, s.description ?? '', s.monthlyAmount ?? '']),
      ] })
    })

    const workbook = await buildWorkbook([
      { name: 'Summary', rows: summary },
      { name: 'Errors and warnings', rows: problems },
      { name: 'Checks', rows: checks },
      { name: 'Year zero sources', rows: sources },
      ...data,
    ])
    await downloadWorkbook(workbook, `${programName.trim() || 'program'}-upload-checks`)
  }

  const onConfirm = async () => {
    const createdProgram = await confirm()
    if (createdProgram) {
      navigate('..', { replace: true, state: { createdProgram } })
    }
  }

  // Downloads the official template via a real <a download>, then opens the
  // walkthrough modal right away - no extra click to find the explanation.
  const onDownloadTemplate = () => {
    setGuideOpen(true)
  }

  return (
    <Box sx={{ p: 4 }}>
      <BackButton label="Programs" sx={{ mb: 1, ml: -1 }} />

      <Box sx={{ maxWidth: 720, mx: 'auto', textAlign: 'left' }}>
      <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" useFlexGap spacing={2} sx={{ mb: 2 }}>
        <Typography variant="h5" noWrap sx={{ fontWeight: 700, fontSize: 33, color: '#073a5a' }}>
          New program
        </Typography>
        <Stack direction="row" flexWrap="wrap" useFlexGap spacing={1}>
          <StandardTemplatesButton />
          <Button
            component="a"
            href={TEMPLATE_FILE_URL_EN}
            download="official-input-template_EN.xlsx"
            variant="outlined"
            startIcon={<DownloadOutlined />}
            sx={{ fontSize: 16, borderRadius: 999 }}
          >
            Template (EN)
          </Button>
          <Button
            component="a"
            href={TEMPLATE_FILE_URL}
            download="official-input-template.xlsx"
            onClick={onDownloadTemplate}
            variant="outlined"
            startIcon={<DownloadOutlined />}
            sx={{ fontSize: 16, borderRadius: 999 }}
          >
            Template (ES)
          </Button>
        </Stack>
      </Stack>

      <TemplateGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />

      <TextField
        label="Program name"
        fullWidth
        value={programName}
        onChange={(event) => setProgramName(event.target.value)}
        sx={{ mb: 3, "& .MuiInputLabel-root": { fontSize: 20 }, "& .MuiInputBase-input": { fontSize: 20 } }}
      />

      <ProjectDropzone />

      {fileErrors.map((error) => (
        <Alert key={error.fileName || error.messages[0]} severity="error" sx={{ mt: 2, fontSize: 18 }}>
          {error.fileName && <strong>{error.fileName}</strong>}
          <ul style={{ margin: 0, paddingLeft: 20 }}>
            {error.messages.map((message, index) => (
              <li key={message}><strong>Error {index + 1}:</strong> {message}</li>
            ))}
          </ul>
        </Alert>
      ))}

      {confirmError && (
        <Alert severity="error" sx={{ mt: 2, fontSize: 18 }}>
          {confirmError}
        </Alert>
      )}

      <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={2} sx={{ mt: 3, mb: 1 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 600, fontSize: 23, color: '#073a5a' }}>
          Staged projects
        </Typography>
        {(items.length > 0 || fileErrors.length > 0) && (
          <ExportButton onExport={exportValidation} label="Download errors & checks" />
        )}
      </Stack>

      {items.length === 0 ? (
        <Typography sx={{ fontSize: 20, opacity: 0.8 }}>No projects staged yet.</Typography>
      ) : (
        <Stack spacing={1.5}>
          {items.map((item, index) => (
            <StagedProjectCard
              key={`${item.fileName}-${index}`}
              item={item}
              disabled={isParsing || isSubmitting}
              onHorizonChange={(changes) => setHorizon(index, changes)}
              onRemove={() => remove(index)}
            />
          ))}
        </Stack>
      )}

      <Button
        variant="contained"
        disabled={!canConfirm}
        onClick={onConfirm}
        sx={{ mt: 3, fontSize: 18, bgcolor: '#073a5a', borderRadius: 999, px: 3 }}
      >
        {isSubmitting ? 'Saving…' : 'Confirm program'}
      </Button>
      </Box>
    </Box>
  )
}

export default NewProgram
