import { getCookie } from 'hono/cookie';
import { toSafeUser } from '../mappers/user.mapper.js';
import { resolveAuthSession } from '../services/session.service.js';
import { SESSION_INVALID } from '../../../src/utils/constants/auth.js';


function sessionInvalid() {
  const error = new Error(SESSION_INVALID);
  error.status = 401;
  return error;
}

export async function sessionMiddleware(context, next) {
  const token = getCookie(context, 'session');
  if (!token) {
    throw sessionInvalid();
  }

  const session = await resolveAuthSession(context.env, token);
  if (!session) throw sessionInvalid();

  context.set('userId', session.id);
  context.set('authUser', toSafeUser(session));
  await next();
}
