import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { EditOutlined, PersonRemoveOutlined } from "@mui/icons-material";
import { useEffect, useState } from "react";
import { integratedSalary } from "@/sims/project-feasibility/model/applyDerivedBase";
import { directStaff, isLineCrewPosition } from "@/sims/project-feasibility/game/productionLines";
import { MIN_PER_POSITION } from "../../../../utils/constants/game.js";

// Rates are stored as decimals (0.03) and typed as percentages (3).
const RATE_COLUMNS = [
  { key: "imss", label: "IMSS" },
  { key: "infonavit", label: "Infonavit" },
  { key: "valesDespensa", label: "Grocery vouchers" },
  { key: "primaVacacional", label: "Vacation premium" },
  { key: "aguinaldo", label: "Christmas bonus" },
  { key: "fondoAhorro", label: "Savings fund" },
  { key: "comedor", label: "Cafeteria" },
  { key: "isr", label: "ISR" },
];

const EMPTY_FORM = {
  name: "",
  type: "",
  percepcion: "",
  cantidad: "1",
  ...Object.fromEntries(RATE_COLUMNS.map(({ key }) => [key, ""])),
};

const money = (value) =>
  Number(value ?? 0).toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const percent = (rate) =>
  `${Number(((rate ?? 0) * 100).toFixed(3)).toLocaleString("en-US")}%`;

const HEAD_CELL = { color: "white", fontWeight: 600, fontSize: 15, lineHeight: 1.2, py: 1.25 };
const BODY_CELL = { fontSize: 15 };

function toForm(employee) {
  return {
    name: employee.name ?? "",
    type: employee.type ?? "",
    percepcion: String(employee.percepcion ?? ""),
    cantidad: String(employee.cantidad ?? ""),
    ...Object.fromEntries(
      RATE_COLUMNS.map(({ key }) => [key, employee[key] ? String(Number((employee[key] * 100).toFixed(4))) : ""]),
    ),
  };
}

// Returns { employee } or { error }. Same limits the worker enforces.
function fromForm(form) {
  const name = form.name.trim();
  if (!name) return { error: "Name is required" };
  const number = (text) => (text === "" ? 0 : Number(text));
  const employee = {
    name,
    type: form.type.trim(),
    percepcion: number(form.percepcion),
    cantidad: number(form.cantidad),
  };
  if (!Number.isFinite(employee.percepcion) || employee.percepcion < 0) return { error: "Salary must be a number of 0 or more" };
  if (!Number.isInteger(employee.cantidad) || employee.cantidad < 0) return { error: "Quantity must be a whole number of 0 or more" };
  for (const { key, label } of RATE_COLUMNS) {
    const value = number(form[key]);
    if (!Number.isFinite(value) || value < 0) return { error: `${label} must be a percentage of 0 or more` };
    employee[key] = value / 100;
  }
  return { employee };
}

// Same rules as the worker (team-employees.service.js): a project position
// can't be removed and keeps at least 1 person. Positions the team added can
// be removed completely.
const MIN_MESSAGE = `Each position needs at least ${MIN_PER_POSITION} person`;
const isProjectPosition = (employee) => employee?.fromProject !== false;

// keepZero: an uploaded row with 0 people may stay at 0 until someone raises it.
function EmployeeDialog({ open, initial, keepZero = false, onClose, onSave }) {
  const [form, setForm] = useState(initial);
  const [error, setError] = useState("");
  const field = (key) => ({
    value: form[key],
    onChange: (event) => setForm((current) => ({ ...current, [key]: event.target.value })),
    size: "small",
    fullWidth: true,
  });
  const save = () => {
    const result = fromForm(form);
    if (result.error) {
      setError(result.error);
      return;
    }
    if (result.employee.cantidad < MIN_PER_POSITION && !(keepZero && result.employee.cantidad === 0)) {
      setError(MIN_MESSAGE);
      return;
    }
    onSave(result.employee);
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{initial.name ? "Edit position" : "Add position"}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField label="Name" autoFocus {...field("name")} helperText='Start with MOD, MOID or IM to set the labor category (e.g. "MOD Operator")' />
          <TextField label="Type" {...field("type")} helperText='"operacion" or "administracion"' />
          <Stack direction="row" spacing={2}>
            <TextField label="Monthly salary" inputMode="decimal" {...field("percepcion")} />
            <TextField label="Quantity" inputMode="numeric" {...field("cantidad")} />
          </Stack>
          <Box sx={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 2 }}>
            {RATE_COLUMNS.map(({ key, label }) => (
              <TextField key={key} label={`${label} (%)`} inputMode="decimal" {...field(key)} />
            ))}
          </Box>
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={save}>Save</Button>
      </DialogActions>
    </Dialog>
  );
}

