import { getHome, updateHome } from '@/lib/server/homes'
import { jsonResponse } from '@/lib/server/http'
import { readHomeChanges } from '@/lib/server/input'
import { deleteHome } from '@/lib/server/photos'
import { authed, ownerOf } from '@/lib/server/route'

type Params = { home: string }
const NAME = '/api/homes/[home]'

export const GET = authed<Params>(NAME, async ({ env, session }, { home }) =>
  jsonResponse(await getHome(env.DB, ownerOf(session, home)))
)

export const PATCH = authed<Params>(NAME, async ({ env, session, request }, { home }) => {
  await updateHome(env.DB, ownerOf(session, home), await readHomeChanges(request))
  return jsonResponse({ ok: true })
})

export const DELETE = authed<Params>(NAME, async ({ env, session }, { home }) => {
  await deleteHome(env, ownerOf(session, home))
  return jsonResponse({ ok: true })
})
