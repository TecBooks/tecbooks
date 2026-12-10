import workerApi from "@/utils/worker.util";

/** The student's BOM with the chosen supplier per part, plus the supplier catalog. */
export async function getPlayerSuppliersRequest(gameId) {
  const { data } = await workerApi.get(`/api/feasibility/${gameId}/suppliers`);
  return data;
}

/** Picks a supplier for one BOM row of the student's own arrangement. */
export async function changePlayerSupplierRequest(gameId, requiredMaterialId, supplierId) {
  const { data } = await workerApi.put(
    `/api/feasibility/${gameId}/suppliers/${requiredMaterialId}`,
    { supplierId },
  );
  return data;
}
