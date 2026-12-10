import {
  changePlayerSupplier,
  getPlayerSupplierView,
} from '../services/player-supplier.service.js';
import { roomIdForProjectGame } from '../models/player-supplier.model.js';

function parseGameId(context) {
  const gameId = Number(context.req.param('gameId'));
  return Number.isInteger(gameId) && gameId >= 1 ? gameId : null;
}

export async function getPlayerSuppliersController(context) {
  const gameId = parseGameId(context);
  if (!gameId) return context.json({ error: 'invalid_game_id' }, 400);

  const view = await getPlayerSupplierView(context.env.DB, {
    gameId,
    userId: context.get('userId'),
  });
  return context.json(view, 200);
}

export async function changePlayerSupplierController(context) {
  const gameId = parseGameId(context);
  if (!gameId) return context.json({ error: 'invalid_game_id' }, 400);

  const requiredMaterialId = Number(context.req.param('requiredMaterialId'));
  if (!Number.isInteger(requiredMaterialId) || requiredMaterialId < 1) {
    return context.json({ error: 'invalid_bom_part' }, 400);
  }

  const body = await context.req.json().catch(() => ({}));
  const userId = context.get('userId');
  const result = await changePlayerSupplier(context.env.DB, {
    gameId,
    userId,
    requiredMaterialId,
    supplierId: body?.supplierId,
  });

  // Tell everyone connected to this game (the team's sockets) to refresh.
  // The change is already saved, so a failed push must not fail the request.
  try {
    const roomId = await roomIdForProjectGame(context.env.DB, gameId);
    if (!roomId) return context.json(result, 200);
    const stub = context.env.GAME_ROOM.get(context.env.GAME_ROOM.idFromName(`games-${roomId}`));
    await stub.fetch('https://game-room/broadcast', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        type: 'bom_changed',
        userId,
        requiredMaterialId: result.requiredMaterialId,
        supplierId: result.supplierId,
        materialCostPerUnit: result.materialCostPerUnit,
      }),
    });
  } catch (error) {
    console.error('bom_changed broadcast failed', error);
  }

  return context.json(result, 200);
}
