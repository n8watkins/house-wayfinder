import { jsonResponse } from '@/lib/server/http'
import { readLink } from '@/lib/server/input'
import { createLink } from '@/lib/server/links'
import { authed, ownerOf } from '@/lib/server/route'

export const POST = authed<{ home: string }>('/api/homes/[home]/links', async ({ env, session, request }, { home }) =>
  jsonResponse(await createLink(env, ownerOf(session, home), await readLink(request)))
)
