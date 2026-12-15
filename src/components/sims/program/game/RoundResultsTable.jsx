import {
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { formatMXN, moneyColor } from "@/sims/project-feasibility/game/formatMXN";


// Every round closes one project year: each team's balance moves by that
// year's net cash flow (round_closed). A student only receives their team.
export function RoundResultsTable({ roundResults, teams }) {
  const rounds = [...(roundResults ?? [])].sort((a, b) => a.round - b.round);
  const teamName = (teamId) => teams.find((team) => team.id === teamId)?.name ?? teamId;

  if (rounds.length === 0) {
    return (
      <Typography color="text.secondary">
        No round has closed yet. Each round closes one project year and adds its net cash flow to the team balance.
      </Typography>
    );
  }

  return (
    <TableContainer component={Paper} variant="outlined">
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>Round</TableCell>
            <TableCell>Team</TableCell>
            <TableCell>Year</TableCell>
            <TableCell align="right">Net cash flow</TableCell>
            <TableCell align="right">Balance</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rounds.flatMap(({ round, results }) =>
            Object.entries(results).map(([teamId, result]) => (
              <TableRow key={`${round}-${teamId}`}>
                <TableCell>{round}</TableCell>
                <TableCell>{teamName(teamId)}</TableCell>
                <TableCell>{result.year}</TableCell>
                <TableCell align="right" sx={{ color: moneyColor(result.netFlow), fontWeight: 600 }}>
                  {formatMXN(result.netFlow)}
                </TableCell>
                <TableCell align="right" sx={{ color: moneyColor(result.balance), fontWeight: 600 }}>
                  {formatMXN(result.balance)}
                </TableCell>
              </TableRow>
            )),
          )}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
