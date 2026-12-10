import React, { useState } from "react";
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  List,
  ListItemButton,
  ListItemText,
  Stack,
  Typography,
} from "@mui/material";
import { ComposableMap, Geographies, Geography, Line, Marker } from "react-simple-maps";
import formatCurrency from "@/utils/sims/program/formatCurrency.util";

const WORLD_TOPOLOGY = "https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json";

// The project has no plant location yet; this is the default. Replace it once
// the project stores its own location.
const PLANT = { name: "Plant (default location)", latitude: 25.6866, longitude: -100.3161 };

/** The price a supplier would charge for this part (same rule as the worker). */
function previewCost(excelCost, priceLevel) {
  return Math.max(0.01, Math.round(Number(excelCost) * Number(priceLevel) * 100) / 100);
}

/**
 * Map + list to pick a supplier for one BOM part. The line runs from the
 * selected supplier to the plant.
 */
export default function SupplierMapDialog({ open, part, suppliers, currency, saving, onClose, onConfirm }) {
  const [selectedId, setSelectedId] = useState(null);
  const currentId = part?.supplierId ?? null;
  const chosenId = selectedId ?? currentId;
  const chosen = suppliers.find((supplier) => supplier.id === chosenId) ?? null;

  const handleClose = () => {
    setSelectedId(null);
    onClose();
  };

  return (
    <Dialog open={open} onClose={saving ? undefined : handleClose} maxWidth="md" fullWidth>
      <DialogTitle>
        Change supplier{part ? ` — ${part.description}` : ""}
      </DialogTitle>
      <DialogContent>
        <ComposableMap projection="geoEqualEarth" projectionConfig={{ scale: 150 }} style={{ width: "100%", height: 320 }}>
          <Geographies geography={WORLD_TOPOLOGY}>
            {({ geographies }) =>
              geographies.map((geo) => (
                <Geography key={geo.rsmKey} geography={geo} fill="#e2e8f0" stroke="#cbd5e1" />
              ))
            }
          </Geographies>

          {chosen && (
            <Line
              from={[chosen.longitude, chosen.latitude]}
              to={[PLANT.longitude, PLANT.latitude]}
              stroke="#1e90ff"
              strokeWidth={2}
            />
          )}

          {suppliers.map((supplier) => (
            <Marker
              key={supplier.id}
              coordinates={[supplier.longitude, supplier.latitude]}
              onClick={() => setSelectedId(supplier.id)}
            >
              <circle
                r={supplier.id === chosenId ? 7 : 5}
                fill={supplier.id === chosenId ? "#1e90ff" : "#64748b"}
                stroke="#fff"
                strokeWidth={1.5}
                style={{ cursor: "pointer" }}
              />
            </Marker>
          ))}

          <Marker coordinates={[PLANT.longitude, PLANT.latitude]}>
            <circle r={6} fill="#b91c1c" stroke="#fff" strokeWidth={1.5} />
          </Marker>
        </ComposableMap>

        <List dense>
          {suppliers.map((supplier) => (
            <ListItemButton
              key={supplier.id}
              selected={supplier.id === chosenId}
              onClick={() => setSelectedId(supplier.id)}
            >
              <ListItemText
                primary={`${supplier.name} · ${supplier.city}, ${supplier.country}`}
                secondary={`Price: ${formatCurrency(previewCost(part?.excelCost, supplier.priceLevel), currency)} per unit`}
              />
            </ListItemButton>
          ))}
        </List>

        {chosen && (
          <Stack sx={{ mt: 1 }}>
            <Typography variant="body2" color="text.secondary">
              Selected: {chosen.name}. Excel cost {formatCurrency(part?.excelCost, currency)} ×{" "}
              {chosen.priceLevel} = {formatCurrency(previewCost(part?.excelCost, chosen.priceLevel), currency)}.
            </Typography>
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={handleClose} disabled={saving}>Cancel</Button>
        <Button
          variant="contained"
          disabled={saving || !chosen || chosen.id === currentId}
          onClick={() => onConfirm(chosen.id)}
        >
          {saving ? "Saving…" : "Confirm"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
