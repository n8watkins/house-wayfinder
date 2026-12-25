import { jsonResponse } from '@/lib/server/http'
import { open } from '@/lib/server/route'
import { signOut } from '@/lib/server/sign-in'

export const POST = open('/api/sign-out', async ({ env, request }) => {
  const headers = (await signOut(env, request.headers)).map((cookie): [string, string] => ['Set-Cookie', cookie])
  // The photos this browser looked at go too. Maps saved from a share link stay: they are kept elsewhere.
  return jsonResponse({ ok: true }, { headers: [...headers, ['Clear-Site-Data', '"cache"']] })
})
