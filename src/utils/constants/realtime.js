// Game room WebSocket protocol, shared by useGameSocket and the worker's
// GameRoom Durable Object. Worker-safe.

// Close codes (4000-4999 is the range RFC 6455 reserves for applications).
// A browser can't read the HTTP status of a failed WebSocket upgrade (it only
// sees close code 1006), so a plain 401/404 makes the client retry forever.
// The worker accepts the upgrade and closes it right away with one of these
// codes, which tells the client to stop reconnecting.
export const WS_CLOSE = Object.freeze({
  UNAUTHORIZED: 4401,
  ROOM_NOT_FOUND: 4404,
})

// Heartbeat: the client pings; the DO answers with its auto-response pair
// (no wake-up, no billing).
export const HEARTBEAT_PING = 'ping'
export const HEARTBEAT_PONG = 'pong'
export const HEARTBEAT_INTERVAL_MS = 30_000
export const HEARTBEAT_TIMEOUT_MS = 75_000

// Reconnect: exponential backoff with jitter, capped, and a hard limit of
// consecutive failures. Every attempt is a billable Worker request plus D1
// reads, so a dead tab must not retry forever.
export const RECONNECT_BASE_MS = 1_000
export const RECONNECT_MAX_MS = 30_000
export const MAX_FAILED_ATTEMPTS = 8
