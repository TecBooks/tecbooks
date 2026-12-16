import { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import {
  getProductionFieldLimits,
  PRODUCTION_LINE_FIELDS,
  validateProductionLineField,
} from "../utils/productionLineValidation";
import { directStaff, lineOpeningCost } from "../game/productionLines";
import {
  LINE_OPENING_EXTRA_COST,
  NORMAL_SHIFT_HOURS,
  QUALITY_LOSS_PER_EXTRA_HOUR,
  STAFF_SHORTFALL_PENALTY,
} from "../../../utils/constants/game.js";

export default function ProductionLinesPanel({
  productionData,
  teamId,
  employees,
  currencyError,
  formatMoney,
  readOnly = false,
  locked = false,
  send,
  socketError,
}) {
  const team = productionData?.teams?.[teamId];

  if (!productionData || !team) {
    return (
      <Alert severity="error">
        Could not load this team's production. Reload the game to reconnect.
      </Alert>
    );
  }

  const crew = productionData.crew ?? [];
  const openLineCount = team.lines.filter((line) => line.open).length;
  const annualCapacity = team.lines.reduce(
    (total, line) => total + (line.open ? line.annualCapacity : 0),
    0,
  );
  const staff = employees ? directStaff(employees) : null;
  const required = Math.round(team.requiredStaff ?? 0);
  const coverage = staff !== null && required > 0 ? Math.min(1, staff / required) : 1;
  const openingCost = employees ? lineOpeningCost(crew, employees) : null;

  return (
    <Box sx={{ py: 1 }}>
      <Stack spacing={0.5} sx={{ mb: 2 }}>
        <Typography color="text.secondary">
          Team annual capacity:{" "}
          <strong>{Math.round(annualCapacity).toLocaleString("en-US")} units</strong>
          {" "}· Units sold each year can't exceed capacity × quality yield.
        </Typography>
        {staff !== null && required > 0 && (
          <Typography color="text.secondary">
            Direct labor: <strong>{staff}</strong> of {required} people the{" "}
            {openLineCount} open lines need ({Math.round(coverage * 100)}%) ·
            minimum {team.minimumStaff}
          </Typography>
        )}
      </Stack>

      {coverage < 1 && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Your lines are understaffed: quality yield is{" "}
          {Math.round(STAFF_SHORTFALL_PENALTY * (1 - coverage) * 100)}% lower,
          so you make more scrap per good unit. Hire direct labor (DL positions)
          in Payroll to recover it.
        </Alert>
      )}
      {socketError && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {socketError}
        </Alert>
      )}
      {currencyError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          Could not convert the game amounts: {currencyError}
        </Alert>
      )}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", md: "repeat(3, minmax(0, 1fr))" },
          gap: 2,
          alignItems: "stretch",
        }}
      >
        {team.lines.map((line) => (
          <ProductionLine
            key={line.id}
            line={line}
            teamId={teamId}
            balance={team.balance}
            crew={crew}
            openingCost={openingCost}
            canOpen={line.open || line.id === openLineCount + 1}
            readOnly={readOnly || locked}
            locked={locked}
            formatMoney={formatMoney}
            send={send}
          />
        ))}
      </Box>
    </Box>
  );
}

