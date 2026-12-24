import { jsonResponse } from '@/lib/server/http'
import { readPhotoDetails } from '@/lib/server/input'
import { deletePhoto, savePhoto } from '@/lib/server/photos'
import { authed, ownerOf, requireId } from '@/lib/server/route'

type Params = { home: string; photo: string }
const NAME = '/api/homes/[home]/photos/[photo]'

/** Stores a photo under an id made by the browser, so a retry on a bad signal never makes a second copy. */
export const PUT = authed<Params>(NAME, async ({ env, session, request }, { home, photo }) =>
  jsonResponse(await savePhoto(env, ownerOf(session, home), requireId(photo), readPhotoDetails(request), request))
)

export const DELETE = authed<Params>(NAME, async ({ env, session }, { home, photo }) => {
  await deletePhoto(env, ownerOf(session, home), requireId(photo))
  return jsonResponse({ ok: true })
})
