import { useQuery } from '@tanstack/react-query'
import { getTableRowsRequest } from '@/sims/project-feasibility/api/rows.api.js'
import { useGameRoomAccess } from '@/sims/project-feasibility/game/GameRoomAccessContext'

export default function useTableRows(gameId) {
  const roomAccess = useGameRoomAccess()
  return useQuery({
    queryKey: ['table-rows', gameId, roomAccess?.code ?? null],
    queryFn: () => getTableRowsRequest(gameId, roomAccess),
    enabled: Number.isInteger(gameId) && gameId > 0,
  })
}
