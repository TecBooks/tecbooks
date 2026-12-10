import React, { useState } from "react";
import { Alert, Box, Button, Card, Stack, Typography } from "@mui/material";
import MapOutlined from "@mui/icons-material/MapOutlined";
import usePlayerSuppliers from "@/hooks/sims/project/usePlayerSuppliers.js";
import formatCurrency from "@/utils/sims/program/formatCurrency.util";
import SupplierMapDialog from "./SupplierMapDialog.jsx";

/**
 * The student's BOM list with the supplier of each part. Only team members
 * get the data; for anyone else (e.g. the teacher) the section is hidden.
 */
export default function PlayerBomSuppliers({ gameId, currency }) {
  const { data, isPending, isError, changeSupplier } = usePlayerSuppliers(gameId);
  const [activePart, setActivePart] = useState(null);
  const [saveError, setSaveError] = useState("");

  if (isPending || isError || !data) return null;

  const handleConfirm = (supplierId) => {
    setSaveError("");
    changeSupplier.mutate(
      { requiredMaterialId: activePart.requiredMaterialId, supplierId },
      {
        onSuccess: () => setActivePart(null),
        onError: (error) =>
          setSaveError(error?.response?.data?.error || "Could not change the supplier. Try again."),
      },
    );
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

      {saveError && <Alert severity="error" sx={{ mb: 2 }}>{saveError}</Alert>}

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
                  {part.supplierName ? ` · ${part.supplierName}, ${part.city}` : " · no supplier yet"}
                </Typography>
              </Box>
              <Button
                variant="outlined"
                size="small"
                startIcon={<MapOutlined />}
                onClick={() => setActivePart(part)}
                sx={{ whiteSpace: "nowrap" }}
              >
                Change location
              </Button>
            </Stack>
          </Card>
        ))}
      </Stack>

      <SupplierMapDialog
        open={Boolean(activePart)}
        part={activePart}
        suppliers={data.suppliers}
        currency={currency}
        saving={changeSupplier.isPending}
        onClose={() => {
          setSaveError("");
          setActivePart(null);
        }}
        onConfirm={handleConfirm}
      />
    </Box>
  );
}
