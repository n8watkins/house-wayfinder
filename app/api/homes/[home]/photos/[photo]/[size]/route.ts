import { HttpError } from '@/lib/server/http'
import { findPhoto, photoSize, sendPhoto } from '@/lib/server/photos'
import { authed, ownerOf, requireId } from '@/lib/server/route'

type Params = { home: string; photo: string; size: string }

/** A photo, for the manager who owns it. An id never changes its picture, so the browser may keep it. */
export const GET = authed<Params>('/api/homes/[home]/photos/[photo]/[size]', async ({ env, session }, { home, photo, size }) => {
  const owner = ownerOf(session, home)
  const version = photoSize(size)
  if (!version || !(await findPhoto(env, owner, requireId(photo)))) throw new HttpError('not_found')
  return sendPhoto(env, owner.homeId, photo, version, { 'Cache-Control': 'private, max-age=31536000, immutable' })
})
