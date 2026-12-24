import { DEMO_TOKEN, renderDemo } from '@/demo/page'
import { errorName, log } from '@/lib/log'
import { cacheName } from '@/lib/security/token'
import { getEnv } from '@/lib/server/env'
import { openShare } from '@/lib/server/links'
import { renderEndedPage, renderSharePage, type SharePage } from '@/lib/share/render'
import { buildShareView } from '@/lib/share/view'

const send = (page: SharePage, status = 200) => new Response(page.body, { status, headers: page.headers })

/**
 * The page behind a share link. Reading it changes nothing: message apps and
 * mail filters open links on their own.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  try {
    const { token } = await params
    if (token === DEMO_TOKEN) return send(await renderDemo())
    const share = await openShare(getEnv(), token)
    if (typeof share === 'string') return send(await renderEndedPage(), share === 'ended' ? 410 : 404)
    const page = await renderSharePage(buildShareView(share.property, share), {
      mode: 'link',
      photos: `/s/${token}/p/`,
      cache: await cacheName(token),
      offlineUntil: share.offlineUntil,
    })
    return send(page)
  } catch (error) {
    log.error('share.unhandled', { route: '/s/[token]', code: errorName(error) })
    // No mark of ours on this one: a phone with a saved copy keeps it and shows it.
    return new Response('Something went wrong on our side. Try again in a minute.', { status: 500 })
  }
}
