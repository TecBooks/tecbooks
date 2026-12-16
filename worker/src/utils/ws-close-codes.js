// Accepts a WebSocket upgrade and closes it right away with a WS_CLOSE code
// (src/utils/constants/realtime.js) so the client stops reconnecting.

export function rejectWebSocket(code, reason) {
  // eslint-disable-next-line no-undef
  const [client, server] = Object.values(new WebSocketPair());
  server.accept();
  server.close(code, reason);
  return new Response(null, { status: 101, webSocket: client });
}
