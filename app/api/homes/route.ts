import { createHome } from '@/lib/server/homes'
import { jsonResponse } from '@/lib/server/http'
import { readNewHome } from '@/lib/server/input'
import { authed } from '@/lib/server/route'

/** Adds a home, with the places it should have. */
export const POST = authed('/api/homes', async ({ env, session, request }) =>
  jsonResponse({ id: await createHome(env.DB, session.userId, await readNewHome(request)) })
)
