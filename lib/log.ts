/**
 * The only way the app writes logs (eslint.config.mjs bans console.*
 * elsewhere). An entry is an event name, the route and an error's name. The
 * field list is closed, so a share link, an address, a note or an email can't
 * be logged by accident. A route is logged as its pattern ("/s/[token]"),
 * never as the address that was asked for.
 */
export interface LogFields {
  route?: string
  code?: string
}

export function redact({ route, code }: LogFields): LogFields {
  const short = (value?: string) => (value !== undefined && value.length <= 48 ? value : undefined)
  return { route: short(route), code: short(code) }
}

export const log = {
  error(event: string, fields: LogFields = {}): void {
    // eslint-disable-next-line no-console -- this module is the one sanctioned writer
    console.error(JSON.stringify({ level: 'error', event, ...redact(fields) }))
  },
}

/** What may be said about an unexpected error: its class name, never its message. */
export function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'unknown'
}
