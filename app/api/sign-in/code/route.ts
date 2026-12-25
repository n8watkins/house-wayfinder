import { clientNetwork } from '@/lib/server/client-network'
import { afterResponse } from '@/lib/server/env'
import { HttpError, jsonResponse } from '@/lib/server/http'
import { readCodeRequest } from '@/lib/server/input'
import { open } from '@/lib/server/route'
import { sendCode, waitForCode } from '@/lib/server/sign-in'
import { errorName, log } from '@/lib/log'

/** Asks for a sign-in code. The answer is the same whether or not the address may sign in. */
export const POST = open('/api/sign-in/code', async ({ env, request }) => {
  const network = clientNetwork(request)
  if (!(await env.SIGN_IN_LIMITER.limit({ key: network })).success) throw new HttpError('rate_limited')
  const { email } = await readCodeRequest(request)
  const wait = await waitForCode(env, email, network)
  if (wait) {
    throw new HttpError('rate_limited', { message: `Too many codes were asked for. Use the newest one in your email, or try again in ${wait}.` })
  }
  afterResponse(sendCode(env, email).catch((error) => log.error('sign_in.code_failed', { code: errorName(error) })))
  return jsonResponse({ ok: true })
})
