import { clientNetwork } from '@/lib/server/client-network'
import { HttpError, jsonResponse } from '@/lib/server/http'
import { readSignIn } from '@/lib/server/input'
import { open } from '@/lib/server/route'
import { mayGuess, signIn } from '@/lib/server/sign-in'

/** Signs in with an address and the code that was emailed to it. */
export const POST = open('/api/sign-in', async ({ env, request }) => {
  const network = clientNetwork(request)
  if (!(await env.SIGN_IN_LIMITER.limit({ key: network })).success) throw new HttpError('rate_limited')
  const { email, code } = await readSignIn(request)
  if (!(await mayGuess(env, email, network))) throw new HttpError('rate_limited', { message: 'Too many tries. Try again in an hour.' })
  const cookies = await signIn(env, email, code, request.headers)
  if (!cookies) throw new HttpError('sign_in_failed')
  return jsonResponse({ ok: true }, { headers: cookies.map((cookie) => ['Set-Cookie', cookie] as [string, string]) })
})
