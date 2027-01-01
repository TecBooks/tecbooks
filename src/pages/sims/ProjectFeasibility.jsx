import React from "react";
import { Box } from "@mui/material";
import GenericHeader from "@/components/global/GenericHeader";

import ProgramsPortal from "@/sims/project-feasibility/pages/ProgramsPortal.jsx";
import ProgramsWorkspace from "@/sims/project-feasibility/pages/ProgramsWorkspace.jsx";
import ProjectDashboard from "@/sims/project-feasibility/pages/ProjectDashboard.jsx";
import CreateGame from "@/sims/project-feasibility/pages/CreateGame.jsx";
import JoinLobby from "@/sims/project-feasibility/pages/JoinLobby.jsx";
import NewProgram from "@/sims/project-feasibility/pages/NewProgram.jsx";
import { StagingProvider } from "@/sims/project-feasibility/staging/StagingContext.jsx";
import { Route, Routes, Navigate } from "react-router-dom";
import GameLobby from "@/sims/project-feasibility/pages/GameLobby";
import { ProgramsProvider } from "@/sims/project-feasibility/pages/ProgramsContext.jsx";

function ProjectFeasibility() {
  return (
    <Box
      sx={{
        height: "100vh",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      <Box sx={{ flexShrink: 0 }}>
        <GenericHeader pageName="Project Feasibility Simulation" />
      </Box>
      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <Routes>
          <Route index element={<Navigate to="programs" replace />} />

          {/* <Route element={<RequireAuth />}> */}
          <Route element={<ProgramsWorkspace />}>
            <Route path="programs" element={<ProgramsPortal />} />

            <Route
              path="programs/:programId/:projectId"
              element={<ProjectDashboard />}
            />

            <Route path="programs/join-game" element={<JoinLobby />} />
            <Route path="programs/create-game" element={<CreateGame />} />
          </Route>

          <Route
            path="programs/new"
            element={
              <Box sx={{ flex: 1, minHeight: 0, overflow: "auto" }}>
                <StagingProvider>
                  <NewProgram />
                </StagingProvider>
              </Box>
            }
          />

          <Route
            path="programs/create-game"
            element={
              <Box sx={{ flex: 1, minHeight: 0, overflow: "auto" }}>
                <CreateGame />
              </Box>
            }
          />
          <Route
            path="programs/join-game"
            element={
              <Box sx={{ flex: 1, minHeight: 0, overflow: "auto" }}>
                <JoinLobby />
              </Box>
            }
          />
          {/* A game has its own sidebar (GameSidebar), not the Programs one. */}
          <Route
            path="game/:code"
            element={
              <ProgramsProvider>
                <GameLobby />
              </ProgramsProvider>
            }
          />
          {/* </Route> */}
        </Routes>
      </Box>
    </Box>
  );
}

export default ProjectFeasibility;
