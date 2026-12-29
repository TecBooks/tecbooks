import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  changePlayerSupplierRequest,
  getPlayerSuppliersRequest,
} from "@/sims/project-feasibility/api/supplier.api.js";

/**
 * The student's supplier arrangement for one game. A change refreshes this
 * query and the feasibility model (['feasibility-model', gameId] also covers
 * every currency variant), so all tabs recalculate.
 */
export default function usePlayerSuppliers(gameId) {
  const queryClient = useQueryClient();
  const enabled = Number.isInteger(gameId) && gameId > 0;

  const query = useQuery({
    queryKey: ["player-suppliers", gameId],
    queryFn: () => getPlayerSuppliersRequest(gameId),
    enabled,
    retry: false,
  });

  const changeSupplier = useMutation({
    mutationFn: ({ requiredMaterialId, supplierId }) =>
      changePlayerSupplierRequest(gameId, requiredMaterialId, supplierId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["player-suppliers", gameId] });
      await queryClient.invalidateQueries({ queryKey: ["feasibility-model", gameId] });
    },
  });

  return { ...query, changeSupplier };
}
