import 'server-only'
import { createAuth, isManager } from './auth'

export interface VerifiedSession {
  /** From the session row in D1, looked up by the signed session cookie. */
  userId: string
  email: string
}

/**
 * The manager behind this request, or null. Identity only ever comes from
 * here: no route reads a user id from the body, the query or a header. Someone
 * taken off MANAGER_EMAILS is out at once, whatever their cookie says.
 */
export async function getVerifiedSession(env: CloudflareEnv, headers: Headers): Promise<VerifiedSession | null> {
  const session = await createAuth(env).api.getSession({ headers })
  if (!session || !isManager(env, session.user.email)) return null
  return { userId: session.user.id, email: session.user.email }
}
