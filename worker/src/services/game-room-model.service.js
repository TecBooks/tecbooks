import { getGameById } from '../models/feasibility-read.model.js';
import { verifyGameSessionToken } from '../utils/game-session-token.js';
import { buildFeasibilityModel } from './feasibility-model.service.js';
import { findActiveGameRoom } from './game-room.service.js';
import { listTableRowsForGame } from './row-table.service.js';

function httpError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

// Players don't own the room's project, so the owner-only /api/feasibility
// routes 404 for them. Here the game session token (from the join) is the
// proof of access, and only the room's own project can be read.
async function requireRoomProjectGame(env, code, token) {
  const room = await findActiveGameRoom(env.DB, code);
  if (!room) throw httpError('room_not_found', 404);

  const identity = token ? await verifyGameSessionToken(env.JWT_SECRET, token, room) : null;
  if (!identity) throw httpError('invalid_game_session', 401);

  const game = room.project_game_id ? await getGameById(env.DB, room.project_game_id) : null;
  if (!game) throw httpError('game_not_found', 404);
  return game;
}

export async function getRoomFeasibilityModel(env, { code, token }) {
  const game = await requireRoomProjectGame(env, code, token);
  return buildFeasibilityModel(env.DB, game);
}

export async function getRoomTableRows(env, { code, token }) {
  const game = await requireRoomProjectGame(env, code, token);
  return listTableRowsForGame(env.DB, game.id);
}
