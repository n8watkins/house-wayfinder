import { offlineUntil } from '../lib/limits'
import { cacheName } from '../lib/security/token'
import { renderSharePage, type SharePage } from '../lib/share/render'
import { buildShareView } from '../lib/share/view'
import { JUNIPER_HOUSE } from './juniper-house'

/** The demo has a share page of its own, at /s/demo. */
export const DEMO_TOKEN = 'demo'

/**
 * The example home, drawn by the same code as a real share link, saved by the
 * same service worker, but with nothing behind it: no database, no photo
 * storage, and no link to end. It shows the alarm as well, so that every kind
 * of place can be seen.
 */
export async function renderDemo(): Promise<SharePage> {
  const now = Date.now()
  return renderSharePage(buildShareView(JUNIPER_HOUSE, { includeAlarm: true }), {
    mode: 'demo',
    photos: `/s/${DEMO_TOKEN}/p/`,
    cache: await cacheName(DEMO_TOKEN),
    offlineUntil: offlineUntil({ expiresAt: Infinity, includeAlarm: true }, now),
  })
}
