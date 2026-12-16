// Worker auth and session settings.

/** Login session (D1 session row and its cookie) and game session token lifetime. */
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
export const SESSION_COOKIE_MAX_AGE_SECONDS = SESSION_TTL_SECONDS;
/** Header that carries the game session token on room HTTP calls. */
export const GAME_SESSION_HEADER = "X-Game-Session";

export const PASSWORD_SALT_ROUNDS = 10;
export const RESET_TOKEN_TTL_SECONDS = 60 * 15; // 15 min
export const RESET_TOKEN_PURPOSE = "password_reset";

/** Account statuses that can't sign in. */
export const BLOCKED_STATUSES = Object.freeze(["banned", "deactivated", "locked"]);
export const DEFAULT_SIGNUP_ROLE = "student";
/** School every user without one belongs to (sign-up default, project owner fallback). */
export const DEFAULT_SCHOOL_SLUG = "general";
