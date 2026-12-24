import { clientIp } from '@/lib/server/client-ip'
import { afterResponse } from '@/lib/server/env'
import { HttpError, jsonResponse } from '@/lib/server/http'
import { readCodeRequest } from '@/lib/server/input'
import { open } from '@/lib/server/route'
import { mayRequestCode, sendCode } from '@/lib/server/sign-in'
import { errorName, log } from '@/lib/log'

/** Asks for a sign-in code. The answer is the same whether or not the address may sign in. */
export const POST = open('/api/sign-in/code', async ({ env, request }) => {
  const ip = clientIp(request)
  if (!(await env.SIGN_IN_LIMITER.limit({ key: ip })).success) throw new HttpError('rate_limited')
  const { email } = await readCodeRequest(request)
  if (!(await mayRequestCode(env, email, ip))) throw new HttpError('rate_limited')
  afterResponse(sendCode(env, email).catch((error) => log.error('sign_in.email_failed', { code: errorName(error) })))
  return jsonResponse({ ok: true })
})
