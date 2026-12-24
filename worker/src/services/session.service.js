import { sign } from 'hono/jwt';

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

async function createSessionToken(env, user) {
  try {
    return await sign(
      {
        sub: String(user.id),
        role_id: user.role_id,
        school_id: user.school_id,
        exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
      },
      env.JWT_SECRET,
      'HS256'
    );
  } catch (error) {
    console.error('[session.service] createSessionToken failed:', error);
    throw error;
  }
}

export async function buildAuthSession(env, user) {
  try {
    const token = await createSessionToken(env, user);
    return { token };
  } catch (error) {
    if (!error.status) {
      console.error('[session.service] buildAuthSession failed:', error);
    }
    throw error;
  }
}