export function ProductionLine({
  line,
  teamId,
  balance,
  crew,
  openingCost,
  canOpen,
  readOnly,
  locked = false,
  formatMoney,
  send,
}) {
  const [drafts, setDrafts] = useState({});
  const [fieldErrors, setFieldErrors] = useState({});
  const extraHours = Math.max(0, line.hoursShift - NORMAL_SHIFT_HOURS);
  const affordable = openingCost !== null && openingCost <= balance;

  const updateField = (field, rawValue) => {
    const validation = validateProductionLineField(field, rawValue, line);
    setDrafts((current) => ({ ...current, [field]: rawValue }));
    setFieldErrors((current) => ({
      ...current,
      [field]: validation.error,
    }));
    if (validation.error) return;
    send({
      type: "update_production_line",
      payload: { teamId, lineId: line.id, field, value: validation.value },
    });
  };

  useEffect(() => {
    setDrafts((current) => {
      const next = { ...current };
      for (const { field } of PRODUCTION_LINE_FIELDS) {
        if (
          next[field] !== undefined &&
          !fieldErrors[field] &&
          Number(next[field]) === line[field]
        ) {
          delete next[field];
        }
      }
      return next;
    });
  }, [line, fieldErrors]);

  const openLine = () => {
    send({ type: "buy_production_line", payload: { teamId, lineId: line.id } });
  };

  return (
    <Card
      variant="outlined"
      sx={{
        height: "100%",
        borderColor: line.open ? "#1e90ff" : "divider",
        opacity: canOpen ? 1 : 0.72,
      }}
    >
      <CardContent>
        <Box
          sx={{
            display: "flex",
            justifyContent: "space-between",
            gap: 1,
            mb: 1,
          }}
        >
          <Typography
            variant="subtitle2"
            fontWeight={700}
            textTransform="uppercase"
          >
            Production line {line.id}
          </Typography>
          <Chip
            label={line.open ? "Active" : "Inactive"}
            size="small"
            sx={{
              borderRadius: 3,
              fontWeight: 700,
              color: line.open ? "#1b5e20" : "#616161",
              bgcolor: line.open ? "#d9f2df" : "#e5e5e5",
            }}
          />
        </Box>
        {line.open ? (
          <Stack spacing={1.5}>
            <Stack spacing={0.75}>
              {PRODUCTION_LINE_FIELDS.map(({ field, label }) => {
                const limits = getProductionFieldLimits(field, line);
                const value = drafts[field] ?? String(line[field]);
                if (readOnly) {
                  return (
                    <ReadOnlyField
                      key={field}
                      label={label}
                      value={value}
                    />
                  );
                }
                return (
                  <EditableField
                    key={field}
                    label={label}
                    value={value}
                    min={limits.min}
                    max={limits.max}
                    step={limits.step}
                    error={fieldErrors[field]}
                    onChange={(nextValue) =>
                      updateField(field, nextValue)
                    }
                  />
                );
              })}
              <ReadOnlyField label="Seconds x unit" value={String(line.secondsPerUnit ?? "—")} />
              <ReadOnlyField
                label="Units x hour"
                value={line.unitsPerHour.toFixed(2)}
              />
              <ReadOnlyField
                label="Annual capacity"
                value={Math.round(line.annualCapacity).toLocaleString("en-US")}
              />
            </Stack>
            {extraHours > 0 && (
              <Alert severity="warning">
                Shifts over {NORMAL_SHIFT_HOURS} h tire the crew: this line's
                quality yield drops{" "}
                {(extraHours * QUALITY_LOSS_PER_EXTRA_HOUR * 100).toFixed(1)}{" "}
                points.
              </Alert>
            )}
            <Typography variant="caption" color="text.secondary">
              Annual capacity = units per hour × hours per shift × shifts ×
              working days × working weeks per month × working months per
              year. Machine time and quality come from the project.
            </Typography>
          </Stack>
        ) : (
          <Stack spacing={1.5}>
            <Typography color="text.secondary">
              {locked
                ? "Paused: lines can be opened when the teacher resumes the round."
                : readOnly
                ? "View only: the teacher cannot open lines."
                : canOpen
                ? "Opening this line hires its crew:"
                : "Open the previous line first."}
            </Typography>
            {canOpen && !readOnly && (
              <Typography variant="body2">
                {crew.map((position) => `${position.hire} ${position.name}`).join(" + ")}
              </Typography>
            )}
            {openingCost !== null && (
              <Stack spacing={0.75}>
                <CostLabel muted>
                  Crew's first month: {formatMoney(openingCost - LINE_OPENING_EXTRA_COST)}
                </CostLabel>
                <CostLabel muted>
                  Line setup: {formatMoney(LINE_OPENING_EXTRA_COST)}
                </CostLabel>
                <CostLabel>Total: {formatMoney(openingCost)}</CostLabel>
              </Stack>
            )}
            {!readOnly && (
              <Button
                variant="contained"
                onClick={openLine}
                disabled={!canOpen || !affordable}
              >
                Open line
              </Button>
            )}
            {!readOnly && canOpen && openingCost !== null && !affordable && (
              <Typography variant="caption" color="error">
                The team balance is not enough to open this line.
              </Typography>
            )}
            {canOpen && (
              <Typography variant="caption" color="text.secondary">
                The crew stays on the payroll every year after.
              </Typography>
            )}
          </Stack>
        )}
      </CardContent>
    </Card>
  );
}

const editableFieldSx = {
  "& .MuiOutlinedInput-root": {
    bgcolor: "#e5f1f8",
    "&:hover": { bgcolor: "#fff" },
  },
};

function EditableField({ label, value, step, error, onChange }) {
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
      <Typography variant="body2" sx={{ flex: 1 }}>
        {label}
      </Typography>
      <TextField
        size="small"
        type="text"
        value={value}
        error={Boolean(error)}
        helperText={error || " "}
        inputProps={{
          inputMode: step < 1 ? "decimal" : "numeric",
          "aria-label": label,
          "aria-invalid": Boolean(error),
        }}
        onChange={(event) => onChange(event.target.value)}
        sx={{ width: 110, ...editableFieldSx }}
      />
    </Box>
  );
}

function ReadOnlyField({ label, value }) {
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
      <Typography variant="body2" sx={{ flex: 1 }}>
        {label}
      </Typography>
      <TextField
        size="small"
        value={value}
        inputProps={{ readOnly: true, "aria-label": label }}
        sx={{
          width: 90,
          "& .MuiOutlinedInput-root": {
            bgcolor: "#ededed",
          },
        }}
      />
    </Box>
  );
}

function CostLabel({ children, muted = false }) {
  return (
    <Box
      sx={{
        py: 0.75,
        px: 1,
        textAlign: "center",
        borderRadius: 2,
        color: muted ? "text.primary" : "#fff",
        bgcolor: muted ? "#e5e5e5" : "#286991",
        fontSize: 13,
        fontWeight: 600,
      }}
    >
      {children}
    </Box>
  );
}
