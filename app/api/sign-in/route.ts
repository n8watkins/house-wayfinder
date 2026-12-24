import { clientIp } from '@/lib/server/client-ip'
import { HttpError, jsonResponse } from '@/lib/server/http'
import { readSignIn } from '@/lib/server/input'
import { open } from '@/lib/server/route'
import { signIn } from '@/lib/server/sign-in'

/** Signs in with an address and the code that was emailed to it. */
export const POST = open('/api/sign-in', async ({ env, request }) => {
  if (!(await env.SIGN_IN_LIMITER.limit({ key: clientIp(request) })).success) throw new HttpError('rate_limited')
  const { email, code } = await readSignIn(request)
  const cookies = await signIn(env, email, code, request.headers)
  if (!cookies) throw new HttpError('sign_in_failed')
  return jsonResponse({ ok: true }, { headers: cookies.map((cookie) => ['Set-Cookie', cookie] as [string, string]) })
})
