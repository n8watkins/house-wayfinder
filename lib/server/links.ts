import 'server-only'
import { COUNT_LIMITS, linkExpiry, offlineUntil } from '../limits'
import type { Property, ShareLink } from '../model'
import { linkToken, sha256Hex, TOKEN_PATTERN } from '../security/token'
import { getHome, getSharedHome, type Owner } from './homes'
import { HttpError } from './http'
import type { LinkInput } from './input'

interface LinkRow {
  id: string
  token_hash: string
  label: string
  include_alarm: number
  created_at: number
  expires_at: number
  revoked_at: number | null
  last_opened_at: number | null
}

async function toLink(env: CloudflareEnv, row: LinkRow): Promise<ShareLink> {
  const token = await linkToken(env.LINK_SECRET, row.id)
  // If LINK_SECRET was changed, older links still open but can't be written out again.
  const known = (await sha256Hex(token)) === row.token_hash
  return {
    id: row.id,
    label: row.label,
    includeAlarm: row.include_alarm === 1,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    lastOpenedAt: row.last_opened_at,
    url: known ? new URL(`/s/${token}`, env.PUBLIC_URL).href : null,
  }
}

/** Working links first, so that every one of them can be seen and turned off however many have ended. */
export async function listLinks(env: CloudflareEnv, { homeId, managerId }: Owner): Promise<ShareLink[]> {
  const { results } = await env.DB.prepare(
    `SELECT links.id, token_hash, label, include_alarm, links.created_at, expires_at, revoked_at, last_opened_at
     FROM links JOIN properties ON properties.id = property_id
     WHERE property_id = ?1 AND manager_id = ?2
     ORDER BY (revoked_at IS NULL AND expires_at > ?3) DESC, links.created_at DESC LIMIT ?4`
  )
    .bind(homeId, managerId, Date.now(), COUNT_LIMITS.activeLinksPerProperty + 50)
    .all<LinkRow>()
  return Promise.all(results.map((row) => toLink(env, row)))
}

/** Makes a link under the id the browser gave it, so trying again after a lost answer doesn't make a second one. */
export async function createLink(env: CloudflareEnv, owner: Owner, { id, ...input }: LinkInput): Promise<ShareLink> {
  const now = Date.now()
  const row: LinkRow = {
    id,
    token_hash: await sha256Hex(await linkToken(env.LINK_SECRET, id)),
    label: input.label,
    include_alarm: input.includeAlarm ? 1 : 0,
    created_at: now,
    expires_at: linkExpiry(input.days, now),
    revoked_at: null,
    last_opened_at: null,
  }
  const { meta } = await env.DB.prepare(
    `INSERT INTO links (id, property_id, token_hash, label, include_alarm, created_at, expires_at)
     SELECT ?3, id, ?4, ?5, ?6, ?7, ?8 FROM properties
     WHERE id = ?1 AND manager_id = ?2
       AND (SELECT count(*) FROM links WHERE property_id = ?1 AND revoked_at IS NULL AND expires_at > ?7) < ?9
     ON CONFLICT (id) DO NOTHING`
  )
    .bind(
      owner.homeId, owner.managerId,
      row.id, row.token_hash, row.label, row.include_alarm, row.created_at, row.expires_at,
      COUNT_LIMITS.activeLinksPerProperty
    )
    .run()
  if (meta.changes > 0) return toLink(env, row)
  await getHome(env.DB, owner) // "not found" if it isn't theirs
  const known = (await listLinks(env, owner)).find((link) => link.id === id)
  if (known) return known
  throw new HttpError('too_many')
}

/** Turns a link off. It can't be turned on again; making a new one is one tap. */
export async function revokeLink(env: CloudflareEnv, { homeId, managerId }: Owner, linkId: string): Promise<void> {
  const { meta } = await env.DB.prepare(
    `UPDATE links SET revoked_at = coalesce(revoked_at, ?4)
     WHERE id = ?3 AND property_id = (SELECT id FROM properties WHERE id = ?1 AND manager_id = ?2)`
  )
    .bind(homeId, managerId, linkId, Date.now())
    .run()
  if (meta.changes === 0) throw new HttpError('not_found')
}

export interface Share {
  property: Property
  includeAlarm: boolean
  offlineUntil: number
}

/**
 * What a link opens right now, or why it doesn't: "ended" for a link that ran
 * out or was turned off, "unknown" for one that never existed.
 */
export async function openShare(env: CloudflareEnv, token: string): Promise<Share | 'ended' | 'unknown'> {
  if (!TOKEN_PATTERN.test(token)) return 'unknown'
  const hash = await sha256Hex(token)
  const now = Date.now()
  const [property, link] = await Promise.all([
    getSharedHome(env.DB, hash, now),
    env.DB.prepare('SELECT include_alarm, expires_at, revoked_at FROM links WHERE token_hash = ?')
      .bind(hash)
      .first<Pick<LinkRow, 'include_alarm' | 'expires_at' | 'revoked_at'>>(),
  ])
  if (!link) return 'unknown'
  if (!property || link.revoked_at !== null || link.expires_at <= now) return 'ended'
  const includeAlarm = link.include_alarm === 1
  return { property, includeAlarm, offlineUntil: offlineUntil({ expiresAt: link.expires_at, includeAlarm }, now) }
}

/** Notes that a person used the link, at most every ten minutes. Not who, from where, or how often. */
export async function noteOpened(env: CloudflareEnv, token: string): Promise<void> {
  if (!TOKEN_PATTERN.test(token)) return
  const now = Date.now()
  await env.DB.prepare(
    `UPDATE links SET last_opened_at = ?2
     WHERE token_hash = ?1 AND revoked_at IS NULL AND expires_at > ?2 AND coalesce(last_opened_at, 0) < ?3`
  )
    .bind(await sha256Hex(token), now, now - 10 * 60 * 1000)
    .run()
}
