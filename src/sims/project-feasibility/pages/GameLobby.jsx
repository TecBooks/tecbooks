import PausedBanner from "@/components/sims/program/game/PausedBanner";
import GameNotificationDialog from "@/components/sims/program/game/GameNotificationDialog";
import useGameNotifications from "@/hooks/sims/project/useGameNotifications";
import {
  Alert,
  Box,
  Button,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Snackbar,
  Tab,
  Tabs,
  Typography,
} from "@mui/material";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { useGameSocket } from "../hooks/useGameSocket";
import { TeacherLobby } from "@/components/sims/program/game/TeacherLobby";
import { StudentLobby } from "@/components/sims/program/game/StudentLobby";
import { PremisesEditor } from "@/components/sims/program/game/PremisesEditor";
import { EmployeesEditor } from "@/components/sims/program/game/EmployeesEditor";
import ProjectDashboard from "./ProjectDashboard";
import { GameRoomAccessProvider } from "../game/GameRoomAccessContext";
import BomSuppliersList from "@/components/sims/program/income/BomSuppliersList";
import { GameSidebar } from "@/components/sims/program/game/GameSidebar";
import { RoundResultsTable } from "@/components/sims/program/game/RoundResultsTable";
import { GameOverResults } from "@/components/sims/program/game/GameOverResults";
import { GameOverview } from "@/components/sims/program/game/GameOverview";
import useTeamOverview from "@/hooks/sims/project/useTeamOverview";
import { formatMXN } from "../game/formatMXN";
import { StandardGameSettings } from "@/components/sims/program/game/StandardGameSettings";
import { GameRules } from "../domain/game/GameRules.js";

const canEditTeamSheet = (sheet) => GameRules.canEditSheet("team", sheet);

// The game route has no Programs sidebar: this box scrolls the page instead.
const pageSx = { flex: 1, minHeight: 0, overflow: "auto" };

const CLOSE_MESSAGES = {
  unauthorized: "Your game session expired. Join the game again with the room code.",
  room_not_found: "This game room is closed or the code is wrong.",
  unreachable: "Could not reach the game server.",
};

function ConnectionClosedAlert({ reason, onRetry }) {
  return (
    <Alert
      severity="error"
      action={reason === "unreachable" ? <Button color="inherit" size="small" onClick={onRetry}>Retry</Button> : null}
    >
      {CLOSE_MESSAGES[reason] ?? "The connection to the game was closed."}
    </Alert>
  );
}

