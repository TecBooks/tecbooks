import { useEffect, useState } from "react";
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  LinearProgress,
  Stack,
  Typography,
} from "@mui/material";
import { NOTIFICATION_SECONDS } from "@/sims/project-feasibility/game/gameNotifications";
import { moneyColor } from "@/sims/project-feasibility/game/formatMXN";

const TICK_MS = 100;

/**
 * One real-time notice at a time (useGameNotifications queue). Closes itself
 * after NOTIFICATION_SECONDS, or earlier with "Got it".
 */
export default function GameNotificationDialog({ notice, pendingCount = 0, onClose }) {
  const [elapsed, setElapsed] = useState(0);
  const total = NOTIFICATION_SECONDS * 1000;

  useEffect(() => {
    if (!notice) return undefined;
    setElapsed(0);
    const started = Date.now();
    const timer = setInterval(() => {
      const passed = Date.now() - started;
      setElapsed(passed);
      if (passed >= total) {
        clearInterval(timer);
        onClose();
      }
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [notice, total, onClose]);

  if (!notice) return null;
  const secondsLeft = Math.max(0, Math.ceil((total - elapsed) / 1000));

  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth aria-live="assertive">
      <LinearProgress
        variant="determinate"
        value={Math.min(100, (elapsed / total) * 100)}
        color={["warning", "success", "error"].includes(notice.severity) ? notice.severity : "primary"}
        aria-hidden
      />
      <DialogContent sx={{ pt: 2 }}>
        <Alert severity={notice.severity} variant="outlined" sx={{ border: 0, p: 0 }}>
          <AlertTitle sx={{ fontWeight: 700, fontSize: 18 }}>{notice.title}</AlertTitle>
          <Stack spacing={0.5}>
            {notice.lines.map((line) =>
              typeof line === "string" ? (
                <Typography key={line} variant="body2">{line}</Typography>
              ) : (
                <Typography key={line.label} variant="body2" color="text.primary">
                  {line.label}:{" "}
                  <Box component="strong" sx={{ color: moneyColor(line.amount) }}>{line.value}</Box>
                </Typography>
              ),
            )}
          </Stack>
        </Alert>
        {notice.effects.length > 0 && (
          <Box sx={{ mt: 2, p: 1.5, borderRadius: 2, bgcolor: "rgba(7, 58, 90, 0.06)" }}>
            <Typography variant="overline" color="text.secondary">Effect on your team</Typography>
            {notice.effects.map((effect) => (
              <Typography key={effect} variant="body2" fontWeight={600}>{effect}</Typography>
            ))}
          </Box>
        )}
      </DialogContent>
      <DialogActions sx={{ justifyContent: "space-between", px: 3, pb: 2 }}>
        <Typography variant="caption" color="text.secondary">
          Closes in {secondsLeft}s{pendingCount > 0 ? ` · ${pendingCount} more` : ""}
        </Typography>
        <Button variant="contained" onClick={onClose}>Got it</Button>
      </DialogActions>
    </Dialog>
  );
}
