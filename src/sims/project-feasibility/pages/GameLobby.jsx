import {
  Alert,
  Box,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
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

const formatMXN = (amount) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }).format(amount);

// Every round closes one project year: each team's balance moves by that
// year's net cash flow (round_closed). A student only receives their team.
function RoundResults({ roundResults, teams, defaultOpen = false }) {
  const rounds = [...(roundResults ?? [])].sort((a, b) => a.round - b.round);
  if (rounds.length === 0) return null;
  const teamName = (teamId) => teams.find((team) => team.id === teamId)?.name ?? teamId;
  const last = rounds.at(-1);

  return (
    <Box component="details" open={defaultOpen} sx={{ mt: 1, "& summary": { cursor: "pointer" } }}>
      <Box component="summary">
        <Typography component="span" sx={{ fontWeight: 600 }}>
          Round {last.round} closed
        </Typography>
        {Object.entries(last.results).map(([teamId, result]) => (
          <Typography component="span" key={teamId} sx={{ ml: 2 }}>
            {Object.keys(last.results).length > 1 ? `${teamName(teamId)}: ` : ""}
            year {result.year} net cash flow <strong>{formatMXN(result.netFlow)}</strong>, balance{" "}
            <strong>{formatMXN(result.balance)}</strong>
          </Typography>
        ))}
      </Box>
      <Box component="table" sx={{ mt: 1, borderCollapse: "collapse", "& td, & th": { px: 1.5, py: 0.5, textAlign: "left" } }}>
        <thead>
          <tr>
            <th>Round</th>
            <th>Team</th>
            <th>Year</th>
            <th>Net cash flow</th>
            <th>Balance</th>
          </tr>
        </thead>
        <tbody>
          {rounds.flatMap(({ round, results }) =>
            Object.entries(results).map(([teamId, result]) => (
              <tr key={`${round}-${teamId}`}>
                <td>{round}</td>
                <td>{teamName(teamId)}</td>
                <td>{result.year}</td>
                <td>{formatMXN(result.netFlow)}</td>
                <td>{formatMXN(result.balance)}</td>
              </tr>
            )),
          )}
        </tbody>
      </Box>
    </Box>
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
    closeReason,
    teamEmployees,
    teamSuppliers,
    roundResults,
    send,
    reconnect,
  } = useGameSocket(code, token);
  const roomCodeMessage = (
    <Typography variant="h6" component="p">
      Room code: <strong>{code}</strong>
    </Typography>
  );

  if (!token)
    return (
      <>
        {roomCodeMessage}
        <p>You need to join this game first.</p>
      </>
    );
  // The room gets closed in D1 when the game ends, so a reconnect after
  // game over is rejected as room_not_found - keep showing the result.
  if (closeReason && gameStatus !== "game_over")
    return (
      <>
        {roomCodeMessage}
        <ConnectionClosedAlert reason={closeReason} onRetry={reconnect} />
      </>
    );
  if (!me)
    return (
      <>
        {roomCodeMessage}
        <p>{connected ? "Loading…" : "Connecting…"}</p>
      </>
    );
  if (gameStatus === "running" && !projectSelection)
    return (
      <>
        {roomCodeMessage}
        <Alert severity="error">
          The selected project for this game could not be loaded.
        </Alert>
      </>
    );
  if (gameStatus === "running")
    return (
      <>
        <Box sx={{ px: 4, pt: 2 }}>
          {roomCodeMessage}
          <Typography>
            Round {round?.currentRound ?? "…"} of {round?.totalRounds ?? "…"}
            {" · "}
            Time left: {timeLeft ?? "…"} seconds
          </Typography>
          <RoundResults roundResults={roundResults} teams={teams} />
        </Box>
        {me.role === "teacher" ? (
          <TeacherRunningWorkspace
            premises={premises}
            productionData={productionData}
            teams={teams}
            gameSelection={projectSelection}
            teamEmployees={teamEmployees}
            teamSuppliers={teamSuppliers}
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
            teamId={teamAssignments[me.userId] || me.teamId}
            teamEmployees={teamEmployees}
            teamSuppliers={teamSuppliers}
            connected={connected}
            socketError={socketError}
            send={send}
          />
        )}
      </>
    );
  if (gameStatus === "game_over")
    return (
      <Box sx={{ px: 4, pt: 2 }}>
        {roomCodeMessage}
        <Typography variant="h6" sx={{ mt: 1 }}>Game over!</Typography>
        <RoundResults roundResults={roundResults} teams={teams} defaultOpen />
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
    <>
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
      />
    </>
  ) : (
    <>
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
    </>
  );
}