export default function GameLobby() {
  const { code } = useParams();

  const token = sessionStorage.getItem(`session:${code}`); // ?? getAuthToken();

  const {
    connected,
    me,
    projectSelection,
    premises,
    productionData,
    online,
    teams,
    teamMembers,
    teamAssignments,
    allowTeamChanges,
    socketError,
    gameStatus,
    round,
    timeLeft,
    gameTimeLeft,
    closeReason,
    teamEmployees,
    teamSuppliers,
    roundResults,
    riskPremium,
    rules,
    standardRoomEdits,
    standardTeamEdits,
    send,
    reconnect,
  } = useGameSocket(code, token);
  const standard = rules?.kind === "standard";
  const roomCodeMessage = (
    <Typography variant="h6" component="p">
      Room code: <strong>{code}</strong>
    </Typography>
  );

  const inGame = gameStatus === "running" || gameStatus === "paused";
  const myTeamId = me ? teamAssignments[me.userId] || me.teamId : null;

  if (!token)
    return (
      <Box sx={pageSx}>
        {roomCodeMessage}
        <p>You need to join this game first.</p>
      </Box>
    );
  // The room gets closed in D1 when the game ends, so a reconnect after
  // game over is rejected as room_not_found - keep showing the result.
  if (closeReason && gameStatus !== "game_over")
    return (
      <Box sx={pageSx}>
        {roomCodeMessage}
        <ConnectionClosedAlert reason={closeReason} onRetry={reconnect} />
      </Box>
    );
  if (!me)
    return (
      <Box sx={pageSx}>
        {roomCodeMessage}
        <p>{connected ? "Loading…" : "Connecting…"}</p>
      </Box>
    );
  if (inGame && !projectSelection)
    return (
      <Box sx={pageSx}>
        {roomCodeMessage}
        <Alert severity="error">
          The selected project for this game could not be loaded.
        </Alert>
      </Box>
    );
  if (inGame)
    return (
      <Box sx={{ display: "flex", flex: 1, minHeight: 0, height: "100%" }}>
        <GameSidebar
          role={me.role}
          code={code}
          projectName={projectSelection.projectName}
          round={round}
          timeLeft={timeLeft}
          gameTimeLeft={gameTimeLeft}
          teams={teams}
          teamId={myTeamId}
          roundResults={roundResults}
          send={send}
        />
        <Box sx={{ ...pageSx, pt: 2 }}>
        {me.role === "teacher" ? (
          <TeacherRunningWorkspace
            premises={premises}
            productionData={productionData}
            teams={teams}
            gameSelection={projectSelection}
            teamEmployees={teamEmployees}
            teamSuppliers={teamSuppliers}
            roundResults={roundResults}
            riskPremium={riskPremium}
            rules={rules}
            standardRoomEdits={standardRoomEdits}
            standardTeamEdits={standardTeamEdits}
            connected={connected}
            socketError={socketError}
            send={send}
          />
        ) : (
          <StudentRunningWorkspace
            code={code}
            token={token}
            projectSelection={projectSelection}
            premises={premises}
            productionData={productionData}
            teamId={myTeamId}
            teams={teams}
            teamEmployees={teamEmployees}
            teamSuppliers={teamSuppliers}
            roundResults={roundResults}
            currentRound={round?.currentRound}
            paused={Boolean(round?.paused)}
            gameEndsAt={round?.gameEndsAt}
            gameEndPausedRemainingMs={round?.gameEndPausedRemainingMs}
            riskPremium={riskPremium}
            rules={rules}
            roomEdits={standardRoomEdits}
            teamEdits={myTeamId ? standardTeamEdits[myTeamId] : undefined}
            connected={connected}
            socketError={socketError}
            send={send}
          />
        )}
        </Box>
      </Box>
    );
  if (gameStatus === "game_over")
    return (
      <Box sx={{ ...pageSx, px: 4, pt: 2, pb: 4 }}>
        {roomCodeMessage}
        <Typography variant="h6" sx={{ mt: 1, mb: 2 }}>Game over!</Typography>
        <GameOverResults roundResults={roundResults} teams={teams} myTeamId={me.role === "student" ? myTeamId : null} />
      </Box>
    );

  const students = online.filter((u) => u.role === "student");
  const handleAssignStudent = (studentId, teamId) =>
    send({ type: "assign_student", payload: { studentId, teamId } });
  const handleToggleTeamChanges = (enabled) =>
    send({ type: "set_team_changes", payload: { enabled } });
  const handleChooseTeam = (teamId) =>
    send({ type: "choose_team", payload: { teamId } });

  return me.role === "teacher" ? (
    <Box sx={pageSx}>
      <TeacherLobby
        code={code}
        students={students}
        teams={teams}
        allowTeamChanges={allowTeamChanges}
        socketError={socketError}
        onAssignStudent={handleAssignStudent}
        onToggleTeamChanges={handleToggleTeamChanges}
        onStart={() => send({ type: "start_game" })}
        premises={premises}
        onUpdatePremise={(path, index, value) => send({ type: "update_premise", payload: { path, index, value } })}
        riskPremium={riskPremium}
        onRiskPremiumChange={(value) => send({ type: "set_risk_premium", payload: { value } })}
        settings={
          standard ? <StandardGameSettings gameId={projectSelection?.gameId} roomEdits={standardRoomEdits} send={send} /> : undefined
        }
      />
    </Box>
  ) : (
    <Box sx={pageSx}>
      <StudentLobby
        code={code}
        name={me.name}
        userId={me.userId}
        students={students}
        teams={teams}
        teamMembers={teamMembers}
        teamId={teamAssignments[me.userId] || me.teamId}
        allowTeamChanges={allowTeamChanges}
        socketError={socketError}
        onChooseTeam={handleChooseTeam}
      />
    </Box>
  );
}

