import { addExampleHome } from '@/lib/server/example'
import { jsonResponse } from '@/lib/server/http'
import { authed } from '@/lib/server/route'

/** Adds the made-up example home, finished and ready to share. */
export const POST = authed('/api/homes/example', async ({ env, session }) =>
  jsonResponse({ id: await addExampleHome(env, session.userId) })
)
