import 'server-only'
import type { Kind } from '../kinds'
import { COUNT_LIMITS } from '../limits'
import type { HomeDetail, Place, Property, Step } from '../model'
import { isSameContent } from '../versions'
import { HttpError } from './http'
import type { FloorInput, HomeChange, NewHome, PlaceInput } from './input'

/**
 * Everything a manager can read or change about their homes. Every query names
 * the manager (OWN), so one manager can never reach another's home: it simply
 * isn't there, and they get the same "not found" as for a made-up address.
 */
export interface Owner {
  managerId: string
  homeId: string
}

/** The only two ways to a home: as its manager, or through a link that works right now. */
const OWN = '(SELECT id FROM properties WHERE id = ?1 AND manager_id = ?2)'
const BY_LINK = '(SELECT property_id FROM links WHERE token_hash = ?1 AND revoked_at IS NULL AND expires_at > ?2)'

interface PropertyRow {
  id: string
  name: string
  contact_name: string
  contact_phone: string
  front_text: string
  front_photo_id: string | null
}

interface PlaceRow {
  id: string
  kind: Kind
  label: string
  absent: number
  where_text: string
  notes: string
  steps: string
  floor_id: string | null
  x: number | null
  y: number | null
  rev: number
}

/** Reads a whole home in one round trip. */
async function readHome(db: D1Database, home: typeof OWN | typeof BY_LINK, values: [string, string | number]): Promise<Property | null> {
  const sql = [
    'SELECT id, name, contact_name, contact_phone, front_text, front_photo_id FROM properties WHERE id = ' + home,
    'SELECT id, width, height, taken_at FROM photos WHERE property_id = ' + home + ' ORDER BY taken_at IS NULL, taken_at, created_at, id',
    'SELECT id, name, photo_id FROM floors WHERE property_id = ' + home + ' ORDER BY created_at, id',
    'SELECT id, kind, label, absent, where_text, notes, steps, floor_id, x, y, rev FROM places WHERE property_id = ' + home + ' ORDER BY created_at, id',
  ]
  const [properties, photos, floors, places] = await db.batch<Record<string, unknown>>(
    sql.map((statement) => db.prepare(statement).bind(...values))
  )
  const property = properties?.results[0] as PropertyRow | undefined
  if (!property) return null
  return {
    id: property.id,
    name: property.name,
    contactName: property.contact_name,
    contactPhone: property.contact_phone,
    frontText: property.front_text,
    frontPhotoId: property.front_photo_id,
    photos: (photos!.results as { id: string; width: number; height: number; taken_at: number | null }[]).map(
      ({ id, width, height, taken_at }) => ({ id, width, height, takenAt: taken_at })
    ),
    floors: (floors!.results as { id: string; name: string; photo_id: string }[]).map(({ id, name, photo_id }) => ({
      id,
      name,
      photoId: photo_id,
    })),
    places: (places!.results as unknown as PlaceRow[]).map(toPlace),
  }
}

function toPlace(row: PlaceRow): Place {
  return {
    id: row.id,
    kind: row.kind,
    label: row.label,
    absent: row.absent === 1,
    where: row.where_text,
    notes: row.notes,
    steps: JSON.parse(row.steps) as Step[],
    pin: row.floor_id !== null && row.x !== null && row.y !== null ? { floorId: row.floor_id, x: row.x, y: row.y } : null,
    rev: row.rev,
  }
}

export async function getHome(db: D1Database, { homeId, managerId }: Owner): Promise<Property> {
  const property = await readHome(db, OWN, [homeId, managerId])
  if (!property) throw new HttpError('not_found')
  return property
}

export function getSharedHome(db: D1Database, tokenHash: string, now: number): Promise<Property | null> {
  return readHome(db, BY_LINK, [tokenHash, now])
}

export interface HomeSummary {
  id: string
  name: string
  activeLinks: number
}

