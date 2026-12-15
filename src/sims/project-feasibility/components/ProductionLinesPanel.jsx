import { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import {
  getProductionFieldLimits,
  PRODUCTION_LINE_FIELDS,
  validateProductionLineField,
} from "../utils/productionLineValidation";

export default function ProductionLinesPanel({
  productionData,
  teamId,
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

  const machines = productionData.machines ?? [];
  const openLineIds = team.lines
    .filter((line) => line.open)
    .map((line) => line.id);
  const annualCapacity = team.lines.reduce(
    (total, line) => total + (line.open ? line.annualCapacity : 0),
    0,
  );

  return (
    <Box sx={{ py: 1 }}>
      <Typography sx={{ mb: 2 }} color="text.secondary">
        Team annual capacity:{" "}
        <strong>
          {Math.round(annualCapacity).toLocaleString("en-US")} units
        </strong>
      </Typography>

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
            machines={machines}
            teamId={teamId}
            balance={team.balance}
            monthlySharedCosts={team.monthlySharedCosts}
            activeLineCount={openLineIds.length}
            canOpen={line.open || line.id === openLineIds.length + 1}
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
  machines,
  teamId,
  balance,
  monthlySharedCosts,
  activeLineCount,
  canOpen,
  readOnly,
  locked = false,
  formatMoney,
  send,
}) {
  const [selectedMachineId, setSelectedMachineId] = useState("");
  const [drafts, setDrafts] = useState({});
  const [fieldErrors, setFieldErrors] = useState({});
  const selectedMachine = machines.find(
    (machine) => machine.id === Number(selectedMachineId),
  );
  const projectedOperatingCost = selectedMachine
    ? (Number(monthlySharedCosts ?? 0) / (activeLineCount + 1) +
        Number(selectedMachine.monthlyMaintenanceCost ?? 0)) *
      getScheduleFactor(line)
    : null;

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

  const purchaseLine = () => {
    if (!selectedMachine) return;
    send({
      type: "buy_production_line",
      payload: {
        teamId,
        lineId: line.id,
        machineId: selectedMachine.id,
      },
    });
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
            <Typography variant="body2" color="text.secondary">
              {line.machineName ?? "Initial line"}
            </Typography>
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
              <ReadOnlyField
                label="Units x hour"
                value={line.unitsPerHour.toFixed(2)}
              />
              <ReadOnlyField
                label="Annual capacity"
                value={Math.round(line.annualCapacity).toLocaleString("en-US")}
              />
            </Stack>
            <Typography variant="caption" color="text.secondary">
              Annual capacity = units per hour × hours per shift × shifts ×
              working days × working weeks per month × working months per
              year.
            </Typography>
            <CostLabel>
              Operating cost: {formatMoney(line.monthlyOperatingCost)} / month
            </CostLabel>
          </Stack>
        ) : (
          <Stack spacing={1.5}>
            <Typography color="text.secondary">
              {locked
                ? "Paused: lines can be bought when the teacher resumes the round."
                : readOnly
                ? "View only: the teacher cannot open lines."
                : canOpen
                ? "Choose a machine to open this line."
                : "Open the previous line first."}
            </Typography>
            <FormControl
              size="small"
              fullWidth
              disabled={readOnly || !canOpen || !machines.length}
              sx={editableFieldSx}
            >
              <InputLabel id={`machine-label-${line.id}`}>Machine</InputLabel>
              <Select
                labelId={`machine-label-${line.id}`}
                value={selectedMachineId}
                label="Machine"
                onChange={(event) => setSelectedMachineId(event.target.value)}
              >
                {machines.map((machine) => (
                  <MenuItem
                    key={machine.id}
                    value={String(machine.id)}
                    disabled={
                      !Number.isFinite(machine.purchaseCost) ||
                      machine.purchaseCost <= 0
                    }
                  >
                    {machine.name} — {formatMoney(machine.purchaseCost)}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            {selectedMachine && (
              <Typography variant="body2" color="text.secondary">
                Time per unit:{" "}
                {selectedMachine.cycleTime ||
                  selectedMachine.processSeconds ||
                  "default"}
                {" s"}
                {selectedMachine.operators
                  ? ` · Operators: ${selectedMachine.operators}`
                  : ""}
              </Typography>
            )}
            {machines.length === 0 && (
              <Alert severity="info">
                This project has no manufacturing machines configured.
              </Alert>
            )}
            {selectedMachine && (
              <Stack spacing={0.75}>
                <CostLabel muted>
                  Purchase cost: {formatMoney(selectedMachine.purchaseCost)}
                </CostLabel>
                <CostLabel>
                  Operating cost: {formatMoney(projectedOperatingCost)} / month
                </CostLabel>
              </Stack>
            )}
            {!readOnly && (
              <Button
                variant="contained"
                onClick={purchaseLine}
                disabled={
                  !canOpen ||
                  !selectedMachine ||
                  selectedMachine.purchaseCost > balance
                }
              >
                Buy and open line
              </Button>
            )}
            {!readOnly && selectedMachine && selectedMachine.purchaseCost > balance && (
              <Typography variant="caption" color="error">
                The team balance is not enough for this machine.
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

function getScheduleFactor(line) {
  const referenceMonthlyHours = 7.5 * 2 * 5 * 4;
  const scheduledMonthlyHours =
    line.hoursShift *
    line.shifts *
    line.weekWorkingDays *
    line.monthsWorkingWeeks;
  return scheduledMonthlyHours / referenceMonthlyHours;
}
