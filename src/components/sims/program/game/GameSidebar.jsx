import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Divider,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  Snackbar,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import {
  CheckCircle,
  FlagOutlined,
  Pause,
  PlayArrow,
  RadioButtonUnchecked,
  SkipNext,
  StopCircleOutlined,
} from "@mui/icons-material";
import { useEffect, useRef, useState } from "react";
import { formatMXN, moneyColor } from "@/sims/project-feasibility/game/formatMXN";

const formatClock = (seconds) => {
  if (seconds == null) return "…";
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
};

// Left panel while a game runs (replaces the Programs sidebar).
// Student: mark the team ready to advance. Teacher: pause / resume the round
// for everyone, end the round now, and end the game now or after N minutes.
export function GameSidebar({ role, code, projectName, round, timeLeft, gameTimeLeft, teams, teamId, roundResults, send }) {
  const paused = Boolean(round?.paused);
  const readyTeams = round?.readyTeams ?? [];

  return (
    <Box
      component="aside"
      sx={{
        width: 280,
        flexShrink: 0,
        display: "flex",
        flexDirection: "column",
        gap: 2,
        p: 2,
        borderRight: "1px solid rgba(7, 58, 90, 0.12)",
        bgcolor: "#f4f7fa",
        height: "100%",
        overflowY: "auto",
        textAlign: "left",
      }}
    >
      <Box>
        <Typography variant="overline" sx={{ color: "#073a5a", fontSize: 13, letterSpacing: 1 }}>
          Room {code}
        </Typography>
        {projectName && (
          <Typography sx={{ fontWeight: 600, color: "#073a5a" }}>{projectName}</Typography>
        )}
      </Box>

      <Box>
        <Stack direction="row" alignItems="center" justifyContent="space-between">
          <Typography fontWeight={600}>
            Round {round?.currentRound ?? "…"} of {round?.totalRounds ?? "…"}
          </Typography>
          {paused && <Chip size="small" color="warning" label="Paused" />}
        </Stack>
        <Typography variant="h4" component="p" sx={{ fontVariantNumeric: "tabular-nums", color: paused ? "text.disabled" : "#073a5a" }}>
          {formatClock(timeLeft)}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          Time left in this round
        </Typography>
        {gameTimeLeft != null && (
          <Alert severity="info" icon={<FlagOutlined fontSize="small" />} sx={{ mt: 1 }}>
            The game ends in {formatClock(gameTimeLeft)}
          </Alert>
        )}
        {paused && role !== "teacher" && (
          <Alert severity="warning" sx={{ mt: 1 }}>
            The teacher paused the round. Decisions are locked until it resumes.
          </Alert>
        )}
      </Box>

      <Divider />

      {role === "teacher" ? (
        <TeacherControls paused={paused} teams={teams} readyTeams={readyTeams} gameTimeLeft={gameTimeLeft} send={send} />
      ) : (
        <StudentControls
          paused={paused}
          teams={teams}
          teamId={teamId}
          readyTeams={readyTeams}
          roundResults={roundResults}
          send={send}
        />
      )}
    </Box>
  );
}

function StudentControls({ paused, teams, teamId, readyTeams, roundResults, send }) {
  const team = teams.find((entry) => entry.id === teamId);
  const ready = Boolean(teamId) && readyTeams.includes(teamId);
  const lastResult = [...(roundResults ?? [])].sort((a, b) => a.round - b.round).at(-1);
  const myResult = lastResult?.results?.[teamId];

  if (!teamId) return <Alert severity="info">You are not in a team yet.</Alert>;

  return (
    <Stack spacing={2}>
      <Typography fontWeight={600}>{team?.name ?? "Your team"}</Typography>
      {ready ? (
        <>
          <Alert severity="success">Your team is ready to advance. The teacher has been notified.</Alert>
          <Button variant="outlined" disabled={paused} onClick={() => send({ type: "team_ready", payload: { ready: false } })}>
            Not ready yet
          </Button>
        </>
      ) : (
        <Button
          variant="contained"
          startIcon={<CheckCircle />}
          disabled={paused}
          onClick={() => send({ type: "team_ready", payload: { ready: true } })}
        >
          Team ready to advance
        </Button>
      )}
      <Typography variant="body2" color="text.secondary">
        {readyTeams.length} of {teams.length} teams ready
      </Typography>
      {myResult && (
        <Box>
          <Typography variant="subtitle2">Round {lastResult.round} result (year {myResult.year})</Typography>
          <Typography variant="body2">
            Net cash flow: <Box component="strong" sx={{ color: moneyColor(myResult.netFlow) }}>{formatMXN(myResult.netFlow)}</Box>
          </Typography>
          <Typography variant="body2">
            Balance: <Box component="strong" sx={{ color: moneyColor(myResult.balance) }}>{formatMXN(myResult.balance)}</Box>
          </Typography>
        </Box>
      )}
    </Stack>
  );
}

