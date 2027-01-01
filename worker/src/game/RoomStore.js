import { STORAGE_KEYS } from "../utils/constants/game-room.js";

/**
 * The GameRoom Durable Object's storage (repository of a GameSession). Same
 * keys as always (STORAGE_KEYS), so rooms opened before the refactor keep
 * working. `transaction(fn)` gives fn a store over the transaction, so the
 * session's components read and write the same way inside and outside one.
 */
export class RoomStore {
  #storage;

  constructor(storage) {
    this.#storage = storage;
  }

  get raw() {
    return this.#storage;
  }

  get(key) {
    return this.#storage.get(key);
  }

  put(key, value) {
    return this.#storage.put(key, value);
  }

  transaction(fn) {
    return this.#storage.transaction((transaction) => fn(new RoomStore(transaction)));
  }

  setAlarm(at) {
    return this.#storage.setAlarm(at);
  }

  deleteAlarm() {
    return this.#storage.deleteAlarm();
  }

  // --- named reads (one per key) ---

  gameId() {
    return this.get(STORAGE_KEYS.gameId);
  }

  projectGameId() {
    return this.get(STORAGE_KEYS.projectGameId);
  }

  gameState() {
    return this.get(STORAGE_KEYS.gameState);
  }

  teamState() {
    return this.get(STORAGE_KEYS.teamState);
  }

  productionState() {
    return this.get(STORAGE_KEYS.productionState);
  }

  roundResults() {
    return this.get(STORAGE_KEYS.roundResults);
  }
}