export async function listHomes(db: D1Database, managerId: string): Promise<HomeSummary[]> {
  const { results } = await db
    .prepare(
      `SELECT id, name, (SELECT count(*) FROM links WHERE property_id = properties.id AND revoked_at IS NULL AND expires_at > ?2) AS active
       FROM properties WHERE manager_id = ?1 ORDER BY name COLLATE NOCASE, created_at`
    )
    .bind(managerId, Date.now())
    .all<{ id: string; name: string; active: number }>()
  return results.map(({ id, name, active }) => ({ id, name, activeLinks: active }))
}

/** Adds a home under the id the browser gave it, so trying again after a lost answer doesn't add it twice. */
export async function createHome(db: D1Database, managerId: string, { id, ...input }: NewHome): Promise<string> {
  const now = Date.now()
  const [created] = await db.batch([
    db
      .prepare(
        `INSERT INTO properties (id, manager_id, name, contact_name, contact_phone, created_at, updated_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?6 WHERE (SELECT count(*) FROM properties WHERE manager_id = ?2) < ?7
         ON CONFLICT (id) DO NOTHING`
      )
      .bind(id, managerId, input.name, input.contactName, input.contactPhone, now, COUNT_LIMITS.propertiesPerManager),
    // One statement, so a second try at the very same moment finds the places there.
    // One millisecond apart keeps them in this order.
    db
      .prepare(
        `INSERT INTO places (property_id, id, kind, label, created_at, updated_at)
         SELECT properties.id, value ->> 'id', value ->> 'kind', value ->> 'label', ?4 + key, ?4 + key FROM properties, json_each(?3)
         WHERE properties.id = ?1 AND manager_id = ?2 AND properties.created_at = ?4 AND NOT EXISTS (SELECT 1 FROM places WHERE property_id = ?1)`
      )
      .bind(id, managerId, JSON.stringify(input.places.map((place) => ({ ...place, id: crypto.randomUUID() }))), now),
  ])
  if (created?.meta.changes === 0) {
    const known = await db.prepare('SELECT 1 FROM properties WHERE id = ? AND manager_id = ?').bind(id, managerId).first()
    if (!known) throw new HttpError('too_many')
  }
  return id
}

/** ?3 is what it becomes and ?4 what it was. A try whose answer got lost finds ?3 there already. */
const SET_DETAIL: Record<HomeDetail, string> = {
  name: 'UPDATE properties SET name = ?3, updated_at = ?5 WHERE id = ?1 AND manager_id = ?2 AND (name IS ?4 OR name IS ?3)',
  contactName: 'UPDATE properties SET contact_name = ?3, updated_at = ?5 WHERE id = ?1 AND manager_id = ?2 AND (contact_name IS ?4 OR contact_name IS ?3)',
  contactPhone:
    'UPDATE properties SET contact_phone = ?3, updated_at = ?5 WHERE id = ?1 AND manager_id = ?2 AND (contact_phone IS ?4 OR contact_phone IS ?3)',
  frontText: 'UPDATE properties SET front_text = ?3, updated_at = ?5 WHERE id = ?1 AND manager_id = ?2 AND (front_text IS ?4 OR front_text IS ?3)',
  frontPhotoId:
    'UPDATE properties SET front_photo_id = ?3, updated_at = ?5 WHERE id = ?1 AND manager_id = ?2 AND (front_photo_id IS ?4 OR front_photo_id IS ?3)',
}

/**
 * Changes one detail, if it still is what the editor started from. Otherwise a
 * page that was left open would put old words back over newer ones.
 */
export async function updateHome(db: D1Database, { homeId, managerId }: Owner, { detail, value, was }: HomeChange): Promise<void> {
  const { meta } = await db.prepare(SET_DETAIL[detail]).bind(homeId, managerId, value, was, Date.now()).run()
  if (meta.changes > 0) return
  await getHome(db, { homeId, managerId }) // "not found" if it isn't theirs
  throw new HttpError('changed_elsewhere')
}

/**
 * Saves a whole place in one write, if it is still the version the editor
 * started from. Sending the same save twice (a retry after a lost answer) is
 * harmless: the second finds its own work already there.
 */
