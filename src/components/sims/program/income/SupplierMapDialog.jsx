import React, { useMemo, useState } from "react";
import {
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import Close from "@mui/icons-material/Close";
import { ComposableMap, Geographies, Geography, Line, Marker } from "react-simple-maps";
import formatCurrency from "@/utils/sims/program/formatCurrency.util";
import { PLANT_LOCATION } from "../../../../utils/constants/game.js";

const WORLD_TOPOLOGY = "https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json";

// The project has no plant location yet; this is the default. Replace it once
// the project stores its own location.
const PLANT = { name: "Plant", latitude: PLANT_LOCATION.latitude, longitude: PLANT_LOCATION.longitude };

const COLORS = { plant: "#0b1f4d", selected: "#ea6c00", other: "#94a3b8" };

// Same rules as the worker (supplier-assignment.logic.js): price = Excel cost
// x price level; the model pays per GOOD unit = price / quality yield.
function supplierPrice(excelCost, priceLevel) {
  return Math.max(0.01, Math.round(Number(excelCost) * Number(priceLevel) * 100) / 100);
}
function costPerGoodUnit(price, qualityYield) {
  const rate = Number(qualityYield);
  return Math.round((price / (rate > 0 && rate <= 1 ? rate : 1)) * 100) / 100;
}

const SORTS = [
  { key: "good", label: "Cost per good unit", compare: (a, b) => a.good - b.good },
  { key: "price", label: "Price", compare: (a, b) => a.price - b.price },
  { key: "quality", label: "Quality", compare: (a, b) => b.yieldRate - a.yieldRate },
];

// The worker's project supplier (team-suppliers.service.js): the uploaded
// project's own cost, where every team starts.
const placeOf = (supplier) =>
  supplier.isProjectSupplier ? "Project data · Excel cost" : `${supplier.city}, ${supplier.country}`;

const formatYield = (rate) => `${Number((rate * 100).toFixed(1))}%`;
const formatDelta = (delta) => `${delta > 0 ? "+" : ""}${(delta * 100).toFixed(1)}% vs current`;

/**
 * Pick a supplier for one BOM part. Compares price, quality yield and cost per
 * good unit (what enters the cash flow), with a map from the supplier to the plant.
 */
export default function SupplierMapDialog({ open, part, suppliers, currency, saving, onClose, onConfirm }) {
  const [selectedId, setSelectedId] = useState(null);
  const [sortKey, setSortKey] = useState("good");
  const money = (value) => formatCurrency(value, currency);

  const rows = useMemo(() => {
    const list = suppliers.map((supplier) => {
      const price = supplierPrice(part?.excelCost, supplier.priceLevel);
      const yieldRate = Number(supplier.qualityYield) > 0 ? Number(supplier.qualityYield) : 1;
      return { ...supplier, price, yieldRate, good: costPerGoodUnit(price, yieldRate) };
    });
    return list.sort(SORTS.find((sort) => sort.key === sortKey).compare);
  }, [suppliers, part, sortKey]);

  const currentId = part?.supplierId ?? null;
  const current = rows.find((row) => row.id === currentId) ?? null;
  const chosen = rows.find((row) => row.id === (selectedId ?? currentId)) ?? null;
  const switching = chosen && chosen.id !== currentId;
  const quantity = Number(part?.quantity) || 0;

  const handleClose = () => {
    setSelectedId(null);
    onClose();
  };

  return (
    <Dialog open={open} onClose={saving ? undefined : handleClose} maxWidth="lg" fullWidth>
      <DialogTitle sx={{ pr: 6 }}>
        <Typography variant="h6" component="span" fontWeight={700}>
          Change supplier{part ? ` — ${part.description}` : ""}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {part?.code ? `${part.code} · ` : ""}
          {quantity} {quantity === 1 ? "piece" : "pieces"} per unit · compare the real cost, not just the price
        </Typography>
        <IconButton aria-label="Close" onClick={handleClose} disabled={saving} sx={{ position: "absolute", right: 12, top: 12 }}>
          <Close />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers>
        {current && (
          <Paper elevation={0} sx={{ px: 2, py: 1.25, mb: 2, bgcolor: "#eef2fb", display: "flex", flexWrap: "wrap", gap: 2, alignItems: "center" }}>
            <Box sx={{ width: 10, height: 10, borderRadius: "50%", bgcolor: COLORS.plant }} />
            <Typography variant="body2" fontWeight={600}>Current supplier</Typography>
            <Typography variant="body2" fontWeight={700}>{current.name}</Typography>
            <Typography variant="body2" color="text.secondary">{placeOf(current)}</Typography>
            <Typography variant="body2">{money(current.price)} / unit</Typography>
            <Typography variant="body2">{formatYield(current.yieldRate)} yield</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ ml: "auto" }}>
              {money(current.good)} per good unit
            </Typography>
          </Paper>
        )}

        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "minmax(0, 1.6fr) minmax(0, 1fr)" }, gap: 2 }}>
          <Box>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
              <Typography variant="body2" color="text.secondary">Sort by</Typography>
              {SORTS.map((sort) => (
                <Chip
                  key={sort.key}
                  label={sort.label}
                  variant={sortKey === sort.key ? "filled" : "outlined"}
                  color={sortKey === sort.key ? "primary" : "default"}
                  onClick={() => setSortKey(sort.key)}
                />
              ))}
            </Stack>
            <Table size="small">
              <TableHead>
                <TableRow sx={{ "& th": { color: "text.secondary", fontSize: 12, textTransform: "uppercase" } }}>
                  <TableCell>Supplier</TableCell>
                  <TableCell align="right">Price</TableCell>
                  <TableCell align="right">Yield</TableCell>
                  <TableCell align="right">Per good unit</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map((row) => {
                  const isCurrent = row.id === currentId;
                  const isChosen = switching && row.id === chosen.id;
                  const delta = current && !isCurrent ? row.good / current.good - 1 : null;
                  return (
                    <TableRow
                      key={row.id}
                      hover
                      onClick={() => setSelectedId(row.id)}
                      sx={{
                        cursor: "pointer",
                        bgcolor: isChosen ? "#fff4ea" : isCurrent ? "#f5f7fb" : undefined,
                        boxShadow: isChosen ? `inset 3px 0 0 ${COLORS.selected}` : undefined,
                      }}
                    >
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>{row.name}</Typography>
                        <Typography variant="caption" color="text.secondary">{placeOf(row)}</Typography>
                      </TableCell>
                      <TableCell align="right">{money(row.price)}</TableCell>
                      <TableCell align="right">{formatYield(row.yieldRate)}</TableCell>
                      <TableCell align="right">
                        <Typography variant="body2" fontWeight={700}>{money(row.good)}</Typography>
                        <Typography
                          variant="caption"
                          sx={{ color: isCurrent ? "text.secondary" : delta > 0 ? "error.main" : "success.main" }}
                        >
                          {isCurrent ? "current" : delta == null ? "" : formatDelta(delta)}
                        </Typography>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
              Per good unit = price ÷ quality yield: you also pay for the parts that fail quality.
            </Typography>
          </Box>

          <Stack spacing={2}>
            <Paper variant="outlined" sx={{ p: 1, borderRadius: 2 }}>
              <ComposableMap projection="geoEqualEarth" projectionConfig={{ scale: 150 }} style={{ width: "100%", height: 200 }}>
                <Geographies geography={WORLD_TOPOLOGY}>
                  {({ geographies }) =>
                    geographies.map((geo) => <Geography key={geo.rsmKey} geography={geo} fill="#e2e8f0" stroke="#cbd5e1" />)
                  }
                </Geographies>
                {chosen && (
                  <Line
                    from={[chosen.longitude, chosen.latitude]}
                    to={[PLANT.longitude, PLANT.latitude]}
                    stroke={COLORS.selected}
                    strokeWidth={2}
                    strokeDasharray="4 3"
                  />
                )}
                {rows.map((row) => (
                  <Marker key={row.id} coordinates={[row.longitude, row.latitude]} onClick={() => setSelectedId(row.id)}>
                    <circle
                      r={row.id === chosen?.id ? 7 : 5}
                      fill={row.id === chosen?.id ? COLORS.selected : row.id === currentId ? COLORS.plant : COLORS.other}
                      stroke="#fff"
                      strokeWidth={1.5}
                      style={{ cursor: "pointer" }}
                    />
                  </Marker>
                ))}
                <Marker coordinates={[PLANT.longitude, PLANT.latitude]}>
                  <rect x={-5} y={-5} width={10} height={10} fill={COLORS.plant} stroke="#fff" strokeWidth={1.5} />
                </Marker>
              </ComposableMap>
              <Stack direction="row" spacing={2} sx={{ px: 1, pb: 0.5 }}>
                {[
                  ["Plant / current", COLORS.plant],
                  ["Selected", COLORS.selected],
                  ["Other", COLORS.other],
                ].map(([label, color]) => (
                  <Stack key={label} direction="row" spacing={0.5} alignItems="center">
                    <Box sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: color }} />
                    <Typography variant="caption" color="text.secondary">{label}</Typography>
                  </Stack>
                ))}
              </Stack>
            </Paper>

            {switching && <SwitchSummary current={current} chosen={chosen} quantity={quantity} money={money} />}
          </Stack>
        </Box>
      </DialogContent>

      <DialogActions sx={{ px: 3, py: 2, justifyContent: "space-between" }}>
        <Typography variant="caption" color="text.secondary">
          The project's cash flow and IRR are recalculated after you confirm.
        </Typography>
        <Stack direction="row" spacing={1}>
          <Button onClick={handleClose} disabled={saving}>Cancel</Button>
          <Button variant="contained" disabled={saving || !switching} onClick={() => onConfirm(chosen.id)}>
            {saving ? "Saving…" : switching ? `Switch to ${chosen.isProjectSupplier ? "project supplier" : chosen.city}` : "Choose a supplier"}
          </Button>
        </Stack>
      </DialogActions>
    </Dialog>
  );
}

