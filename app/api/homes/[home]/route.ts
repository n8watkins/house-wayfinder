import { getHome, updateHome } from '@/lib/server/homes'
import { jsonResponse } from '@/lib/server/http'
import { readHomeChanges } from '@/lib/server/input'
import { listLinks } from '@/lib/server/links'
import { deleteHome } from '@/lib/server/photos'
import { authed, ownerOf } from '@/lib/server/route'

type Params = { home: string }
const NAME = '/api/homes/[home]'

/** The whole home and its links, for an editor that has been open for a while. */
export const GET = authed<Params>(NAME, async ({ env, session }, { home }) => {
  const owner = ownerOf(session, home)
  const [property, links] = await Promise.all([getHome(env.DB, owner), listLinks(env, owner)])
  return jsonResponse({ ...property, links })
})

export const PATCH = authed<Params>(NAME, async ({ env, session, request }, { home }) => {
  await updateHome(env.DB, ownerOf(session, home), await readHomeChanges(request))
  return jsonResponse({ ok: true })
})

export const DELETE = authed<Params>(NAME, async ({ env, session }, { home }) => {
  await deleteHome(env, ownerOf(session, home))
  return jsonResponse({ ok: true })
})