export async function savePlace(db: D1Database, { homeId, managerId }: Owner, placeId: string, input: PlaceInput): Promise<Place> {
  const steps = JSON.stringify(input.steps)
  const now = Date.now()
  const values = [
    homeId, managerId, placeId,
    input.kind, input.label, input.absent ? 1 : 0, input.where, input.notes, steps,
    input.pin?.floorId ?? null, input.pin?.x ?? null, input.pin?.y ?? null, input.rev, now,
  ]
  const saved = await db
    .prepare(
      `INSERT INTO places (property_id, id, kind, label, absent, where_text, notes, steps, floor_id, x, y, rev, created_at, updated_at)
       SELECT properties.id, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, 1, ?14, ?14 FROM properties
       WHERE properties.id = ?1 AND manager_id = ?2
         AND (EXISTS (SELECT 1 FROM places WHERE property_id = ?1 AND id = ?3)
           OR (?13 = 0 AND (SELECT count(*) FROM places WHERE property_id = ?1) < ?15))
       ON CONFLICT (property_id, id) DO UPDATE SET
         kind = excluded.kind, label = excluded.label, absent = excluded.absent, where_text = excluded.where_text,
         notes = excluded.notes, steps = excluded.steps, floor_id = excluded.floor_id, x = excluded.x, y = excluded.y,
         rev = places.rev + 1, updated_at = excluded.updated_at
       WHERE places.rev = ?13
       RETURNING id, kind, label, absent, where_text, notes, steps, floor_id, x, y, rev`
    )
    .bind(...values, COUNT_LIMITS.placesPerProperty)
    .first<PlaceRow>()
  if (saved) return toPlace(saved)

  const home = await getHome(db, { homeId, managerId })
  const current = home.places.find((place) => place.id === placeId)
  if (!current) throw new HttpError(input.rev === 0 ? 'too_many' : 'not_found')
  if (current.rev === input.rev + 1 && isSameContent(current, input)) return current
  throw new HttpError('changed_elsewhere')
}

export async function deletePlace(db: D1Database, { homeId, managerId }: Owner, placeId: string): Promise<void> {
  await db.prepare('DELETE FROM places WHERE id = ?3 AND property_id = ' + OWN).bind(homeId, managerId, placeId).run()
}

/** Saves a floor plan, if it still is what the editor started from, like a place. */
export async function saveFloor(db: D1Database, { homeId, managerId }: Owner, floorId: string, { name, photoId, was }: FloorInput): Promise<void> {
  const { meta } = await db
    .prepare(
      `INSERT INTO floors (property_id, id, name, photo_id, created_at)
       SELECT properties.id, ?3, ?4, ?5, ?6 FROM properties
       WHERE properties.id = ?1 AND manager_id = ?2
         AND (EXISTS (SELECT 1 FROM floors WHERE property_id = ?1 AND id = ?3)
           OR (?8 IS NULL AND (SELECT count(*) FROM floors WHERE property_id = ?1) < ?7))
       ON CONFLICT (property_id, id) DO UPDATE SET name = excluded.name, photo_id = excluded.photo_id
       WHERE (floors.name = ?8 AND floors.photo_id = ?9) OR (floors.name = excluded.name AND floors.photo_id = excluded.photo_id)`
    )
    .bind(homeId, managerId, floorId, name, photoId, Date.now(), COUNT_LIMITS.floorsPerProperty, was?.name ?? null, was?.photoId ?? null)
    .run()
  if (meta.changes > 0) return
  const { floors } = await getHome(db, { homeId, managerId }) // "not found" if it isn't theirs
  if (floors.some(({ id }) => id === floorId)) throw new HttpError('changed_elsewhere')
  throw new HttpError(was ? 'not_found' : 'too_many')
}

/** Removes a floor plan and the pins on it. The places stay. */
export async function deleteFloor(db: D1Database, { homeId, managerId }: Owner, floorId: string): Promise<void> {
  await db.batch([
    db
      .prepare('UPDATE places SET floor_id = NULL, x = NULL, y = NULL, rev = rev + 1 WHERE floor_id = ?3 AND property_id = ' + OWN)
      .bind(homeId, managerId, floorId),
    db.prepare('DELETE FROM floors WHERE id = ?3 AND property_id = ' + OWN).bind(homeId, managerId, floorId),
  ])
}
