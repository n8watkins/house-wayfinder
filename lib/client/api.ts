import { ERRORS, isErrorCode, type ErrorCode } from '../errors'

/** The browser side of the API. */
export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode | 'network',
    message: string,
    /** Which box the server objected to, like "notes" or "steps.2". */
    readonly field?: string
  ) {
    super(message)
  }
}

/** Whether trying the same thing again later may work. */
export function isTemporary(error: unknown): boolean {
  return error instanceof ApiError && ['network', 'internal', 'rate_limited'].includes(error.code)
}

interface RequestOptions {
  body?: unknown
  /** A photo's bytes, instead of JSON. */
  bytes?: Blob
  timeout?: number
  /** Lets a small save finish after the page is closed. */
  keepalive?: boolean
}

export async function api<T>(method: string, path: string, { body, bytes, timeout = 20_000, keepalive }: RequestOptions = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      keepalive,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: bytes ?? (body === undefined ? undefined : JSON.stringify(body)),
      signal: AbortSignal.timeout(timeout),
    })
  } catch {
    throw new ApiError('network', 'No signal, so that did not go through. Try again when you have signal.')
  }
  const answer = (await response.json().catch(() => null)) as { error?: unknown; message?: string; field?: string } | null
  if (response.ok && answer !== null) return answer as T
  // A Wi-Fi sign-in page can answer 200 with something that isn't ours.
  const code = isErrorCode(answer?.error) ? answer.error : response.ok ? 'network' : 'internal'
  throw new ApiError(code, answer?.message ?? (code === 'network' ? 'This Wi-Fi wants you to sign in first.' : ERRORS[code].message), answer?.field)
}
