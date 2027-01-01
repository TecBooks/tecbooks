import { getRoomFeasibilityModelResponse, getRoomTableRows } from '../services/game-room-model.service.js';

export async function getRoomFeasibilityModelUseCase(env, payload) {
  return getRoomFeasibilityModelResponse(env, payload);
}

export async function getRoomTableRowsUseCase(env, payload) {
  return getRoomTableRows(env, payload);
}
