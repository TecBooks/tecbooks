import React from "react";
import {
  Alert,
  Box,
  Chip,
  Grid,
  InputAdornment,
  TextField,
} from "@mui/material";
import {
  computeTrema,
  computeNPV,
  computeIRR,
  decideProject,
} from "@/utils/dashboard/financialEvaluation";
import { buildCostOfSales } from "./buildCostOfSales";
import { cbmToOperatingExpenseInputs } from "./cbmToCostTableInputs";
import { computeCashBalanceByYear } from "@/sims/project-feasibility/costTable/cashFlowCalculations.js";
import formatCurrency from "@/utils/sims/program/formatCurrency.util";
import { buildKpiAlerts } from "@/sims/project-feasibility/validation/kpiAlerts.js";
import KpiAlerts from "./KpiAlerts.jsx";
import ExportButton from "@/components/global/ExportButton.jsx";

function formatPct(value) {
  return `${(Number(value) * 100).toFixed(2)}%`;
}

// Stores the rate as a decimal fraction (0.10 = 10%) but lets the user edit
// in whole-percent terms (10 = 10%) with a % suffix - no decimal confusion.
function PercentField({ label, value, onChange, helperText, disabled = false }) {
  return (
    <TextField
      label={label}
      type="number"
      size="small"
      fullWidth
      disabled={disabled}
      value={Number.isFinite(value) ? Number((value * 100).toFixed(2)) : 0}
      onChange={(event) => onChange(Number(event.target.value) / 100 || 0)}
      helperText={helperText}
      slotProps={{
        input: {
          endAdornment: <InputAdornment position="end">%</InputAdornment>,
        },
      }}
    />
  );
}

function Stat({ label, value, highlight }) {
  return (
    <div
      className={`h-full rounded-xl border p-3 ${
        highlight ? "border-amber-200 bg-amber-50" : "border-slate-200 bg-slate-50/60"
      }`}
    >
      <p className="text-[15px] text-slate-500">{label}</p>
      <p className="mt-0.5 text-[19px] font-semibold text-slate-900 tabular-nums">{value}</p>
    </div>
  );
}

/**
 * RF-65 (TREMA) + RF-66 (TIR/VNA) + RF-67 (accept/reject decision, absorbed
 * into RF-66's own activity diagram - no separate flow for it). Market Rate
 * and Inflation come from Premisas; Risk Premium has no source field
 * anywhere in InputNovus (same situation as RF-56's Financial Income), so
 * it's a manual input like Break-even's "Desired profit" field.
 *
 * The reference activity diagram for RF-65 literally lists "Large Loan =
 * Amount / Extract Salaries / Extract Bank Payments / Extract Taxes / Sum
 * them" - that's RF-56's financing-amount recipe, not a TREMA formula, and
 * doesn't match the reference spreadsheet's own TREMA table (Market Rate +
 * Inflation + Risk Premium). Implemented against the spreadsheet, which is
 * the only internally-consistent source of the two.
 *
 * Cash flow series for VNA/TIR = Total Cash Inflows - Total Cash Outflows
 * per year (same "Flujo Neto" the Cash Table's own Beginning Balance chain
 * is built from) - reads both edits slices directly so it stays live
 * against overrides made in either table, same as Profit Summary does.
 */
