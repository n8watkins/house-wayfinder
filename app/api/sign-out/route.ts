import { jsonResponse } from '@/lib/server/http'
import { open } from '@/lib/server/route'
import { signOut } from '@/lib/server/sign-in'

export const POST = open('/api/sign-out', async ({ env, request }) => {
  const cookies = await signOut(env, request.headers)
  return jsonResponse({ ok: true }, { headers: cookies.map((cookie) => ['Set-Cookie', cookie] as [string, string]) })
})
