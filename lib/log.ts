/**
 * The only way the app writes logs (eslint.config.mjs bans console.*
 * elsewhere). An entry is an event name plus codes, counts and durations. The
 * field list is closed, so a share link, an address, a note or an email can't
 * be logged by accident. A route is logged as its pattern ("/s/[token]"),
 * never as the address that was asked for.
 */
export interface LogFields {
  route?: string
  status?: number
  code?: string
  ms?: number
  count?: number
}

const ALLOWED = new Set<keyof LogFields>(['route', 'status', 'code', 'ms', 'count'])

export function redact(fields: LogFields): LogFields {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(fields)) {
    if (!ALLOWED.has(key as keyof LogFields)) continue
    if (typeof value === 'string' && value.length > 48) continue
    out[key] = value
  }
  return out as LogFields
}

function write(level: 'info' | 'warn' | 'error', event: string, fields: LogFields = {}): void {
  // eslint-disable-next-line no-console -- this module is the one sanctioned writer
  console[level](JSON.stringify({ level, event, ...redact(fields) }))
}

export const log = {
  info: (event: string, fields?: LogFields) => write('info', event, fields),
  warn: (event: string, fields?: LogFields) => write('warn', event, fields),
  error: (event: string, fields?: LogFields) => write('error', event, fields),
}

/** What may be said about an unexpected error: its class name, never its message. */
export function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'unknown'
}
