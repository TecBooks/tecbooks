import {
  createSession,
  deleteSession,
  deleteUserSessions,
  findActiveSession,
} from '../models/sessions.model.js';
import { SESSION_TTL_SECONDS } from '../utils/constants/auth.js';


function createSessionToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function hashSessionToken(token) {
  const tokenBytes = new TextEncoder().encode(token);
  const digest = await crypto.subtle.digest('SHA-256', tokenBytes);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');
}

export async function buildAuthSession(env, user) {
  const token = createSessionToken();
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const tokenHash = await hashSessionToken(token);

  await createSession(env.DB, {
    tokenHash,
    userId: user.id,
    expiresAt,
  });

  return { token };
}

export async function resolveAuthSession(env, token) {
  const tokenHash = await hashSessionToken(token);
  return findActiveSession(env.DB, tokenHash, Math.floor(Date.now() / 1000));
}

export async function revokeAuthSession(env, token) {
  if (!token) return;
  const tokenHash = await hashSessionToken(token);
  await deleteSession(env.DB, tokenHash);
}

export async function revokeUserSessions(env, userId) {
  await deleteUserSessions(env.DB, userId);
}
