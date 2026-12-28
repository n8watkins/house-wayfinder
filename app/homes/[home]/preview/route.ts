import { redirect } from 'next/navigation'
import { cacheName } from '@/lib/security/token'
import { getEnv } from '@/lib/server/env'
import { getHome } from '@/lib/server/homes'
import { HttpError } from '@/lib/server/http'
import { isId } from '@/lib/server/input'
import { getVerifiedSession } from '@/lib/server/session'
import { isMapped } from '@/lib/model'
import { renderSharePage } from '@/lib/share/render'
import { buildShareView } from '@/lib/share/view'

/** The page a share link would open, for the manager only. `?alarm=1` shows it with the alarm. */
export async function GET(request: Request, { params }: { params: Promise<{ home: string }> }): Promise<Response> {
  const env = getEnv()
  const session = await getVerifiedSession(env, request.headers)
  const { home } = await params
  if (!isId(home)) return new Response('Not found', { status: 404 })
  if (!session) redirect(`/sign-in?next=/homes/${home}`)
  try {
    const property = await getHome(env.DB, { managerId: session.userId, homeId: home })
    const includeAlarm = new URL(request.url).searchParams.get('alarm') === '1'
    const hasAlarm = property.places.some((place) => place.kind === 'alarm' && isMapped(place, property))
    const page = await renderSharePage(buildShareView(property, { includeAlarm }), {
      mode: 'preview',
      photos: `/api/homes/${home}/photos/`,
      cache: await cacheName(`preview:${home}`),
      offlineUntil: 0,
      preview: { editor: `/homes/${home}`, alarm: hasAlarm ? (includeAlarm ? 'shown' : 'left out') : null },
    })
    return new Response(page.body, { headers: page.headers })
  } catch (error) {
    if (error instanceof HttpError) return new Response('Not found', { status: 404 })
    throw error
  }
}
