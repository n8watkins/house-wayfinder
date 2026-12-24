import { deletePlace, savePlace } from '@/lib/server/homes'
import { jsonResponse } from '@/lib/server/http'
import { readPlace } from '@/lib/server/input'
import { authed, ownerOf, requireId } from '@/lib/server/route'

type Params = { home: string; place: string }
const NAME = '/api/homes/[home]/places/[place]'

/** Creates or replaces a whole place: its words, its route and its pin, in one write. */
export const PUT = authed<Params>(NAME, async ({ env, session, request }, { home, place }) =>
  jsonResponse(await savePlace(env.DB, ownerOf(session, home), requireId(place), await readPlace(request)))
)

export const DELETE = authed<Params>(NAME, async ({ env, session }, { home, place }) => {
  await deletePlace(env.DB, ownerOf(session, home), requireId(place))
  return jsonResponse({ ok: true })
})
