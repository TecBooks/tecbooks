import { Alert, Box, Divider, Paper, Stack, TextField, Typography } from '@mui/material';
import { useEffect, useState } from 'react';

const labelFor = (key) => key.replace(/([A-Z])/g, ' $1').replace(/^./, (letter) => letter.toUpperCase());
const clone = (value) => JSON.parse(JSON.stringify(value));

function groupFor(key) {
  const normalized = key.toLowerCase();
  if (normalized === 'startingmoney') return 'Starting money';
  if (['fxclose', 'nationalleadingrate', 'cpp', 'cetes', 'libor'].includes(normalized)) return 'Financial rates';
  if (['nationalinflation', 'foreigninflation', 'isr', 'impac', 'ptu'].includes(normalized)) return 'Inflation and taxes';
  if (normalized.includes('pct')) return 'Percentages';
  if (normalized.includes('depreciation')) return 'Depreciation';
  return 'Others';
}

function rowsFrom(value, path = []) {
  return Object.entries(value ?? {}).flatMap(([key, item]) => {
    const rowPath = [...path, key];
    if (item && typeof item === 'object' && !Array.isArray(item)) return rowsFrom(item, rowPath);
    return [{ key, path: rowPath, values: Array.isArray(item) ? item : [item], isSeries: Array.isArray(item) }];
  });
}

function PremiseRow({ row, years, onCommit, setDraft }) {
  return <Box sx={{ display: 'grid', gridTemplateColumns: `minmax(190px, 1fr) repeat(${years.length}, minmax(110px, 1fr))`, gap: 1, alignItems: 'center', py: 0.75 }}>
    <Typography variant="body2" sx={{ pr: 1 }}>{labelFor(row.key)}</Typography>
    {years.map((year, index) => {
      const editable = row.isSeries || index === 0;
      return editable ? <TextField key={year} size="small" type="text" inputMode="decimal" value={row.values[row.isSeries ? index : 0] ?? ''} inputProps={{ 'aria-label': `${labelFor(row.key)} ${year}` }} onChange={(event) => setDraft(row.path, row.isSeries ? index : 0, event.target.value)} onBlur={(event) => onCommit(row.path, row.isSeries ? index : 0, event.target.value)} /> : <Box key={year} />;
    })}
  </Box>;
}

const toPercentText = (fraction) => (Number.isFinite(fraction) ? String(Math.round(fraction * 10000) / 100) : '');

// Room risk premium, edited as a percentage and stored as a fraction (0.1 = 10%).
function RiskPremiumField({ value, onChange }) {
  const [draft, setDraft] = useState(null);
  useEffect(() => setDraft(null), [value]);
  const text = draft ?? toPercentText(value);
  const percent = Number(text);
  const valid = text !== '' && Number.isFinite(percent) && percent >= 0 && percent <= 100;
  const commit = () => {
    if (draft === null) return;
    if (valid && percent / 100 !== value) onChange(percent / 100);
    else setDraft(null);
  };
  return <Box sx={{ mb: 2 }}>
    <Typography variant="overline" color="text.secondary">Project evaluation</Typography>
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }}>
      <TextField
        size="small"
        label="Risk premium (%)"
        type="text"
        inputMode="decimal"
        value={text}
        error={!valid}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => { if (event.key === 'Enter') commit(); }}
        sx={{ width: 180 }}
        helperText={valid ? ' ' : 'Use 0 to 100'}
      />
      <Typography variant="body2" color="text.secondary" sx={{ pb: { sm: 2.5 } }}>
        MARR = market rate + inflation + risk premium. Every team&apos;s NPV and its IRR comparison use it.
      </Typography>
    </Stack>
  </Box>;
}

export function PremisesEditor({ premisesData, onUpdate, riskPremium, onRiskPremiumChange }) {
  const [draft, setDraft] = useState(null);
  useEffect(() => setDraft(null), [premisesData]);
  const years = premisesData?.years ?? [];
  const premises = draft ?? premisesData?.premises;
  if (!premises) return <Alert severity="error">Could not load this game's premises.</Alert>;
  const setValue = (path, index, rawValue) => {
    const next = clone(draft ?? premisesData.premises);
    const target = path.slice(0, -1).reduce((entry, key) => entry[key], next);
    const key = path.at(-1); const value = rawValue === '' ? null : Number(rawValue);
    if (!Number.isFinite(value) && value !== null) return;
    if (Array.isArray(target[key])) target[key][index] = value; else target[key] = value;
    setDraft(next);
  };
  const commit = (path, index, rawValue) => {
    const value = Number(rawValue);
    if (rawValue !== '' && Number.isFinite(value)) onUpdate(path, index, value);
  };
  const groups = rowsFrom(premises).reduce((result, row) => {
    const group = groupFor(row.path.join(''));
    (result[group] ??= []).push(row); return result;
  }, {});
  return <Paper variant="outlined" sx={{ p: { xs: 1.5, md: 2.5 }, overflowX: 'auto' }}>
    <Typography variant="h6" fontWeight={700}>Game premises</Typography>
    <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>Fields and years come from this session's original setup.</Typography>
    {onRiskPremiumChange && <RiskPremiumField value={riskPremium} onChange={onRiskPremiumChange} />}
    <Box sx={{ minWidth: 190 + years.length * 118 }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: `minmax(190px, 1fr) repeat(${years.length}, minmax(110px, 1fr))`, gap: 1, pb: 1 }}><Typography variant="subtitle2">Premise</Typography>{years.map((year) => <Typography key={year} variant="subtitle2">{year}</Typography>)}</Box>
      {Object.entries(groups).map(([title, rows]) => <Box key={title}><Divider sx={{ my: 1.25 }} /><Typography variant="overline" color="text.secondary">{title}</Typography><Stack>{rows.map((row) => <PremiseRow key={row.path.join('.')} row={row} years={years} onCommit={commit} setDraft={setValue} />)}</Stack></Box>)}
    </Box>
  </Paper>;
}
