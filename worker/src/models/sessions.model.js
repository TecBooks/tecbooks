export async function createSession(database, { tokenHash, userId, expiresAt }) {
  try {
    await database
      .prepare('DELETE FROM sessions WHERE expires_at <= ?')
      .bind(Math.floor(Date.now() / 1000))
      .run();
    await database
      .prepare(
        'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)'
      )
      .bind(tokenHash, userId, expiresAt)
      .run();
  } catch (error) {
    console.error('[sessions.model] createSession failed:', error);
    throw error;
  }
}

export async function findActiveSession(database, tokenHash, nowSeconds) {
  try {
    return await database
      .prepare(
        `SELECT u.id, u.school_id, u.email, u.first_name, u.last_name, u.role_id
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?
           AND s.expires_at > ?
           AND u.status NOT IN ('banned', 'deactivated', 'locked')`
      )
      .bind(tokenHash, nowSeconds)
      .first();
  } catch (error) {
    console.error('[sessions.model] findActiveSession failed:', error);
    throw error;
  }
}

export async function deleteSession(database, tokenHash) {
  try {
    await database
      .prepare('DELETE FROM sessions WHERE token_hash = ?')
      .bind(tokenHash)
      .run();
  } catch (error) {
    console.error('[sessions.model] deleteSession failed:', error);
    throw error;
  }
}

export async function deleteUserSessions(database, userId) {
  try {
    await database
      .prepare('DELETE FROM sessions WHERE user_id = ?')
      .bind(userId)
      .run();
  } catch (error) {
    console.error('[sessions.model] deleteUserSessions failed:', error);
    throw error;
  }
}
