import { useQuery } from '@tanstack/react-query'
import getFeasibilityModel from '@/api/sims/feasibility/getFeasibilityModel.service'
import { useGameRoomAccess } from '@/sims/project-feasibility/game/GameRoomAccessContext'

export default function useFeasibilityModel(gameId, currencyIn, currencyOut) {
  const roomAccess = useGameRoomAccess()
  return useQuery({
    // The room code is in the key: a player's read path differs from the owner's.
    queryKey: ['feasibility-model', gameId, currencyIn, currencyOut, roomAccess?.code ?? null],
    queryFn: () => getFeasibilityModel(gameId, currencyIn, currencyOut, roomAccess),
    enabled: Number.isInteger(gameId) && gameId > 0,
  })
}
