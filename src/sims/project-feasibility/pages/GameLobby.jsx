import { Alert, Box, Tab, Tabs, Typography } from "@mui/material";
import { useState } from "react";
import { useParams } from "react-router-dom";
import { useGameSocket } from "../hooks/useGameSocket";
import { TeacherLobby } from "@/components/sims/program/game/TeacherLobby";
import { StudentLobby } from "@/components/sims/program/game/StudentLobby";
import ProjectDashboard from "./ProjectDashboard";
import { PremisesEditor } from "@/components/sims/program/game/PremisesEditor";

export default function GameLobby() {
  const { code } = useParams();

  const token = sessionStorage.getItem(`session:${code}`); // ?? getAuthToken();

  const {
    connected,
    me,
    projectSelection,
    premises,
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
          <TeacherRunningWorkspace projectSelection={projectSelection} premises={premises} send={send} />
        ) : (
          <ProjectDashboard gameSelection={projectSelection} livePremises={premises} />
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

function TeacherRunningWorkspace({ projectSelection, premises, send }) {
  const [activeTab, setActiveTab] = useState("dashboard");
  return (
    <Box sx={{ px: { xs: 2, md: 4 }, pb: 4 }}>
      <Tabs value={activeTab} onChange={(_event, value) => setActiveTab(value)} sx={{ mb: 2 }}>
        <Tab value="dashboard" label="Tablero" />
        <Tab value="premises" label="Ajustes de partida" />
      </Tabs>
      {activeTab === "dashboard" ? (
        <ProjectDashboard gameSelection={projectSelection} livePremises={premises} />
      ) : (
        <PremisesEditor premisesData={premises} onUpdate={(path, index, value) => send({ type: "update_premise", payload: { path, index, value } })} />
      )}
    </Box>
  );
}
