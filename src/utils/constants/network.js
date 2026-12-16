// Frontend-only network settings (read Vite env vars: never import this from
// the worker or from worker-bundled model files).

/** Legacy MxRep API. */
export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL
/** Cloudflare Worker API (also the game WebSocket host). */
export const WORKER_API_URL = import.meta.env.VITE_WORKER_API_URL || 'http://localhost:8787'
/** Mexico financial data (templates) is fetched at most once per this time. */
export const MEXICO_DATA_CACHE_MS = 24 * 60 * 60 * 1000
/** Old localStorage key of the signed-in user (removed on load). */
export const LEGACY_USER_STORAGE_KEY = 'tecbooks_user'
