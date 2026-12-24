/**
 * Security headers for every response the Worker sends (worker/index.ts).
 *
 * Manager pages: scripts run only with this request's nonce ('strict-dynamic'
 * lets Next's scripts load their chunks). Next reads the nonce from the
 * request's Content-Security-Policy header, so the Worker sets the same policy
 * on the request it hands to Next and on the response. Styles allow
 * 'unsafe-inline' because React style attributes need it; nothing a person
 * types is ever rendered as HTML.
 *
 * Share pages set their own, stricter policy (lib/share/render.ts), which the
 * Worker leaves alone.
 */
export interface CspOptions {
  nonce: string
  /** `next dev` needs eval for React's debugging and a websocket for reloads. */
  dev?: boolean
  /** Only an https page may upgrade its requests (local previews are http). */
  https?: boolean
}

export function managerPolicy({ nonce, dev = false, https = false }: CspOptions): string {
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    // Next takes the nonce from the first directive that starts with "script-src".
    'script-src': ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(dev ? ["'unsafe-eval'"] : [])],
    'style-src': ["'self'", "'unsafe-inline'"],
    // blob: shows a photo while it is still waiting to upload.
    'img-src': ["'self'", 'data:', 'blob:'],
    'font-src': ["'self'"],
    'connect-src': ["'self'", ...(dev ? ['ws:'] : [])],
    'object-src': ["'none'"],
    'base-uri': ["'none'"],
    'form-action': ["'self'"],
    'frame-src': ["'none'"],
    'frame-ancestors': ["'none'"],
  }
  const policy = Object.entries(directives).map(([name, values]) => `${name} ${values.join(' ')}`)
  if (https) policy.push('upgrade-insecure-requests')
  return policy.join('; ')
}

/** What every response gets. The route may already have set a stricter one of its own. */
export function staticSecurityHeaders({ https = false }: { https?: boolean } = {}): [string, string][] {
  return [
    ...(https ? ([['Strict-Transport-Security', 'max-age=63072000; includeSubDomains']] as [string, string][]) : []),
    ['X-Content-Type-Options', 'nosniff'],
    ['X-Frame-Options', 'DENY'],
    ['Referrer-Policy', 'same-origin'],
    ['Cross-Origin-Opener-Policy', 'same-origin'],
    ['Cross-Origin-Resource-Policy', 'same-origin'],
    // The camera is opened by the phone's own picker, which needs no permission.
    [
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), hid=(), midi=(), display-capture=(), screen-wake-lock=(self), clipboard-write=(self)',
    ],
  ]
}

/** 16 random bytes, base64: unpredictable and new for every request. */
export function createNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return btoa(String.fromCharCode(...bytes))
}