function TeacherControls({ paused, teams, readyTeams, gameTimeLeft, send }) {
  const [minutes, setMinutes] = useState("10");
  const [confirm, setConfirm] = useState(null); // "round" | "game"
  const [readyNotice, setReadyNotice] = useState(null);
  const previousReady = useRef(readyTeams);

  // Tell the teacher when a team becomes ready.
  useEffect(() => {
    const newlyReady = readyTeams.filter((id) => !previousReady.current.includes(id));
    previousReady.current = readyTeams;
    if (newlyReady.length === 0) return;
    const names = newlyReady.map((id) => teams.find((team) => team.id === id)?.name ?? id).join(", ");
    setReadyNotice(`${names} ${newlyReady.length > 1 ? "are" : "is"} ready to advance`);
  }, [readyTeams, teams]);

  const minutesValue = Number(minutes);
  const validMinutes = Number.isInteger(minutesValue) && minutesValue >= 1 && minutesValue <= 1440;
  const allReady = teams.length > 0 && readyTeams.length === teams.length;

  const confirmAction = () => {
    if (confirm === "round") send({ type: "end_round" });
    if (confirm === "game") send({ type: "schedule_game_end", payload: { minutes: 0 } });
    setConfirm(null);
  };

  return (
    <Stack spacing={2}>
      <Box>
        <Typography variant="subtitle2">
          Teams ready ({readyTeams.length} of {teams.length})
        </Typography>
        <List dense disablePadding>
          {teams.map((team) => {
            const ready = readyTeams.includes(team.id);
            return (
              <ListItem key={team.id} disableGutters>
                <ListItemIcon sx={{ minWidth: 32 }}>
                  {ready ? <CheckCircle color="success" fontSize="small" /> : <RadioButtonUnchecked fontSize="small" color="disabled" />}
                </ListItemIcon>
                <ListItemText primary={team.name} secondary={ready ? "Ready" : "Working"} />
              </ListItem>
            );
          })}
        </List>
        {allReady && <Alert severity="success">All teams are ready. You can end the round.</Alert>}
      </Box>

      <Divider />

      <Stack spacing={1}>
        <Typography variant="subtitle2">Round</Typography>
        {paused ? (
          <Button variant="contained" startIcon={<PlayArrow />} onClick={() => send({ type: "resume_round" })}>
            Resume round
          </Button>
        ) : (
          <Button variant="outlined" startIcon={<Pause />} onClick={() => send({ type: "pause_round" })}>
            Pause round for everyone
          </Button>
        )}
        <Button variant="outlined" startIcon={<SkipNext />} onClick={() => setConfirm("round")}>
          End round now
        </Button>
      </Stack>

      <Divider />

      <Stack spacing={1}>
        <Typography variant="subtitle2">End game</Typography>
        {gameTimeLeft != null ? (
          <Button variant="text" onClick={() => send({ type: "schedule_game_end", payload: { minutes: null } })}>
            Cancel scheduled end
          </Button>
        ) : (
          <Stack direction="row" spacing={1} alignItems="flex-start">
            <TextField
              size="small"
              label="Minutes"
              value={minutes}
              onChange={(event) => setMinutes(event.target.value)}
              error={!validMinutes}
              helperText={validMinutes ? " " : "1 to 1440"}
              inputProps={{ inputMode: "numeric" }}
              sx={{ width: 100 }}
            />
            <Button
              variant="outlined"
              disabled={!validMinutes}
              onClick={() => send({ type: "schedule_game_end", payload: { minutes: minutesValue } })}
              sx={{ flex: 1, height: 40 }}
            >
              End in {validMinutes ? minutesValue : "…"} min
            </Button>
          </Stack>
        )}
        <Button variant="contained" color="error" startIcon={<StopCircleOutlined />} onClick={() => setConfirm("game")}>
          End game now
        </Button>
      </Stack>

      <Dialog open={Boolean(confirm)} onClose={() => setConfirm(null)}>
        <DialogTitle>{confirm === "game" ? "End the game now?" : "End this round now?"}</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {confirm === "game"
              ? "The current round closes its year for every team and the game ends for everyone. This cannot be undone."
              : "The current round closes its year for every team and the next round starts."}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirm(null)}>Cancel</Button>
          <Button color={confirm === "game" ? "error" : "primary"} variant="contained" onClick={confirmAction}>
            {confirm === "game" ? "End game" : "End round"}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={Boolean(readyNotice)}
        autoHideDuration={6000}
        onClose={() => setReadyNotice(null)}
        anchorOrigin={{ vertical: "top", horizontal: "right" }}
      >
        <Alert severity="success" variant="filled" onClose={() => setReadyNotice(null)}>
          {readyNotice}
        </Alert>
      </Snackbar>
    </Stack>
  );
}