// Student during a game: the dashboard, recalculated with the team's payroll
// and suppliers (and its production lines), plus the payroll and supplier
// screens the team edits together. Every change reaches the dashboard at once.
function StudentRunningWorkspace({ code, token, projectSelection, premises, productionData, teamId, teamEmployees, teamSuppliers, connected, socketError, send }) {
  const [activeTab, setActiveTab] = useState("dashboard");
  const employees = teamId ? teamEmployees[teamId] : undefined;
  const suppliers = teamId ? teamSuppliers[teamId] : undefined;
  // Players don't own the project: read it through the room with the join token.
  const roomAccess = useMemo(() => ({ code, token }), [code, token]);

  // Ask for the team's payroll and suppliers on connect and whenever the team changes.
  useEffect(() => {
    if (!connected || !teamId) return;
    send({ type: "employees_get" });
    send({ type: "suppliers_get" });
  }, [connected, teamId, send]);

  let content;
  if (activeTab === "dashboard") {
    content = (
      <GameRoomAccessProvider value={roomAccess}>
        <ProjectDashboard
          gameSelection={projectSelection}
          livePremises={premises}
          liveEmployees={employees}
          liveSuppliers={suppliers}
          productionData={productionData}
          productionTeamId={teamId}
          socketError={socketError}
          send={send}
        />
      </GameRoomAccessProvider>
    );
  } else if (!teamId) {
    content = <Alert severity="info">You are not in a team yet.</Alert>;
  } else if (activeTab === "payroll") {
    content = (
      <EmployeesEditor
        employees={employees ?? []}
        loading={!employees}
        error={socketError}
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
      <Tabs value={activeTab} onChange={(_event, value) => setActiveTab(value)} sx={{ mb: 2 }}>
        <Tab value="dashboard" label="Dashboard" />
        <Tab value="payroll" label="Payroll" />
        <Tab value="suppliers" label="Suppliers" />
      </Tabs>
      {content}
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
  connected,
  socketError,
  send,
}) {
  const [activeTab, setActiveTab] = useState("dashboard");
  const [selectedTeamId, setSelectedTeamId] = useState("");

  useEffect(() => {
    if (!teams.some((team) => team.id === selectedTeamId)) {
      setSelectedTeamId(teams[0]?.id ?? "");
    }
  }, [teams, selectedTeamId]);

  // The teacher sees the selected team's dashboard with that team's decisions.
  useEffect(() => {
    if (!connected || !selectedTeamId) return;
    send({ type: "employees_get", payload: { teamId: selectedTeamId } });
    send({ type: "suppliers_get", payload: { teamId: selectedTeamId } });
  }, [connected, selectedTeamId, send]);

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
          <Tab value="dashboard" label="Tablero" />
          <Tab value="premises" label="Ajustes de partida" />
        </Tabs>
        {activeTab === "dashboard" && (
          <FormControl size="small" sx={{ minWidth: 180, ml: "auto" }}>
            <InputLabel id="production-team-label">Equipo</InputLabel>
            <Select
              labelId="production-team-label"
              value={selectedTeamId}
              label="Equipo"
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
      {activeTab === "dashboard" ? (
        selectedTeamId && (
          <ProjectDashboard
            gameSelection={gameSelection}
            livePremises={premises}
            liveEmployees={teamEmployees[selectedTeamId]}
            liveSuppliers={teamSuppliers[selectedTeamId]}
            productionData={productionData}
            productionTeamId={selectedTeamId}
            readOnly
            send={send}
            socketError={socketError}
          />
        )
      ) : (
        <PremisesEditor premisesData={premises} onUpdate={(path, index, value) => send({ type: "update_premise", payload: { path, index, value } })} />
      )}
    </Box>
  );
}
