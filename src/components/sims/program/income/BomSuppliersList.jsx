import React, { useEffect, useState } from "react";
import { Alert, Box, Button, Card, Stack, Typography } from "@mui/material";
import MapOutlined from "@mui/icons-material/MapOutlined";
import formatCurrency from "@/utils/sims/program/formatCurrency.util";
import SupplierMapDialog from "./SupplierMapDialog.jsx";

/**
 * BOM list with the supplier of each part and the map to change it. Data
 * source agnostic: PlayerBomSuppliers feeds it over HTTP, a game room over
 * the WebSocket (team suppliers).
 *
 * data: { parts, suppliers, materialCostPerUnit } (amounts already in `currency`)
 * onChange(requiredMaterialId, supplierId): may return a promise; the dialog
 * closes when it resolves. Omit it (or readOnly) to only show the list.
 */
export default function BomSuppliersList({ data, currency, onChange, readOnly = false, saving = false, error = "" }) {
  const [activePart, setActivePart] = useState(null);
  const [saveError, setSaveError] = useState("");
  const canChange = Boolean(onChange) && !readOnly;
  // Locked while the dialog was open: drop the choice so it doesn't reopen later.
  useEffect(() => {
    if (!canChange) setActivePart(null);
  }, [canChange]);

  const handleConfirm = async (supplierId) => {
    setSaveError("");
    try {
      await onChange(activePart.requiredMaterialId, supplierId);
      setActivePart(null);
    } catch (changeError) {
      setSaveError(changeError?.response?.data?.error || changeError?.message || "Could not change the supplier. Try again.");
    }
  };

  return (
    <Box sx={{ mt: 3 }}>
      <Typography variant="h6" sx={{ fontWeight: 700, color: "#073a5a", mb: 1 }}>
        BOM list
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Material cost per unit with your suppliers:{" "}
        <strong>{formatCurrency(data.materialCostPerUnit, currency)}</strong>
      </Typography>

      {(saveError || error) && <Alert severity="error" sx={{ mb: 2 }}>{saveError || error}</Alert>}

      <Stack spacing={1.5}>
        {data.parts.map((part) => (
          <Card key={part.requiredMaterialId} variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
            <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={2}>
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontWeight: 600 }} noWrap>
                  {part.description}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {formatCurrency(part.unitCost ?? part.excelCost, currency)} · {part.quantity} pcs
                  {part.qualityYield != null && part.goodUnitCost != null
                    ? ` · ${Number((part.qualityYield * 100).toFixed(1))}% yield → ${formatCurrency(part.goodUnitCost, currency)} per good unit`
                    : ""}
                  {part.supplierName
                    ? ` · ${part.supplierName}${part.supplierId === 0 ? " (project data)" : `, ${part.city}`}`
                    : " · no supplier yet"}
                </Typography>
              </Box>
              {canChange && (
                <Button
                  variant="outlined"
                  size="small"
                  startIcon={<MapOutlined />}
                  onClick={() => setActivePart(part)}
                  sx={{ whiteSpace: "nowrap" }}
                >
                  Change location
                </Button>
              )}
            </Stack>
          </Card>
        ))}
      </Stack>

      {canChange && (
        <SupplierMapDialog
          open={Boolean(activePart)}
          part={activePart}
          suppliers={data.suppliers}
          currency={currency}
          saving={saving}
          onClose={() => {
            setSaveError("");
            setActivePart(null);
          }}
          onConfirm={handleConfirm}
        />
      )}
    </Box>
  );
}
