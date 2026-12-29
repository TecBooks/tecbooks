import {
  getRoomFeasibilityModelUseCase,
  getRoomTableRowsUseCase,
} from '../usecases/game-room-model.usecase.js';
import { GAME_SESSION_HEADER } from '../utils/constants/auth.js';

// The game session token travels in a header (GAME_SESSION_HEADER, not the
// query string) so it stays out of request logs.

function roomRequest(context) {
  return {
    code: context.req.param('code'),
    token: context.req.header(GAME_SESSION_HEADER),
  };
}

// The room's Durable Object answers with the cached JSON: passed through as is.
export async function getRoomModelController(context) {
  const room = await getRoomFeasibilityModelUseCase(context.env, roomRequest(context));
  return new Response(room.body, { status: 200, headers: { 'Content-Type': 'application/json' } });
}

export async function getRoomRowsController(context) {
  return context.json(await getRoomTableRowsUseCase(context.env, roomRequest(context)), 200);
}