function SwitchSummary({ current, chosen, quantity, money }) {
  const perUnitDelta = current ? (chosen.good - current.good) * quantity : null;
  const cheaperPriceButDearer = current && chosen.price < current.price && chosen.good > current.good;
  const dearerPriceButCheaper = current && chosen.price > current.price && chosen.good < current.good;

  return (
    <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
      <Typography variant="overline" color="text.secondary">If you switch to</Typography>
      <Typography variant="h6" fontWeight={700} sx={{ mb: 1 }}>{chosen.name}</Typography>
      <Stack spacing={0.75}>
        <Stack direction="row" justifyContent="space-between">
          <Typography variant="body2">Cost per good unit</Typography>
          <Typography variant="body2">
            {current ? `${money(current.good)} → ` : ""}{money(chosen.good)}
          </Typography>
        </Stack>
        {perUnitDelta != null && (
          <Stack direction="row" justifyContent="space-between">
            <Typography variant="body2">Material cost per product ({quantity} pcs)</Typography>
            <Typography variant="body2" fontWeight={700} sx={{ color: perUnitDelta > 0 ? "error.main" : "success.main" }}>
              {perUnitDelta > 0 ? "+" : ""}{money(perUnitDelta)}
            </Typography>
          </Stack>
        )}
      </Stack>
      {(cheaperPriceButDearer || dearerPriceButCheaper) && (
        <Box sx={{ mt: 1.5, p: 1.5, borderRadius: 1.5, bgcolor: cheaperPriceButDearer ? "#fdeee6" : "#e8f5e9" }}>
          <Typography variant="body2" sx={{ color: cheaperPriceButDearer ? "#9a3412" : "#1b5e20" }}>
            {cheaperPriceButDearer
              ? "Lower price than your current supplier, but after scrap it costs more per good unit."
              : "Higher price than your current supplier, but its better quality makes each good unit cheaper."}
          </Typography>
        </Box>
      )}
    </Paper>
  );
}
