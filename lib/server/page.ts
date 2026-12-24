import 'server-only'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { getEnv } from './env'
import { getVerifiedSession } from './session'

/** For a page that needs a manager: who it is, or off to sign in and back again. */
export async function requireManager(address: string) {
  const env = getEnv()
  const session = await getVerifiedSession(env, await headers())
  if (!session) redirect(`/sign-in?next=${encodeURIComponent(address)}`)
  return { env, session }
}
