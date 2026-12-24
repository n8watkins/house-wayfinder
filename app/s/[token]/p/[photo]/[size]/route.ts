import { errorName, log } from '@/lib/log'
import { getEnv } from '@/lib/server/env'
import { openShare } from '@/lib/server/links'
import { photoSize, sendPhoto } from '@/lib/server/photos'
import { buildShareView, sharedPhotoIds } from '@/lib/share/view'

const missing = () => new Response(null, { status: 404 })

/**
 * A photo on a share page. Only the photos that page shows: not the rest of the
 * home's photos, and none of the alarm's if the link leaves the alarm out.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string; photo: string; size: string }> }
): Promise<Response> {
  try {
    const { token, photo, size } = await params
    const env = getEnv()
    const version = photoSize(size)
    const share = version && (await openShare(env, token))
    if (!version || !share || typeof share === 'string') return missing()
    if (!sharedPhotoIds(buildShareView(share.property, share)).has(photo)) return missing()
    return await sendPhoto(env, share.property.id, photo, version, { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' })
  } catch (error) {
    log.error('share.unhandled', { route: '/s/[token]/p/[photo]/[size]', code: errorName(error) })
    return missing()
  }
}
