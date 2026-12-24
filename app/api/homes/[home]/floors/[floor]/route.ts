import { deleteFloor, saveFloor } from '@/lib/server/homes'
import { jsonResponse } from '@/lib/server/http'
import { readFloor } from '@/lib/server/input'
import { authed, ownerOf, requireId } from '@/lib/server/route'

type Params = { home: string; floor: string }
const NAME = '/api/homes/[home]/floors/[floor]'

export const PUT = authed<Params>(NAME, async ({ env, session, request }, { home, floor }) => {
  await saveFloor(env.DB, ownerOf(session, home), requireId(floor), await readFloor(request))
  return jsonResponse({ ok: true })
})

/** Removes a floor plan and the pins on it. */
export const DELETE = authed<Params>(NAME, async ({ env, session }, { home, floor }) => {
  await deleteFloor(env.DB, ownerOf(session, home), requireId(floor))
  return jsonResponse({ ok: true })
})
