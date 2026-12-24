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
 * Whether another code may go out. Every address is counted, on the list or
 * not, so the answer says nothing about who has an account.
 */
export async function mayRequestCode(env: CloudflareEnv, email: string, ip: string): Promise<boolean> {
  const [address, network] = [
    await count(env, `address:${email}`, SIGN_IN_LIMITS.codesPerAddressPerHour, HOUR),
    await count(env, `network:${ip}`, SIGN_IN_LIMITS.codesPerNetworkPerDay, 24 * HOUR),
  ]
  return address && network
}

/** Sends a code if the address may sign in. Called after the answer has gone out, so its timing gives nothing away. */
export async function sendCode(env: CloudflareEnv, email: string): Promise<void> {
  await env.DB.prepare('DELETE FROM sign_in_counters WHERE resets_at <= ?').bind(Date.now()).run()
  if (!isManager(env, email)) return
  await createAuth(env).api.sendVerificationOTP({ body: { email, type: 'sign-in' } })
}

/** Checks a code and starts a session: the cookies to set, or null if the code was no good. */
export async function signIn(env: CloudflareEnv, email: string, code: string, headers: Headers): Promise<string[] | null> {
  if (!isManager(env, email)) return null
  try {
    const response = await createAuth(env).api.signInEmailOTP({ body: { email, otp: code }, headers, asResponse: true })
    return response.ok ? response.headers.getSetCookie() : null
  } catch (error) {
    // Better Auth throws its "wrong code", "expired" and "too many attempts" answers.
    if (error instanceof Error && error.name === 'APIError') return null
    throw error
  }
}

/** Ends this session, here and in D1: the cookies to clear. */
export async function signOut(env: CloudflareEnv, headers: Headers): Promise<string[]> {
  const response = await createAuth(env).api.signOut({ headers, asResponse: true })
  return response.headers.getSetCookie()
}