// Student during a game. Players don't own the project: everything reads it
// through the room with the join token.
function StudentRunningWorkspace({ code, token, ...props }) {
  const roomAccess = useMemo(() => ({ code, token }), [code, token]);
  return (
    <GameRoomAccessProvider value={roomAccess}>
      <StudentWorkspaceTabs {...props} />
    </GameRoomAccessProvider>
  );
}

const formatPctShort = (value) => (value == null || !Number.isFinite(value) ? "n/a" : `${(value * 100).toFixed(1)}%`);

// What the team's last change did, shown on any tab.
function impactMessage(impact, yearIndex) {
  if (!impact) return "";
  const before = impact.before.netFlowByYear[yearIndex];
  const after = impact.after.netFlowByYear[yearIndex];
  const parts = [];
  if (impact.before.irr !== impact.after.irr) parts.push(`IRR ${formatPctShort(impact.before.irr)} → ${formatPctShort(impact.after.irr)}`);
  if (before && after && before.netFlow !== after.netFlow) {
    const diff = after.netFlow - before.netFlow;
    parts.push(`Net cash flow ${after.year} ${diff > 0 ? "+" : "−"}${formatMXN(Math.abs(diff))}`);
  }
  return parts.join(" · ");
}

// Overview (main screen: key numbers + net cash flow chart), the detailed
// statements, and the payroll / supplier screens the team edits together.
// Every change is recalculated at once and its impact is announced.
// While paused every decision control is read-only (the worker rejects them too).
// Standard families (rules.kind 'standard'): the decisions are the team's
// input edits in the statements tab; no payroll / suppliers tabs.
function StudentWorkspaceTabs({ projectSelection, premises, productionData, teamId, teams, teamEmployees, teamSuppliers, roundResults, currentRound, paused = false, gameEndsAt, gameEndPausedRemainingMs, riskPremium, rules, roomEdits, teamEdits, connected, socketError, send }) {
  const [activeTab, setActiveTab] = useState("overview");
  const standard = rules?.kind === "standard";
  const employees = teamId ? teamEmployees[teamId] : undefined;
  const suppliers = teamId ? teamSuppliers[teamId] : undefined;
  const lines = teamId ? productionData?.teams?.[teamId]?.lines : undefined;
  const overview = useTeamOverview({ gameId: projectSelection.gameId, rules, premises, employees, suppliers, lines, roomEdits, teamEdits, riskPremium });
  const [impactOpen, setImpactOpen] = useState(false);
  const yearIndex = Math.max((currentRound ?? 1) - 1, 0);
  const impactText = impactMessage(overview.impact, yearIndex);
  const standardGame = useMemo(
    () =>
      standard
        ? {
            baseEdits: roomEdits,
            edits: teamEdits ?? {},
            setEdit: (key, value) => send({ type: "standard_edit", payload: { key, value } }),
            resetEdits: paused ? undefined : () => send({ type: "standard_edits_reset" }),
            canEdit: paused || !teamId ? () => false : canEditTeamSheet,
          }
        : undefined,
    [standard, roomEdits, teamEdits, paused, teamId, send],
  );
  // Teacher-side news (premises, risk premium, closed year, game end) as a
  // 10 s modal; only what changes this team's numbers (game/gameNotifications.js).
  // Standard rooms have no Novus premises nor room risk premium (both live in PREMISES).
  const notifications = useGameNotifications({
    ready: Boolean(overview.metrics && (standard || (employees && suppliers))),
    metrics: overview.metrics,
    premises,
    riskPremium: standard ? null : riskPremium,
    roundResults,
    teamId,
    yearIndex,
    gameEndsAt,
    gameEndPausedRemainingMs,
  });

  useEffect(() => {
    if (overview.impact) setImpactOpen(true);
  }, [overview.impact]);

  const teamProduction = teamId ? productionData?.teams?.[teamId] : null;
  const closedResults = (roundResults ?? [])
    .map((entry) => entry.results?.[teamId])
    .filter(Boolean);

  // Ask for the team's decisions on connect and whenever the team changes.
  useEffect(() => {
    if (!connected || !teamId || !rules) return;
    if (rules.payroll) send({ type: "employees_get" });
    if (rules.suppliers) send({ type: "suppliers_get" });
    if (rules.standardInputs) send({ type: "standard_edits_get" });
  }, [connected, teamId, rules, send]);

  let content;
  if (activeTab === "overview") {
    content = (
      <GameOverview
        {...overview}
        currentRound={currentRound}
        balance={teamProduction?.balance}
        closedResults={closedResults}
        showMaterialCost={!standard}
        materialCostPerUnit={suppliers?.materialCostPerUnit}
        capacity={rules?.productionLines ? teamProduction?.lines?.reduce((total, line) => total + (line.open ? line.annualCapacity : 0), 0) : undefined}
      />
    );
  } else if (activeTab === "statements") {
    content = (
      <ProjectDashboard
        gameSelection={projectSelection}
        livePremises={premises}
        liveEmployees={employees}
        liveSuppliers={suppliers}
        productionData={productionData}
        productionTeamId={teamId}
        decisionsLocked={paused}
        riskPremium={riskPremium}
        gameRules={rules}
        standardGame={standardGame}
        socketError={socketError}
        send={send}
      />
    );
  } else if (activeTab === "results") {
    content = <RoundResultsTable roundResults={roundResults} teams={teams} />;
  } else if (!teamId) {
    content = <Alert severity="info">You are not in a team yet.</Alert>;
  } else if (activeTab === "payroll") {
    content = (
      <EmployeesEditor
        employees={employees ?? []}
        loading={!employees}
        error={socketError}
        readOnly={paused}
        minimumDirectStaff={teamProduction?.minimumStaff}
        onCreate={(employee) => send({ type: "employee_create", payload: { employee } })}
        onUpdate={(id, employee) => send({ type: "employee_update", payload: { id, employee } })}
        onDelete={(id) => send({ type: "employee_delete", payload: { id } })}
      />
    );
  } else {
    content = suppliers ? (
      <BomSuppliersList
        data={suppliers}
        currency="MXN"
        error={socketError}
        readOnly={paused}
        onChange={(requiredMaterialId, supplierId) =>
          send({ type: "supplier_change", payload: { requiredMaterialId, supplierId } })
        }
      />
    ) : (
      <Typography>Loading suppliers…</Typography>
    );
  }

  return (
    <Box sx={{ px: { xs: 2, md: 4 }, pb: 4 }}>
      <PausedBanner paused={paused} />
      <Tabs value={activeTab} onChange={(_event, value) => setActiveTab(value)} sx={{ mb: 2 }}>
        <Tab value="overview" label="Overview" />
        <Tab value="statements" label={standard ? "Decisions & statements" : "Production & statements"} />
        {rules?.payroll && <Tab value="payroll" label="Payroll" />}
        {rules?.suppliers && <Tab value="suppliers" label="Suppliers" />}
        <Tab value="results" label="Round results" />
      </Tabs>
      {content}
      <GameNotificationDialog notice={notifications.notice} pendingCount={notifications.pendingCount} onClose={notifications.dismiss} />
      <Snackbar
        open={impactOpen && Boolean(impactText)}
        autoHideDuration={6000}
        onClose={() => setImpactOpen(false)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      >
        <Alert severity="info" variant="filled" onClose={() => setImpactOpen(false)}>
          {impactText}
        </Alert>
      </Snackbar>
    </Box>
  );
}

function TeacherRunningWorkspace({
  premises,
  productionData,
  teams,
  gameSelection,
  teamEmployees,
  teamSuppliers,
  roundResults,
  riskPremium,
  rules,
  standardRoomEdits,
  standardTeamEdits,
  connected,
  socketError,
  send,
}) {
  const [activeTab, setActiveTab] = useState("projects");
  const [selectedTeamId, setSelectedTeamId] = useState("");
  const standard = rules?.kind === "standard";

  useEffect(() => {
    if (!teams.some((team) => team.id === selectedTeamId)) {
      setSelectedTeamId(teams[0]?.id ?? "");
    }
  }, [teams, selectedTeamId]);

  // The teacher sees the selected team's dashboard with that team's decisions.
  useEffect(() => {
    if (!connected || !selectedTeamId || !rules) return;
    const payload = { teamId: selectedTeamId };
    if (rules.payroll) send({ type: "employees_get", payload });
    if (rules.suppliers) send({ type: "suppliers_get", payload });
    if (rules.standardInputs) send({ type: "standard_edits_get", payload });
  }, [connected, selectedTeamId, rules, send]);

  // Standard rooms: the selected team's project = the room's PREMISES + the team's edits, read-only.
  const teamEdits = standardTeamEdits[selectedTeamId];
  const standardGame = useMemo(
    () => (standard ? { baseEdits: { ...standardRoomEdits, ...(teamEdits ?? {}) }, edits: {}, canEdit: () => false } : undefined),
    [standard, standardRoomEdits, teamEdits],
  );

  return (
    <Box sx={{ px: { xs: 2, md: 4 }, pb: 4 }}>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 2,
          mb: 2,
          flexWrap: "wrap",
        }}
      >
        <Tabs
          value={activeTab}
          onChange={(_event, value) => setActiveTab(value)}
          sx={{ flex: 1, minWidth: 0 }}
        >
          <Tab value="projects" label="Student projects" />
          <Tab value="premises" label="Game settings" />
          <Tab value="results" label="Round results" />
        </Tabs>
        {activeTab === "projects" && (
          <FormControl size="small" sx={{ minWidth: 180, ml: "auto" }}>
            <InputLabel id="production-team-label">Team</InputLabel>
            <Select
              labelId="production-team-label"
              value={selectedTeamId}
              label="Team"
              onChange={(event) => setSelectedTeamId(event.target.value)}
            >
              {teams.map((team) => (
                <MenuItem key={team.id} value={team.id}>
                  {team.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        )}
      </Box>
      {activeTab === "projects" &&
        selectedTeamId && (
          <ProjectDashboard
            gameSelection={gameSelection}
            livePremises={premises}
            liveEmployees={teamEmployees[selectedTeamId]}
            liveSuppliers={teamSuppliers[selectedTeamId]}
            productionData={productionData}
            productionTeamId={selectedTeamId}
            riskPremium={riskPremium}
            gameRules={rules}
            standardGame={standardGame}
            readOnly
            send={send}
            socketError={socketError}
          />
        )}
      {activeTab === "premises" &&
        (standard ? (
          <StandardGameSettings gameId={gameSelection?.gameId} roomEdits={standardRoomEdits} send={send} />
        ) : (
          <PremisesEditor
            premisesData={premises}
            onUpdate={(path, index, value) => send({ type: "update_premise", payload: { path, index, value } })}
            riskPremium={riskPremium}
            onRiskPremiumChange={(value) => send({ type: "set_risk_premium", payload: { value } })}
          />
        ))}
      {activeTab === "results" && <RoundResultsTable roundResults={roundResults} teams={teams} />}
    </Box>
  );
}
