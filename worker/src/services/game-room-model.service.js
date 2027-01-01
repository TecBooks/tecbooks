import { getGameById } from '../models/feasibility-read.model.js';
import { verifyGameSessionToken } from '../utils/game-session-token.js';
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

/**
 * The room project's CBM, served by the room's Durable Object from its cache
 * (built from D1 once per room, see game/ProjectSource.js), so N players
 * opening the dashboard cost one model build, not N. Returns the DO Response
 * (JSON text, passed through without parsing it again).
 */
export async function getRoomFeasibilityModelResponse(env, { code, token }) {
  const room = await findActiveGameRoom(env.DB, code);
  if (!room) throw httpError('room_not_found', 404);
  const identity = token ? await verifyGameSessionToken(env.JWT_SECRET, token, room) : null;
  if (!identity) throw httpError('invalid_game_session', 401);
  if (!room.project_game_id) throw httpError('game_not_found', 404);

  const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName(`games-${room.game_id}`));
  const response = await stub.fetch('https://game-room/model', {
    headers: { 'X-Project-Game-Id': String(room.project_game_id) },
  });
  if (!response.ok) throw httpError('game_not_found', 404);
  return response;
}

export async function getRoomTableRows(env, { code, token }) {
  const game = await requireRoomProjectGame(env, code, token);
  return listTableRowsForGame(env.DB, game.id);
}
