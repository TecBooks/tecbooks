import { Alert, Box, Paper, Stack, Typography } from "@mui/material";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { netFlowChartRows } from "@/sims/project-feasibility/game/overviewMetrics";
import { formatMXN } from "@/sims/project-feasibility/game/formatMXN";

const formatPct = (value) => (value == null || !Number.isFinite(value) ? "n/a" : `${(value * 100).toFixed(1)}%`);
const formatAxis = (value) => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);

function Kpi({ label, value, hint, delta, tone }) {
  return (
    <Paper variant="outlined" sx={{ p: 2, borderRadius: 2, height: "100%" }}>
      <Typography variant="body2" color="text.secondary">{label}</Typography>
      <Typography variant="h5" fontWeight={700} sx={{ fontVariantNumeric: "tabular-nums", color: tone, whiteSpace: "nowrap", fontSize: "clamp(1.05rem, 1.55vw, 1.5rem)" }}>
        {value}
      </Typography>
      {delta && (
        <Typography variant="caption" sx={{ color: delta.good ? "success.main" : "error.main", fontWeight: 600 }}>
          {delta.text} since your last change
        </Typography>
      )}
      {hint && <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>{hint}</Typography>}
    </Paper>
  );
}

function moneyDelta(before, after) {
  if (before == null || after == null || before === after) return null;
  const diff = after - before;
  return { text: `${diff > 0 ? "+" : "−"}${formatMXN(Math.abs(diff))}`, good: diff > 0 };
}

function pctDelta(before, after) {
  if (before == null || after == null || before === after) return null;
  const diff = (after - before) * 100;
  if (Math.abs(diff) < 0.05) return null;
  return { text: `${diff > 0 ? "+" : "−"}${Math.abs(diff).toFixed(1)} pts`, good: diff > 0 };
}

/**
 * Main game screen for a team: the few numbers that decide the game, how the
 * last decision moved them, and the net cash flow per year (closed years =
 * real results, the rest = projection with the current decisions).
 */
// showMaterialCost: false for families without suppliers (Standard families).
export function GameOverview({ metrics, impact, isPending, isError, currentRound, balance, closedResults, materialCostPerUnit, capacity, showMaterialCost = true }) {
  if (isError) return <Alert severity="error">Could not load this team&apos;s project numbers.</Alert>;
  if (isPending || !metrics) return <Typography>Loading the team&apos;s numbers…</Typography>;

  const yearIndex = Math.min(Math.max((currentRound ?? 1) - 1, 0), metrics.netFlowByYear.length - 1);
  const current = metrics.netFlowByYear[yearIndex];
  const before = impact?.before;
  // No chart animation: the round clock re-renders this every second, which
  // would restart it and the line would never finish drawing.
  const rows = netFlowChartRows(metrics, closedResults, balance);
  const irrAboveMarr = metrics.irr != null && metrics.irr > metrics.marr;

  return (
    <Stack spacing={3}>
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr 1fr", md: "repeat(3, 1fr)", lg: "repeat(5, 1fr)" },
          gap: 2,
        }}
      >
        <Kpi
          label="Team balance"
          value={balance == null ? "…" : formatMXN(balance)}
          hint="The highest balance at the end wins"
          tone={balance < 0 ? "error.main" : "#073a5a"}
        />
        <Kpi
          label={`Net cash flow ${current.year} (this round)`}
          value={formatMXN(current.netFlow)}
          hint="Added to your balance when the round ends"
          tone={current.netFlow < 0 ? "error.main" : undefined}
          delta={moneyDelta(before?.netFlowByYear[yearIndex]?.netFlow, current.netFlow)}
        />
        <Kpi
          label="IRR"
          value={formatPct(metrics.irr)}
          hint={`MARR ${formatPct(metrics.marr)} · ${irrAboveMarr ? "above" : "below"} it`}
          tone={irrAboveMarr ? "success.main" : "error.main"}
          delta={pctDelta(before?.irr, metrics.irr)}
        />
        <Kpi label="NPV" value={formatMXN(metrics.npv)} tone={metrics.npv < 0 ? "error.main" : undefined} delta={moneyDelta(before?.npv, metrics.npv)} />
        {showMaterialCost && (
          <Kpi
            label="Material cost per product"
            value={materialCostPerUnit == null ? "…" : formatMXN(materialCostPerUnit)}
            hint={capacity != null ? `Production capacity ${Math.round(capacity).toLocaleString("en-US")} units / year` : "Scrap included"}
          />
        )}
      </Box>

      <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
        <Typography variant="h6" fontWeight={700}>Net cash flow by year</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          Solid bars: closed years. Light bars: projection with your current decisions. Line: team balance.
        </Typography>
        <Box sx={{ height: 340 }}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={rows} margin={{ top: 24, right: 24, left: 8, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="year" />
              <YAxis tickFormatter={formatAxis} width={70} />
              <Tooltip formatter={(value) => (value == null ? "—" : formatMXN(value))} labelFormatter={(year) => `Year ${year}`} />
              <Legend />
              <ReferenceLine y={0} stroke="#9e9e9e" />
              <ReferenceLine x={current.year} stroke="#ea6c00" strokeDasharray="4 3" label={{ value: "You are here", position: "top", fill: "#ea6c00", fontSize: 12 }} />
              <Bar dataKey="closedFlow" name="Net cash flow (closed)" stackId="flow" fill="#286991" isAnimationActive={false} />
              <Bar dataKey="projectedFlow" name="Net cash flow (projected)" stackId="flow" fill="#9ec5e0" isAnimationActive={false} />
              <Line type="monotone" dataKey="balance" name="Team balance" stroke="#073a5a" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </Box>
      </Paper>
    </Stack>
  );
}
