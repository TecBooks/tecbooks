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
import { DeleteOutline, EditOutlined } from "@mui/icons-material";
import { useState } from "react";
import { integratedSalary } from "@/sims/project-feasibility/model/applyDerivedBase";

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
// can't be removed - "delete" brings it down to 1 person - and every position
// needs at least 1 person. Positions the team added can be deleted.
const MIN_PER_POSITION = 1;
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

/**
 * The team's payroll during a game. Changes go to the server (onCreate /
 * onUpdate / onDelete) and come back to every team member; the table always
 * shows what the server holds.
 */
export function EmployeesEditor({ employees, loading, error, readOnly = false, onCreate, onUpdate, onDelete }) {
  const [editing, setEditing] = useState(null); // { id?, initial }
  const [deleting, setDeleting] = useState(null);
  // Project positions only go down to the minimum; already there = nothing to delete.
  const cannotDelete = (employee) =>
    isProjectPosition(employee) && (Number(employee.cantidad) || 0) <= MIN_PER_POSITION;
  const deleteHint = (employee) => {
    if (!isProjectPosition(employee)) return "Delete";
    return cannotDelete(employee)
      ? `Project positions can't be removed; this one is already at ${MIN_PER_POSITION} person`
      : `Project positions can't be removed: reduce to ${MIN_PER_POSITION} person`;
  };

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
                    <Tooltip title={deleteHint(employee)}>
                      <span>
                        <IconButton
                          size="small"
                          aria-label={`Delete ${employee.name}`}
                          disabled={cannotDelete(employee)}
                          onClick={() => setDeleting(employee)}
                        >
                          <DeleteOutline fontSize="small" />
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

      <Dialog open={Boolean(deleting)} onClose={() => setDeleting(null)}>
        <DialogTitle>{isProjectPosition(deleting) ? "Reduce position" : "Delete position"}</DialogTitle>
        <DialogContent>
          {isProjectPosition(deleting)
            ? `"${deleting?.name}" is one of the project's positions, so it can't be removed. Reduce it from ${deleting?.cantidad} to ${MIN_PER_POSITION} person?`
            : `Delete "${deleting?.name}" from your team's payroll?`}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleting(null)}>Cancel</Button>
          <Button
            color="error"
            variant="contained"
            onClick={() => {
              onDelete(deleting.id);
              setDeleting(null);
            }}
          >
            {isProjectPosition(deleting) ? `Reduce to ${MIN_PER_POSITION}` : "Delete"}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
