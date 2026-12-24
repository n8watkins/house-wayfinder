import 'server-only'
import { ERRORS, type ErrorCode } from '../errors'
import { BODY_LIMITS } from '../limits'

interface ErrorDetails {
  /** Which box the error is about, and what to say under it. */
  field?: string
  message?: string
  headers?: HeadersInit
}

/** A JSON error answer: { error: code, message, field? }. */
export function errorResponse(code: ErrorCode, { field, message, headers }: ErrorDetails = {}): Response {
  return Response.json(
    { error: code, message: message ?? ERRORS[code].message, field },
    { status: ERRORS[code].status, headers: { 'Cache-Control': 'no-store', ...headers } }
  )
}

export function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers)
  headers.set('Cache-Control', 'no-store')
  return Response.json(body, { ...init, headers })
}

export class HttpError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly details: ErrorDetails = {}
  ) {
    super(code)
  }
}

/**
 * Whether a write came from our own pages. Browsers send Origin with every
 * request that isn't a plain read, and a page can't change it.
 */
export function isSameOrigin(request: Request, publicUrl: string): boolean {
  const site = request.headers.get('sec-fetch-site')
  return request.headers.get('origin') === new URL(publicUrl).origin && (site === null || site === 'same-origin')
}

/** Reads a body of at most `maxBytes`, without trusting Content-Length. */
export async function readBytes(request: Request, maxBytes: number): Promise<Uint8Array<ArrayBuffer>> {
  if (!request.body) throw new HttpError('bad_request')
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > maxBytes) {
      await reader.cancel()
      throw new HttpError('too_large')
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes
}

/** Reads a small JSON body. */
export async function readJson(request: Request): Promise<unknown> {
  const type = request.headers.get('content-type') ?? ''
  if (!type.toLowerCase().startsWith('application/json')) throw new HttpError('bad_request')
  const bytes = await readBytes(request, BODY_LIMITS.json)
  try {
    return JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    throw new HttpError('bad_request')
  }
}
