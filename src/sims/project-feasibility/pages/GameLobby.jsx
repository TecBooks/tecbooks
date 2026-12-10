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
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { useGameSocket } from "../hooks/useGameSocket";
import { TeacherLobby } from "@/components/sims/program/game/TeacherLobby";
import { StudentLobby } from "@/components/sims/program/game/StudentLobby";
import { PremisesEditor } from "@/components/sims/program/game/PremisesEditor";
import { EmployeesEditor } from "@/components/sims/program/game/EmployeesEditor";
import ProjectDashboard from "./ProjectDashboard";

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
        </Box>
        {me.role === "teacher" ? (
          <TeacherRunningWorkspace
            premises={premises}
            productionData={productionData}
            teams={teams}
            gameSelection={projectSelection}
            socketError={socketError}
            send={send}
          />
        ) : (
          <StudentRunningWorkspace
            projectSelection={projectSelection}
            premises={premises}
            productionData={productionData}
            teamId={teamAssignments[me.userId] || me.teamId}
            teamEmployees={teamEmployees}
            connected={connected}
            socketError={socketError}
            send={send}
          />
        )}
      </>
    );
  if (gameStatus === "game_over")
    return (
      <>
        {roomCodeMessage}
        <p>Game over!</p>
      </>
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

// Student during a game: the dashboard, calculated with the team's payroll
// (and the team's production lines), and the payroll table the team edits together.
function StudentRunningWorkspace({ projectSelection, premises, productionData, teamId, teamEmployees, connected, socketError, send }) {
  const [activeTab, setActiveTab] = useState("dashboard");
  const employees = teamId ? teamEmployees[teamId] : undefined;

  // Ask for the team's payroll on connect and whenever the team changes.
  useEffect(() => {
    if (connected && teamId) send({ type: "employees_get" });
  }, [connected, teamId, send]);

  return (
    <Box sx={{ px: { xs: 2, md: 4 }, pb: 4 }}>
      <Tabs value={activeTab} onChange={(_event, value) => setActiveTab(value)} sx={{ mb: 2 }}>
        <Tab value="dashboard" label="Dashboard" />
        <Tab value="payroll" label="Payroll" />
      </Tabs>
      {activeTab === "dashboard" ? (
        <ProjectDashboard
          gameSelection={projectSelection}
          livePremises={premises}
          liveEmployees={employees}
          productionData={productionData}
          productionTeamId={teamId}
          socketError={socketError}
          send={send}
        />
      ) : !teamId ? (
        <Alert severity="info">You are not in a team yet.</Alert>
      ) : (
        <EmployeesEditor
          employees={employees ?? []}
          loading={!employees}
          error={socketError}
          onCreate={(employee) => send({ type: "employee_create", payload: { employee } })}
          onUpdate={(id, employee) => send({ type: "employee_update", payload: { id, employee } })}
          onDelete={(id) => send({ type: "employee_delete", payload: { id } })}
        />
      )}
    </Box>
  );
}

function TeacherRunningWorkspace({
  premises,
  productionData,
  teams,
  gameSelection,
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
