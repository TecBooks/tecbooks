import { Alert } from "@mui/material";
import PauseCircleOutlineIcon from "@mui/icons-material/PauseCircleOutline";

// Pinned at the top of the student's game screen (the sidebar with the clock
// is not visible on phones): while the teacher pauses the round, every
// decision is locked here and in the worker (assertDecisionsOpen).
export default function PausedBanner({ paused }) {
  if (!paused) return null;
  return (
    <Alert
      severity="warning"
      variant="filled"
      icon={<PauseCircleOutlineIcon />}
      role="status"
      sx={{ position: "sticky", top: 0, zIndex: (theme) => theme.zIndex.appBar - 1, mb: 2, fontWeight: 600 }}
    >
      Game paused by the teacher. You can look at your numbers, but hiring, suppliers and production lines are locked until it resumes.
    </Alert>
  );
}
