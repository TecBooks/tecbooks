import { createContext, useContext } from "react";

/**
 * Set only around a PLAYER's dashboard in a game room: `{ code, token }`.
 * Players don't own the room's project, so the owner routes
 * (/api/feasibility/:gameId) 404 for them. With this set, the project's model
 * and rows are read through the room (`/api/games/rooms/:code/...`, token in
 * `X-Game-Session`) and row edits stay in the session (no writes to the
 * teacher's project). `null` = normal owner access (calculator, teacher).
 */
const GameRoomAccessContext = createContext(null);

export const GameRoomAccessProvider = GameRoomAccessContext.Provider;

export function useGameRoomAccess() {
  return useContext(GameRoomAccessContext);
}
