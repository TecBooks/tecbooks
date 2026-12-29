import { Box, Chip, Paper, Stack, Typography } from "@mui/material";
import { EmojiEvents } from "@mui/icons-material";
import { useEffect, useMemo, useState } from "react";
import Confetti from "react-confetti";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { balanceHistory, computeStandings } from "@/sims/project-feasibility/game/standings";
import { formatMXN } from "@/sims/project-feasibility/game/formatMXN";
import { RoundResultsTable } from "./RoundResultsTable";

const TEAM_COLORS = ["#1e88e5", "#e53935", "#43a047", "#fb8c00", "#8e24aa", "#00acc1", "#6d4c41", "#3949ab"];
const PODIUM = {
  1: { height: 170, color: "#f5c518", label: "1st" },
  2: { height: 125, color: "#b0bec5", label: "2nd" },
  3: { height: 90, color: "#cd7f32", label: "3rd" },
};
const formatIRR = (irr) => (irr == null ? "n/a" : `${(irr * 100).toFixed(1)}%`);
const formatAxis = (value) =>
  new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);

function useWindowSize() {
  const [size, setSize] = useState({ width: window.innerWidth, height: window.innerHeight });
  useEffect(() => {
    const onResize = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return size;
}

// Game over: confetti, podium (highest final balance wins, ties -> higher IRR),
// balance history per year and the full results table.
export function GameOverResults({ roundResults, teams, myTeamId }) {
  const { width, height } = useWindowSize();
  const standings = useMemo(() => computeStandings(roundResults, teams), [roundResults, teams]);
  const history = useMemo(() => balanceHistory(roundResults, teams), [roundResults, teams]);
  const podium = [2, 1, 3].map((rank) => standings.find((entry) => entry.rank === rank)).filter(Boolean);
  const winner = standings[0];

  return (
    <Stack spacing={3}>
      <Confetti width={width} height={height} recycle={false} numberOfPieces={500} style={{ position: "fixed", inset: 0, zIndex: 1300, pointerEvents: "none" }} />

      {winner ? (
        <Box sx={{ textAlign: "center" }}>
          <Typography variant="h4" fontWeight={700} sx={{ color: "#073a5a" }}>
            {winner.name} wins!
          </Typography>
          <Typography color="text.secondary">
            Highest final balance ({formatMXN(winner.balance)}). Ties go to the higher IRR.
          </Typography>
        </Box>
      ) : (
        <Typography color="text.secondary">No round closed, so there is no ranking.</Typography>
      )}

      {podium.length > 0 && (
        <Box sx={{ display: "flex", justifyContent: "center", alignItems: "flex-end", gap: 2 }}>
          {podium.map((entry) => {
            const step = PODIUM[entry.rank];
            const mine = entry.teamId === myTeamId;
            return (
              <Box key={entry.teamId} sx={{ width: 170, textAlign: "center" }}>
                {entry.rank === 1 && <EmojiEvents sx={{ fontSize: 48, color: step.color }} />}
                <Typography fontWeight={700}>{entry.name}</Typography>
                {mine && <Chip size="small" color="primary" label="Your team" sx={{ my: 0.5 }} />}
                <Typography variant="body2">{formatMXN(entry.balance)}</Typography>
                <Typography variant="caption" color="text.secondary">IRR {formatIRR(entry.irr)}</Typography>
                <Box
                  sx={{
                    mt: 1,
                    height: step.height,
                    bgcolor: step.color,
                    borderRadius: "8px 8px 0 0",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    boxShadow: mine ? "0 0 0 3px #1e88e5" : "none",
                  }}
                >
                  <Typography variant="h4" fontWeight={800} sx={{ color: "#fff", textShadow: "0 1px 2px rgba(0,0,0,0.35)" }}>
                    {step.label}
                  </Typography>
                </Box>
              </Box>
            );
          })}
        </Box>
      )}

      {standings.length > 3 && (
        <Stack direction="row" spacing={1} justifyContent="center" flexWrap="wrap" useFlexGap>
          {standings.slice(3).map((entry) => (
            <Chip
              key={entry.teamId}
              variant={entry.teamId === myTeamId ? "filled" : "outlined"}
              label={`${entry.rank}. ${entry.name} · ${formatMXN(entry.balance)} · IRR ${formatIRR(entry.irr)}`}
            />
          ))}
        </Stack>
      )}

      {history.length > 0 && (
        <Paper variant="outlined" sx={{ p: 2 }}>
          <Typography variant="h6" sx={{ mb: 1 }}>Balance by year</Typography>
          <Box sx={{ height: 340 }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={history} margin={{ top: 10, right: 24, left: 8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="year" />
                <YAxis tickFormatter={formatAxis} width={70} />
                <Tooltip formatter={(value) => formatMXN(value)} labelFormatter={(year) => `Year ${year}`} />
                <Legend />
                <ReferenceLine y={0} stroke="#9e9e9e" />
                {standings.map((entry, index) => (
                  <Line
                    key={entry.teamId}
                    type="monotone"
                    dataKey={entry.name}
                    stroke={TEAM_COLORS[index % TEAM_COLORS.length]}
                    strokeWidth={entry.teamId === myTeamId || entry.rank === 1 ? 3 : 2}
                    dot={{ r: 3 }}
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </Box>
        </Paper>
      )}

      <RoundResultsTable roundResults={roundResults} teams={teams} />
    </Stack>
  );
}
