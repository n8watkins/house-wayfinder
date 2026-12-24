/**
 * Share link tokens: 128 bits, written as 32 lowercase hex digits.
 *
 * The token is worked out from the link's id and LINK_SECRET, so a manager can
 * copy a link again without the token ever being stored. D1 keeps only its
 * SHA-256: opening someone's map needs the link itself, or both the database
 * and the secret.
 *
 * Hex, because messaging apps never cut it short (base64url can end in "-" or
 * "_"), and because Cloudflare's log redaction always recognises 32 hex digits.
 */
const encoder = new TextEncoder()

export const TOKEN_PATTERN = /^[0-9a-f]{32}$/

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** A keyed hash: the same input always gives the same answer, but only to someone with the secret. */
export async function keyedHash(secret: string, message: string): Promise<string> {
  if (secret.length < 32) throw new Error('Secrets must be at least 32 characters')
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return hex(new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(message))))
}

export async function linkToken(secret: string, linkId: string): Promise<string> {
  return (await keyedHash(secret, `share-link:v1:${linkId}`)).slice(0, 32)
}

export async function sha256Hex(value: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))))
}

/** The name of a link's cache on a phone: the service worker works out the same one (public/s/sw.js). */
export async function cacheName(token: string): Promise<string> {
  return `hw-share-${(await sha256Hex(token)).slice(0, 16)}`
}
