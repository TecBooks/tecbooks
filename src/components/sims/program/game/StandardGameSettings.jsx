import { useMemo } from "react";
import { Alert, Typography } from "@mui/material";
import useFeasibilityModel from "@/hooks/sims/project/useFeasibilityModel";
import StandardDashboard from "@/sims/project-feasibility/standard/StandardDashboard.jsx";
import { standardTabsFor } from "@/sims/project-feasibility/standard/standardLayout.js";
import { GameRules } from "@/sims/project-feasibility/domain/game/GameRules.js";

const canEditRoomSheet = (sheet) => GameRules.canEditSheet("room", sheet);

/**
 * Game settings of a Standard family room (Human Capital, Real Estate,
 * Agribusiness): the project's Premises tab, where the teacher edits the
 * PREMISES sheet for every team (its risk premium row included). The edits
 * are the room's (standard_edit over the websocket), never the project's.
 */
export function StandardGameSettings({ gameId, roomEdits, readOnly = false, send }) {
  const { data: cbm, isPending, isError } = useFeasibilityModel(gameId, "MXN", "MXN");
  const premisesTab = useMemo(() => standardTabsFor(cbm)?.find((tab) => tab.id === "premises"), [cbm]);
  const game = useMemo(
    () => ({
      edits: roomEdits ?? {},
      setEdit: (key, value) => send({ type: "standard_edit", payload: { key, value } }),
      resetEdits: readOnly ? undefined : () => send({ type: "standard_edits_reset" }),
      canEdit: readOnly ? () => false : canEditRoomSheet,
    }),
    [roomEdits, readOnly, send],
  );

  if (isError) return <Alert severity="error">Could not load the project&apos;s premises.</Alert>;
  if (isPending || !cbm) return <Typography>Loading the project&apos;s premises…</Typography>;
  if (!premisesTab) return <Alert severity="warning">This project has no Premises sheet.</Alert>;

  return (
    <>
      <Typography sx={{ mb: 2, color: "text.secondary" }}>
        Your changes to the PREMISES sheet apply to every team. Teams edit the other input sheets as their decisions.
      </Typography>
      <StandardDashboard tab={premisesTab} cbm={cbm} currency="MXN" game={game} />
    </>
  );
}