// "Reduce staff": take N people out of a position (1 by default). Project
// positions stop at MIN_PER_POSITION; a position the team added can go to 0, which removes it.
// Direct labor (DL) also stops where the open lines' minimum staff is reached
// (lineSpare = people above that minimum; the worker enforces the same rule).
function ReduceStaffDialog({ employee, lineSpare, onClose, onReduce, onRemove }) {
  const current = Number(employee.cantidad) || 0;
  const projectPosition = isProjectPosition(employee);
  const crewPosition = isLineCrewPosition(employee) && lineSpare !== undefined;
  const positionMax = projectPosition ? current - MIN_PER_POSITION : current;
  const max = crewPosition ? Math.min(positionMax, Math.max(0, lineSpare)) : positionMax;
  const [text, setText] = useState("1");
  const count = Number(text);
  const valid = Number.isInteger(count) && count >= 1 && count <= max;
  const after = current - (valid ? count : 0);
  const removesPosition = !projectPosition && valid && after === 0;
  const confirm = () => {
    if (!valid) return;
    if (removesPosition) onRemove();
    else onReduce(after);
  };

  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Reduce staff</DialogTitle>
      <DialogContent>
        <Typography sx={{ mb: 2 }}>
          <strong>{employee.name}</strong>: {current} {current === 1 ? "person" : "people"} now.
        </Typography>
        <TextField
          label="People to remove"
          value={text}
          autoFocus
          size="small"
          fullWidth
          inputProps={{ inputMode: "numeric" }}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter") confirm(); }}
          error={!valid}
          helperText={
            valid
              ? `${current} → ${after} ${after === 1 ? "person" : "people"}`
              : max >= 1
                ? `Use a whole number from 1 to ${max}`
                : "Your open lines are already at their minimum direct labor"
          }
        />
        {crewPosition && (
          <Typography variant="body2" color="warning.main" sx={{ mt: 1.5 }}>
            Direct labor runs your production lines: fewer people lowers quality
            yield (more scrap per good unit).
          </Typography>
        )}
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
          {projectPosition
            ? `This is one of the project's positions: it keeps at least ${MIN_PER_POSITION} person.`
            : removesPosition
              ? "This removes the position from your payroll."
              : "Your team added this position: removing everyone removes the position."}
        </Typography>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button color="warning" variant="contained" disabled={!valid} onClick={confirm}>
          {removesPosition ? "Remove position" : "Reduce"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/**
 * The team's payroll during a game. Changes go to the server (onCreate /
 * onUpdate / onDelete) and come back to every team member; the table always
 * shows what the server holds.
 */
// minimumDirectStaff: what the team's open lines need at least (production
// state); undefined outside a game with lines.
export function EmployeesEditor({ employees, loading, error, readOnly = false, minimumDirectStaff, onCreate, onUpdate, onDelete }) {
  const [editing, setEditing] = useState(null); // { id?, initial }
  const [reducing, setReducing] = useState(null);
  // Locked mid-edit (e.g. the teacher paused): close the dialogs, nothing can be saved.
  useEffect(() => {
    if (!readOnly) return;
    setEditing(null);
    setReducing(null);
  }, [readOnly]);
  // Project positions only go down to the minimum; already there = nothing to reduce.
  const cannotReduce = (employee) =>
    isProjectPosition(employee) && (Number(employee.cantidad) || 0) <= MIN_PER_POSITION;
  const reduceHint = (employee) =>
    cannotReduce(employee)
      ? `Project positions keep at least ${MIN_PER_POSITION} person`
      : "Reduce staff";

  const save = (employee) => {
    if (editing?.id) onUpdate(editing.id, employee);
    else onCreate(employee);
    setEditing(null);
  };

  return (
    <Box>
      <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1.5 }}>
        <Typography sx={{ fontWeight: 700, fontSize: 20, color: "#073a5a", textTransform: "uppercase" }}>
          Employee table
        </Typography>
        {!readOnly && (
          <Button variant="outlined" onClick={() => setEditing({ initial: EMPTY_FORM })}>
            Add employee
          </Button>
        )}
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert>}

      <TableContainer sx={{ borderRadius: 2, border: "1px solid", borderColor: "divider" }}>
        <Table size="small">
          <TableHead sx={{ bgcolor: "#0b2e4a" }}>
            <TableRow>
              <TableCell sx={HEAD_CELL}>Name</TableCell>
              <TableCell sx={HEAD_CELL}>Type</TableCell>
              <TableCell sx={HEAD_CELL} align="right">Salary</TableCell>
              {RATE_COLUMNS.map(({ key, label }) => (
                <TableCell key={key} sx={HEAD_CELL} align="right">{label}</TableCell>
              ))}
              <TableCell sx={HEAD_CELL} align="right">Integrated salary</TableCell>
              <TableCell sx={HEAD_CELL} align="right">Quantity</TableCell>
              {!readOnly && <TableCell sx={HEAD_CELL} />}
            </TableRow>
          </TableHead>
          <TableBody>
            {loading && (
              <TableRow>
                <TableCell colSpan={RATE_COLUMNS.length + 6} sx={BODY_CELL}>Loading payroll…</TableCell>
              </TableRow>
            )}
            {!loading && employees.length === 0 && (
              <TableRow>
                <TableCell colSpan={RATE_COLUMNS.length + 6} sx={BODY_CELL}>No positions yet.</TableCell>
              </TableRow>
            )}
            {employees.map((employee, index) => (
              <TableRow key={employee.id} sx={{ bgcolor: index % 2 ? "rgba(7, 58, 90, 0.04)" : "white" }}>
                <TableCell sx={BODY_CELL}>{employee.name}</TableCell>
                <TableCell sx={BODY_CELL}>
                  {employee.type ? <Chip size="small" label={employee.type} /> : null}
                </TableCell>
                <TableCell sx={BODY_CELL} align="right">{money(employee.percepcion)}</TableCell>
                {RATE_COLUMNS.map(({ key }) => (
                  <TableCell key={key} sx={BODY_CELL} align="right">{percent(employee[key])}</TableCell>
                ))}
                <TableCell sx={BODY_CELL} align="right">{money(integratedSalary(employee).salarioIntegrado)}</TableCell>
                <TableCell sx={BODY_CELL} align="right">{employee.cantidad}</TableCell>
                {!readOnly && (
                  <TableCell sx={{ ...BODY_CELL, whiteSpace: "nowrap" }} align="right">
                    <Tooltip title="Edit">
                      <IconButton size="small" aria-label={`Edit ${employee.name}`} onClick={() => setEditing({ id: employee.id, initial: toForm(employee) })}>
                        <EditOutlined fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title={reduceHint(employee)}>
                      <span>
                        <IconButton
                          size="small"
                          aria-label={`Reduce staff: ${employee.name}`}
                          disabled={cannotReduce(employee)}
                          onClick={() => setReducing(employee)}
                        >
                          <PersonRemoveOutlined fontSize="small" />
                        </IconButton>
                      </span>
                    </Tooltip>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      {editing && (
        <EmployeeDialog
          key={editing.id ?? "new"}
          open
          initial={editing.initial}
          keepZero={Boolean(editing.id) && Number(employees.find((employee) => employee.id === editing.id)?.cantidad) === 0}
          onClose={() => setEditing(null)}
          onSave={save}
        />
      )}

      {reducing && (
        <ReduceStaffDialog
          key={reducing.id}
          employee={reducing}
          lineSpare={minimumDirectStaff === undefined ? undefined : directStaff(employees) - minimumDirectStaff}
          onClose={() => setReducing(null)}
          onReduce={(cantidad) => {
            onUpdate(reducing.id, { cantidad });
            setReducing(null);
          }}
          onRemove={() => {
            onDelete(reducing.id);
            setReducing(null);
          }}
        />
      )}
    </Box>
  );
}
