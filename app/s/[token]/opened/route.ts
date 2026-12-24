import { getEnv } from '@/lib/server/env'
import { noteOpened } from '@/lib/server/links'

/** Sent once by the share page after a real touch, so a manager can see that the link was used. */
export async function POST(_request: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  const { token } = await params
  await noteOpened(getEnv(), token)
  return new Response(null, { status: 204 })
}