// gameRiskPremium: in a game the teacher sets the risk premium for the whole
// room; it replaces the manual field (shown locked). Undefined outside games.
function ProjectEvaluationSummary({ project, currency, readOnly = false, gameRiskPremium }) {
  const [manualRiskPremium, setRiskPremium] = React.useState(0.1);
  const setByGame = Number.isFinite(gameRiskPremium);
  const riskPremium = setByGame ? gameRiskPremium : manualRiskPremium;
  const [marketRate, setMarketRate] = React.useState(0);
  const [inflation, setInflation] = React.useState(0);
  const rootRef = React.useRef(null);

  const result = React.useMemo(() => buildCostOfSales(project.cbm), [project]);

  const years = React.useMemo(
    () => (result.error ? [] : result.costOfSalesByYear.map((row) => row.year)),
    [result],
  );
  const opex = React.useMemo(
    () => cbmToOperatingExpenseInputs(project.cbm, years),
    [project, years],
  );

  const loadedMarketRate = opex.nationalLeadingRate[years[0]] || 0;
  const loadedInflation = opex.nationalInflation[years[0]] || 0;

  React.useEffect(() => {
    setMarketRate(loadedMarketRate);
    setInflation(loadedInflation);
  }, [loadedMarketRate, loadedInflation]);

  if (result.error) {
    return <Alert severity="warning">{result.error}</Alert>;
  }

  const { endingBalanceByYear } = computeCashBalanceByYear(project.cbm);
  const netCashFlowByYear = Object.values(endingBalanceByYear);

  const trema = computeTrema(marketRate, inflation, riskPremium);
  const npv = computeNPV(netCashFlowByYear, trema);
  const irr = computeIRR(netCashFlowByYear);
  const decision = decideProject(npv, irr, trema);
  const kpiAlerts = buildKpiAlerts(project.cbm, {
    irr,
    flowByYear: endingBalanceByYear,
    currency,
  });

  return (
    <Box ref={rootRef}>
      <Box sx={{ mb: 2, display: "flex", justifyContent: "flex-end" }}>
        <ExportButton
          getRoot={() => rootRef.current}
          fileName={`marr-irr-npv-${years[0]}-${years[years.length - 1]}`}
        />
      </Box>
      <p className="mb-3 text-[17.5px] text-slate-500">
        MARR, IRR and NPV based on the project's full {years.length}-year cash flow ({years[0]}-
        {years[years.length - 1]}) - the accept/reject call below follows directly from them.
      </p>

      <Grid container spacing={2}>
        <Grid item xs={6} sm={3}>
          <div className="flex h-full flex-col justify-center rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <PercentField
              label="Best Market Interest Rate"
              value={marketRate}
              onChange={setMarketRate}
              disabled={readOnly}
            />
          </div>
        </Grid>
        <Grid item xs={6} sm={3}>
          <div className="flex h-full flex-col justify-center rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <PercentField
              label="Inflation"
              value={inflation}
              onChange={setInflation}
              disabled={readOnly}
            />
          </div>
        </Grid>
        <Grid item xs={6} sm={3}>
          <Stat label="MARR" value={formatPct(trema)} highlight />
        </Grid>
        <Grid item xs={6} sm={3}>
          <Stat
            label="IRR"
            value={irr === null ? "N/A" : formatPct(irr)}
            highlight
          />
        </Grid>
        <Grid item xs={6} sm={3}>
          <Stat label="NPV" value={formatCurrency(npv, currency)} highlight />
        </Grid>
        <Grid item xs={6} sm={3} sx={{ display: "flex", alignItems: "center" }}>
          <Chip
            label={decision.accepted ? "Project Accepted" : "Project Rejected"}
            color={decision.accepted ? "success" : "error"}
            sx={{ fontWeight: 700 }}
          />
        </Grid>
      </Grid>

      {decision.reason && (
        <Alert severity="warning" sx={{ mt: 2 }}>
          {decision.reason}
        </Alert>
      )}

      <Box sx={{ mt: 3, maxWidth: 240 }}>
        <PercentField
          label="Risk Premium"
          value={riskPremium}
          onChange={setRiskPremium}
          disabled={readOnly || setByGame}
          helperText={
            setByGame
              ? "Set by the teacher for this game"
              : "No source field in InputNovus - enter as a percentage (e.g. 10 = 10%)"
          }
        />
      </Box>

      <KpiAlerts alerts={kpiAlerts} />
    </Box>
  );
}

export default ProjectEvaluationSummary;
