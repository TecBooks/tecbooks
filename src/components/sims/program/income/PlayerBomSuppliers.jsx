import React from "react";
import usePlayerSuppliers from "@/hooks/sims/project/usePlayerSuppliers.js";
import BomSuppliersList from "./BomSuppliersList.jsx";

/**
 * The student's BOM list with the supplier of each part (HTTP, per player).
 * Only team members get the data; for anyone else (e.g. the teacher) the
 * section is hidden. Game rooms use BomSuppliersList over the WebSocket.
 */
export default function PlayerBomSuppliers({ gameId, currency }) {
  const { data, isPending, isError, changeSupplier } = usePlayerSuppliers(gameId);

  if (isPending || isError || !data) return null;

  return (
    <BomSuppliersList
      data={data}
      currency={currency}
      saving={changeSupplier.isPending}
      onChange={(requiredMaterialId, supplierId) =>
        changeSupplier.mutateAsync({ requiredMaterialId, supplierId })
      }
    />
  );
}
