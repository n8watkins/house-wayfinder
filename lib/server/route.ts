import 'server-only'
import { errorName, log } from '../log'
import { getEnv } from './env'
import type { Owner } from './homes'
import { HttpError, errorResponse, isSameOrigin } from './http'
import { isId } from './input'
import { getVerifiedSession, type VerifiedSession } from './session'

export interface RouteContext {
  env: CloudflareEnv
  request: Request
}

export interface AuthedContext extends RouteContext {
  session: VerifiedSession
}

type RouteHandler<P> = (request: Request, routeContext: { params: Promise<P> }) => Promise<Response>

/** What every API route shares: writes come from our own pages, and errors come out in one shape. */
export function open<P = unknown>(name: string, handler: (context: RouteContext, params: P) => Promise<Response>): RouteHandler<P> {
  return async (request, routeContext) => {
    try {
      const env = getEnv()
      if (request.method !== 'GET' && !isSameOrigin(request, env.PUBLIC_URL)) return errorResponse('forbidden')
      return await handler({ env, request }, await routeContext.params)
    } catch (error) {
      if (error instanceof HttpError) return errorResponse(error.code, error.details)
      log.error('api.unhandled', { route: name, code: errorName(error) })
      return errorResponse('internal')
    }
  }
}

/**
 * Wraps every route that acts for a manager: no session, no access; then the
 * limit on writes. What each manager may reach is decided in the data layer,
 * where every query names the manager (lib/server/homes.ts).
 * tests/unit/server.test.ts fails if an API route uses neither wrapper.
 */
export function authed<P = unknown>(name: string, handler: (context: AuthedContext, params: P) => Promise<Response>): RouteHandler<P> {
  return open<P>(name, async ({ env, request }, params) => {
    const session = await getVerifiedSession(env, request.headers)
    if (!session) throw new HttpError('unauthorized')
    if (request.method !== 'GET' && !(await env.MANAGER_LIMITER.limit({ key: session.userId })).success) {
      throw new HttpError('rate_limited', { headers: { 'Retry-After': '30' } })
    }
    return handler({ env, request, session }, params)
  })
}

/** The home in the address, as this manager. Anything that isn't one of ours is "not found". */
export function ownerOf(session: VerifiedSession, homeId: string): Owner {
  return { managerId: session.userId, homeId: requireId(homeId) }
}

export function requireId(value: string): string {
  if (!isId(value)) throw new HttpError('not_found')
  return value
}
