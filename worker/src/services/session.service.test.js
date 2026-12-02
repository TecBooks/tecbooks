import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAuthSession,
  resolveAuthSession,
  revokeAuthSession,
  revokeUserSessions,
} from './session.service.js';

function createDatabase() {
  const statements = [];

  return {
    statements,
    prepare(sql) {
      return {
        bind(...values) {
          return {
            run: async () => {
              statements.push({ sql, values });
            },
            first: async () => {
              statements.push({ sql, values });
              return {
                id: 12,
                school_id: 3,
                email: 'user@example.com',
                first_name: 'Test',
                last_name: 'User',
                role_id: 2,
              };
            },
          };
        },
      };
    },
  };
}

async function hash(token) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(token)
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');
}

test('stores an opaque session token hash and resolves its user from D1', async () => {
  const DB = createDatabase();
  const session = await buildAuthSession({ DB }, { id: 12 });
  const [cleanup, insert] = DB.statements;

  assert.match(session.token, /^[a-f0-9]{64}$/);
  assert.equal(insert.sql, expectInsertSession());
  assert.equal(cleanup.sql, 'DELETE FROM sessions WHERE expires_at <= ?');
  assert.equal(insert.values[0], await hash(session.token));
  assert.notEqual(insert.values[0], session.token);
  assert.equal(insert.values[1], 12);
  assert.ok(insert.values[2] > Math.floor(Date.now() / 1000));

  const user = await resolveAuthSession({ DB }, session.token);
  const lookup = DB.statements[2];
  assert.match(lookup.sql, /s\.expires_at > \?/);
  assert.equal(lookup.values[0], await hash(session.token));
  assert.equal(user.id, 12);
});

test('revokes either the current session or every session for a user', async () => {
  const DB = createDatabase();
  const session = await buildAuthSession({ DB }, { id: 12 });

  await revokeAuthSession({ DB }, session.token);
  await revokeAuthSession({ DB }, null);
  await revokeUserSessions({ DB }, 12);

  assert.equal(DB.statements.length, 4);
  assert.equal(DB.statements[2].sql, 'DELETE FROM sessions WHERE token_hash = ?');
  assert.equal(DB.statements[2].values[0], await hash(session.token));
  assert.equal(DB.statements[3].sql, 'DELETE FROM sessions WHERE user_id = ?');
  assert.deepEqual(DB.statements[3].values, [12]);
});

function expectInsertSession() {
  return 'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)';
}
