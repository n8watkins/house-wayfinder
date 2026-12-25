import 'server-only'
import { SIGN_IN_LIMITS } from '../limits'
import { keyedHash } from '../security/token'
import { createAuth, isManager } from './auth'

const HOUR = 60 * 60 * 1000

/**
 * Counts one more use of `key` and says whether it is still within `limit`.
 * One statement, so two requests at once can't both be the last allowed one.
 */
async function count(env: CloudflareEnv, key: string, limit: number, period: number): Promise<boolean> {
  const now = Date.now()
  const row = await env.DB.prepare(
    `INSERT INTO sign_in_counters (key, count, resets_at) VALUES (?1, 1, ?2)
     ON CONFLICT (key) DO UPDATE SET
       count = CASE WHEN resets_at <= ?3 THEN 1 ELSE count + 1 END,
       resets_at = CASE WHEN resets_at <= ?3 THEN ?2 ELSE resets_at END
     RETURNING count`
  )
    .bind(await keyedHash(env.BETTER_AUTH_SECRET, `sign-in-counter:${key}`), now + period, now)
    .first<{ count: number }>()
  return (row?.count ?? Infinity) <= limit
}

/**
 * How long to wait before another code may go out, or null if it may go now.
 * A network that has used up its share stops counting against the address.
 */
export async function waitForCode(env: CloudflareEnv, email: string, network: string): Promise<'an hour' | 'a day' | null> {
  if (!(await count(env, `codes ${network}`, SIGN_IN_LIMITS.codesPerNetworkPerDay, 24 * HOUR))) return 'a day'
  const allowed =
    (await count(env, `codes ${network} ${email}`, SIGN_IN_LIMITS.codesPerHour, HOUR)) &&
    (await count(env, `codes ${email}`, SIGN_IN_LIMITS.codesPerAddressPerHour, HOUR))
  return allowed ? null : 'an hour'
}

/** Three wrong guesses end a code, so a stranger may not keep guessing at somebody else's address. */
export function mayGuess(env: CloudflareEnv, email: string, network: string): Promise<boolean> {
  return count(env, `guesses ${network} ${email}`, SIGN_IN_LIMITS.guessesPerHour, HOUR)
}

/** Makes a code, and sends it if the address may sign in (lib/server/auth.ts). Called after the answer has gone out. */
export async function sendCode(env: CloudflareEnv, email: string): Promise<void> {
  await env.DB.prepare('DELETE FROM sign_in_counters WHERE resets_at <= ?').bind(Date.now()).run()
  await createAuth(env).api.sendVerificationOTP({ body: { email, type: 'sign-in' } })
}

/** Checks a code and starts a session: the cookies to set, or null if the code was no good. */
export async function signIn(env: CloudflareEnv, email: string, code: string, headers: Headers): Promise<string[] | null> {
  try {
    const response = await createAuth(env).api.signInEmailOTP({ body: { email, otp: code }, headers, asResponse: true })
    return response.ok ? response.headers.getSetCookie() : null
  } catch (error) {
    // Better Auth throws its "wrong code", "expired" and "too many attempts" answers. An
    // address that isn't on the list has no account to sign in to, even with the right code.
    if ((error instanceof Error && error.name === 'APIError') || !isManager(env, email)) return null
    throw error
  }
}

/** Ends this session, here and in D1: the cookies to clear. */
export async function signOut(env: CloudflareEnv, headers: Headers): Promise<string[]> {
  const response = await createAuth(env).api.signOut({ headers, asResponse: true })
  return response.headers.getSetCookie()
}
