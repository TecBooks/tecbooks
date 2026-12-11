import {
  getRoomFeasibilityModelUseCase,
  getRoomTableRowsUseCase,
} from '../usecases/game-room-model.usecase.js';

// The game session token travels in a header (not the query string) so it
// stays out of request logs.
export const GAME_SESSION_HEADER = 'X-Game-Session';

function roomRequest(context) {
  return {
    code: context.req.param('code'),
    token: context.req.header(GAME_SESSION_HEADER),
  };
}

export async function getRoomModelController(context) {
  return context.json(await getRoomFeasibilityModelUseCase(context.env, roomRequest(context)), 200);
}

export async function getRoomRowsController(context) {
  return context.json(await getRoomTableRowsUseCase(context.env, roomRequest(context)), 200);
}
