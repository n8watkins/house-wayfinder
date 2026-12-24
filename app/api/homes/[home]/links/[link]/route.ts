import { jsonResponse } from '@/lib/server/http'
import { revokeLink } from '@/lib/server/links'
import { authed, ownerOf, requireId } from '@/lib/server/route'

type Params = { home: string; link: string }

/** Turns a share link off, for good. */
export const DELETE = authed<Params>('/api/homes/[home]/links/[link]', async ({ env, session }, { home, link }) => {
  await revokeLink(env, ownerOf(session, home), requireId(link))
  return jsonResponse({ ok: true })
})
